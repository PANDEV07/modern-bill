import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { headers } from "next/headers";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import type { ScannedReceiptResult } from "@/lib/types";

export type AiActionType = "receipt_scan" | "itinerary_gen";

const LIMITS = {
  // Per IP (anti-spam / anti-bot)
  ipWindowMinutes: 10,
  ipMaxPerWindow: 6,
  ipMaxPerDay: 25,
  // Per Trip (fair usage per liburan grup)
  tripMaxReceiptPerDay: 15,
  tripMaxItineraryPerDay: 5,
} as const;

interface LocalAiStore {
  usage: {
    trip_id: string | null;
    ip_hash: string;
    action_type: AiActionType;
    created_at: string;
  }[];
  cache: Record<
    string,
    {
      result_json: ScannedReceiptResult;
      receipt_url: string | null;
      created_at: string;
    }
  >;
}

const LOCAL_AI_STORE_PATH = path.join(
  process.cwd(),
  ".local-data",
  "ai-guard.json"
);

async function readLocalAiStore(): Promise<LocalAiStore> {
  try {
    const raw = await fs.readFile(LOCAL_AI_STORE_PATH, "utf-8");
    return JSON.parse(raw) as LocalAiStore;
  } catch {
    return { usage: [], cache: {} };
  }
}

async function writeLocalAiStore(data: LocalAiStore): Promise<void> {
  await fs.mkdir(path.dirname(LOCAL_AI_STORE_PATH), { recursive: true });
  await fs.writeFile(LOCAL_AI_STORE_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export function hashBufferSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export async function getHashedClientIp(): Promise<string> {
  try {
    const h = await headers();
    const forwarded = h.get("x-forwarded-for");
    const realIp = h.get("x-real-ip");
    const ip =
      forwarded?.split(",")[0]?.trim() || realIp?.trim() || "local-client";
    return crypto
      .createHash("sha256")
      .update(`bagijalan-ip:${ip}`)
      .digest("hex")
      .slice(0, 32);
  } catch {
    return "local-client";
  }
}

export async function getCachedReceiptScan(
  imageHash: string
): Promise<ScannedReceiptResult | null> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalAiStore();
    const entry = store.cache[imageHash];
    if (!entry) return null;
    return {
      ...entry.result_json,
      receipt_url: entry.receipt_url ?? entry.result_json.receipt_url ?? null,
    };
  }

  try {
    const sql = getSql();
    const rows = await sql`
      SELECT result_json, receipt_url
      FROM ai_receipt_cache
      WHERE image_hash = ${imageHash}
      LIMIT 1
    `;
    if (!rows[0]) return null;
    const raw = rows[0].result_json;
    const parsed =
      typeof raw === "string"
        ? (JSON.parse(raw) as ScannedReceiptResult)
        : (raw as ScannedReceiptResult);
    return {
      ...parsed,
      receipt_url: rows[0].receipt_url
        ? String(rows[0].receipt_url)
        : parsed.receipt_url ?? null,
    };
  } catch {
    // Never block scanning if cache lookup fails (e.g. before migration 003)
    return null;
  }
}

export async function saveCachedReceiptScan(params: {
  imageHash: string;
  result: ScannedReceiptResult;
  receiptUrl: string | null;
}): Promise<void> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalAiStore();
    store.cache[params.imageHash] = {
      result_json: params.result,
      receipt_url: params.receiptUrl,
      created_at: new Date().toISOString(),
    };
    await writeLocalAiStore(store);
    return;
  }

  try {
    const sql = getSql();
    const payload = JSON.stringify(params.result);
    await sql`
      INSERT INTO ai_receipt_cache (image_hash, result_json, receipt_url)
      VALUES (${params.imageHash}, ${payload}::jsonb, ${params.receiptUrl})
      ON CONFLICT (image_hash) DO UPDATE
      SET result_json = EXCLUDED.result_json,
          receipt_url = COALESCE(EXCLUDED.receipt_url, ai_receipt_cache.receipt_url)
    `;
  } catch {
    // Non-fatal
  }
}

export async function checkAiRateLimit(params: {
  tripId?: string | null;
  actionType: AiActionType;
}): Promise<{ allowed: true; ipHash: string } | { allowed: false; reason: string }> {
  const ipHash = await getHashedClientIp();
  const tripId = params.tripId?.trim() || null;
  const now = Date.now();
  const windowAgoIso = new Date(
    now - LIMITS.ipWindowMinutes * 60 * 1000
  ).toISOString();
  const dayAgoIso = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const tripLimit =
    params.actionType === "receipt_scan"
      ? LIMITS.tripMaxReceiptPerDay
      : LIMITS.tripMaxItineraryPerDay;

  if (!isDatabaseConfigured()) {
    const store = await readLocalAiStore();
    const recentIp = store.usage.filter(
      (u) => u.ip_hash === ipHash && u.created_at >= windowAgoIso
    ).length;
    if (recentIp >= LIMITS.ipMaxPerWindow) {
      return {
        allowed: false,
        reason: `Terlalu banyak permintaan AI dalam ${LIMITS.ipWindowMinutes} menit terakhir (maks ${LIMITS.ipMaxPerWindow}x). Tunggu sebentar atau pakai Input Manual ya!`,
      };
    }

    const dailyIp = store.usage.filter(
      (u) => u.ip_hash === ipHash && u.created_at >= dayAgoIso
    ).length;
    if (dailyIp >= LIMITS.ipMaxPerDay) {
      return {
        allowed: false,
        reason: `Kuota AI harian perangkat Anda sudah tercapai (${LIMITS.ipMaxPerDay}x/hari). Anda tetap bisa mencatat tanpa batas lewat Input Manual!`,
      };
    }

    if (tripId) {
      const dailyTrip = store.usage.filter(
        (u) =>
          u.trip_id === tripId &&
          u.action_type === params.actionType &&
          u.created_at >= dayAgoIso
      ).length;
      if (dailyTrip >= tripLimit) {
        return {
          allowed: false,
          reason:
            params.actionType === "receipt_scan"
              ? `Kuota Scan Struk AI untuk trip ini hari ini sudah mencapai batas (${tripLimit}x/hari). Silakan lanjut pakai Input Manual!`
              : `Kuota Susun Jadwal AI untuk trip ini hari ini sudah tercapai (${tripLimit}x/hari). Anda masih bisa tambah agenda secara manual.`,
        };
      }
    }

    return { allowed: true, ipHash };
  }

  try {
    const sql = getSql();
    const [ipStats] = await sql`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= ${windowAgoIso}::timestamptz) AS recent_count,
        COUNT(*) FILTER (WHERE created_at >= ${dayAgoIso}::timestamptz) AS day_count
      FROM ai_usage_logs
      WHERE ip_hash = ${ipHash}
        AND created_at >= ${dayAgoIso}::timestamptz
    `;

    const recentCount = Number(ipStats?.recent_count ?? 0);
    const dayCount = Number(ipStats?.day_count ?? 0);

    if (recentCount >= LIMITS.ipMaxPerWindow) {
      return {
        allowed: false,
        reason: `Terlalu banyak permintaan AI dalam ${LIMITS.ipWindowMinutes} menit terakhir (maks ${LIMITS.ipMaxPerWindow}x). Tunggu sebentar atau pakai Input Manual ya!`,
      };
    }

    if (dayCount >= LIMITS.ipMaxPerDay) {
      return {
        allowed: false,
        reason: `Kuota AI harian perangkat Anda sudah tercapai (${LIMITS.ipMaxPerDay}x/hari). Anda tetap bisa mencatat tanpa batas lewat Input Manual!`,
      };
    }

    if (tripId) {
      const [tripStats] = await sql`
        SELECT COUNT(*) AS trip_day_count
        FROM ai_usage_logs
        WHERE trip_id = ${tripId}::uuid
          AND action_type = ${params.actionType}
          AND created_at >= ${dayAgoIso}::timestamptz
      `;
      const tripDayCount = Number(tripStats?.trip_day_count ?? 0);
      if (tripDayCount >= tripLimit) {
        return {
          allowed: false,
          reason:
            params.actionType === "receipt_scan"
              ? `Kuota Scan Struk AI untuk trip ini hari ini sudah mencapai batas (${tripLimit}x/hari). Silakan lanjut pakai Input Manual!`
              : `Kuota Susun Jadwal AI untuk trip ini hari ini sudah tercapai (${tripLimit}x/hari). Anda masih bisa tambah agenda secara manual.`,
        };
      }
    }

    return { allowed: true, ipHash };
  } catch {
    // Fail open if migration 003 hasn't been applied yet
    return { allowed: true, ipHash };
  }
}

export async function recordAiUsage(params: {
  tripId?: string | null;
  ipHash: string;
  actionType: AiActionType;
}): Promise<void> {
  const tripId = params.tripId?.trim() || null;

  if (!isDatabaseConfigured()) {
    const store = await readLocalAiStore();
    store.usage.push({
      trip_id: tripId,
      ip_hash: params.ipHash,
      action_type: params.actionType,
      created_at: new Date().toISOString(),
    });
    // Prune entries older than 48h
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    store.usage = store.usage.filter((u) => u.created_at >= cutoff);
    await writeLocalAiStore(store);
    return;
  }

  try {
    const sql = getSql();
    await sql`
      INSERT INTO ai_usage_logs (trip_id, ip_hash, action_type)
      VALUES (${tripId}::uuid, ${params.ipHash}, ${params.actionType})
    `;
  } catch {
    // Non-fatal
  }
}

export function formatFriendlyAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("quota")
  ) {
    return "Server AI sedang padat / kuota sementara penuh. Coba lagi 1 menit lagi, atau gunakan tombol 'Input Manual' biar langsung beres!";
  }

  if (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key")
  ) {
    return "Kunci API Gemini belum valid atau dibatasi. Anda tetap bisa mencatat transaksi lewat 'Input Manual'.";
  }

  if (lower.includes("404") || lower.includes("not_found")) {
    return "Model AI sedang diperbarui. Silakan coba lagi sebentar atau pakai 'Input Manual'.";
  }

  if (lower.includes("timeout") || lower.includes("fetch failed")) {
    return "Koneksi ke AI terputus. Cek sinyal internet Anda lalu coba lagi, atau gunakan 'Input Manual'.";
  }

  return "AI kesulitan membaca foto ini. Pastikan foto struk terang & tidak blur, atau gunakan 'Input Manual'.";
}
