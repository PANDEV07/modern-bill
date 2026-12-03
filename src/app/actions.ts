"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  checkAiRateLimit,
  formatFriendlyAiError,
  getCachedReceiptScan,
  hashBufferSha256,
  recordAiUsage,
  saveCachedReceiptScan,
} from "@/lib/ai-guard";
import {
  generateItineraryWithGemini,
  isGeminiConfigured,
  parseReceiptWithGemini,
} from "@/lib/gemini";
import * as repo from "@/lib/repository";
import type {
  GeneratedItineraryEntry,
  ScannedReceiptResult,
  SplitMode,
} from "@/lib/types";

export interface ActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}

const createTripSchema = z.object({
  title: z.string().min(2, "Nama trip minimal 2 karakter").max(80),
  destination: z.string().min(2, "Destinasi minimal 2 karakter").max(80),
  startDate: z.string().min(8, "Pilih tanggal mulai"),
  endDate: z.string().min(8, "Pilih tanggal selesai"),
  memberNames: z
    .array(z.string().trim().min(1))
    .min(2, "Tambahkan minimal 2 anggota grup agar bisa patungan"),
});

export async function createTripAction(input: {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  memberNames: string[];
}): Promise<
  ActionResult<{ inviteCode: string; title: string; destination: string }>
> {
  try {
    const parsed = createTripSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data trip tidak valid.",
      };
    }

    if (parsed.data.endDate < parsed.data.startDate) {
      return {
        ok: false,
        error: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
      };
    }

    const trip = await repo.createTrip(parsed.data);
    return {
      ok: true,
      data: {
        inviteCode: trip.invite_code,
        title: trip.title,
        destination: trip.destination,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal membuat trip.",
    };
  }
}

export async function addTripMemberAction(input: {
  tripId: string;
  inviteCode: string;
  displayName: string;
  paymentInfo?: string;
}): Promise<ActionResult> {
  try {
    const clean = input.displayName.trim();
    if (clean.length < 1) {
      return { ok: false, error: "Nama anggota tidak boleh kosong." };
    }
    await repo.addTripMember(input.tripId, clean, input.paymentInfo ?? "");
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menambah anggota.",
    };
  }
}

export async function updateMemberPaymentInfoAction(input: {
  memberId: string;
  inviteCode: string;
  paymentInfo: string;
}): Promise<ActionResult> {
  try {
    if (input.paymentInfo.length > 140) {
      return {
        ok: false,
        error: "Info rekening maksimal 140 karakter.",
      };
    }
    await repo.updateMemberPaymentInfo(input.memberId, input.paymentInfo);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Gagal menyimpan info rekening.",
    };
  }
}

export async function scanReceiptAction(
  formData: FormData
): Promise<ActionResult<ScannedReceiptResult>> {
  try {
    const file = formData.get("file");
    const tripId = String(formData.get("tripId") ?? "");

    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, error: "Pilih foto struk terlebih dahulu." };
    }

    if (file.size > 10 * 1024 * 1024) {
      return {
        ok: false,
        error: "Ukuran foto struk maksimal 10MB.",
      };
    }

    const mimeType = file.type || "image/jpeg";
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 1. Deduplikasi via SHA-256: jika foto sama persis sudah pernah di-scan, 0 token AI & bebas rate limit!
    const imageHash = hashBufferSha256(buffer);
    const cached = await getCachedReceiptScan(imageHash);
    if (cached) {
      return {
        ok: true,
        data: {
          ...cached,
          from_cache: true,
        },
      };
    }

    if (!isGeminiConfigured()) {
      return {
        ok: false,
        error:
          "GEMINI_API_KEY belum dikonfigurasi di .env.local. Anda tetap bisa klik 'Input Manual' atau 'Coba Contoh Struk'.",
      };
    }

    // 2. Rate limiting per IP & per Trip
    const gate = await checkAiRateLimit({
      tripId,
      actionType: "receipt_scan",
    });
    if (!gate.allowed) {
      return { ok: false, error: gate.reason };
    }

    const [scanned, receiptUrl] = await Promise.all([
      parseReceiptWithGemini(buffer.toString("base64"), mimeType),
      tripId
        ? repo.uploadReceiptImage({
            tripId,
            fileName: file.name || "receipt.jpg",
            buffer,
            mimeType,
          })
        : Promise.resolve(null),
    ]);

    const result: ScannedReceiptResult = {
      ...scanned,
      receipt_url: receiptUrl,
      from_cache: false,
    };

    // Simpan ke cache & catat pemakaian AI secara paralel
    await Promise.all([
      saveCachedReceiptScan({ imageHash, result: scanned, receiptUrl }),
      recordAiUsage({
        tripId,
        ipHash: gate.ipHash,
        actionType: "receipt_scan",
      }),
    ]);

    return {
      ok: true,
      data: result,
    };
  } catch (err) {
    return {
      ok: false,
      error: formatFriendlyAiError(err),
    };
  }
}

const expensePayloadSchema = z.object({
  tripId: z.string().min(1),
  inviteCode: z.string().min(1),
  paidByMemberId: z.string().min(1, "Pilih siapa yang menalangi"),
  title: z.string().min(1, "Nama pengeluaran wajib diisi").max(120),
  subtotal: z.number().min(0),
  discountAmount: z.number().min(0).default(0),
  taxAmount: z.number().min(0),
  serviceAmount: z.number().min(0),
  totalAmount: z.number().positive("Total pengeluaran harus lebih dari Rp0"),
  receiptUrl: z.string().nullable(),
  splitMode: z.enum(["equal", "by_item"]),
  items: z.array(
    z.object({
      item_name: z.string().min(1),
      quantity: z.number().positive(),
      unit_price: z.number().min(0),
      total_price: z.number().min(0),
      assigned_member_ids: z.array(z.string()).optional(),
    })
  ),
  splits: z
    .array(
      z.object({
        member_id: z.string().min(1),
        owed_amount: z.number().min(0),
      })
    )
    .min(1, "Minimal 1 anggota harus masuk dalam pembagian patungan"),
});

export interface ExpenseActionInput {
  tripId: string;
  inviteCode: string;
  paidByMemberId: string;
  title: string;
  subtotal: number;
  discountAmount?: number;
  taxAmount: number;
  serviceAmount: number;
  totalAmount: number;
  receiptUrl: string | null;
  splitMode: SplitMode;
  items: {
    item_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    assigned_member_ids?: string[];
  }[];
  splits: {
    member_id: string;
    owed_amount: number;
  }[];
}

export async function saveExpenseAction(
  input: ExpenseActionInput
): Promise<ActionResult> {
  try {
    const parsed = expensePayloadSchema.safeParse({
      ...input,
      discountAmount: input.discountAmount ?? 0,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pengeluaran tidak valid.",
      };
    }

    await repo.createExpense(parsed.data);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menyimpan pengeluaran.",
    };
  }
}

export async function updateExpenseAction(
  input: ExpenseActionInput & { expenseId: string }
): Promise<ActionResult> {
  try {
    if (!input.expenseId) {
      return { ok: false, error: "ID pengeluaran tidak ditemukan." };
    }
    const parsed = expensePayloadSchema.safeParse({
      ...input,
      discountAmount: input.discountAmount ?? 0,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Data pengeluaran tidak valid.",
      };
    }

    await repo.updateExpense(input.expenseId, parsed.data);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Gagal memperbarui pengeluaran.",
    };
  }
}

export async function deleteExpenseAction(input: {
  expenseId: string;
  inviteCode: string;
}): Promise<ActionResult> {
  try {
    await repo.deleteExpense(input.expenseId);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus pengeluaran.",
    };
  }
}

export async function toggleSplitSettledAction(input: {
  splitId: string;
  isSettled: boolean;
  inviteCode: string;
}): Promise<ActionResult> {
  try {
    await repo.toggleSplitSettled(input.splitId, input.isSettled);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mengubah status lunas.",
    };
  }
}

export async function markTransferSettledAction(input: {
  tripId: string;
  inviteCode: string;
  fromMemberId: string;
  toMemberId: string;
  fromName: string;
  toName: string;
  amount: number;
}): Promise<ActionResult> {
  try {
    await repo.markTransferSettled(input);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menandai pelunasan.",
    };
  }
}

export async function generateSmartItineraryAction(input: {
  tripId?: string;
  destination: string;
  dayCount: number;
  startDate: string;
  wishlistText: string;
  pace: "santai" | "seimbang" | "padat";
}): Promise<ActionResult<GeneratedItineraryEntry[]>> {
  try {
    if (input.wishlistText.trim().length < 3) {
      return {
        ok: false,
        error: "Masukkan minimal satu tempat atau kuliner incaran.",
      };
    }

    if (!isGeminiConfigured()) {
      return {
        ok: false,
        error:
          "GEMINI_API_KEY belum dikonfigurasi di .env.local. Tambahkan API key Gemini untuk menyusun jadwal otomatis, atau tambahkan aktivitas manual.",
      };
    }

    const gate = await checkAiRateLimit({
      tripId: input.tripId,
      actionType: "itinerary_gen",
    });
    if (!gate.allowed) {
      return { ok: false, error: gate.reason };
    }

    const entries = await generateItineraryWithGemini(input);
    await recordAiUsage({
      tripId: input.tripId,
      ipHash: gate.ipHash,
      actionType: "itinerary_gen",
    });

    return { ok: true, data: entries };
  } catch (err) {
    return {
      ok: false,
      error: formatFriendlyAiError(err),
    };
  }
}

export async function saveGeneratedItineraryAction(input: {
  tripId: string;
  inviteCode: string;
  entries: GeneratedItineraryEntry[];
  replaceExisting: boolean;
}): Promise<ActionResult> {
  try {
    await repo.saveGeneratedItinerary({
      tripId: input.tripId,
      entries: input.entries,
      replaceExisting: input.replaceExisting,
    });
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menyimpan jadwal.",
    };
  }
}

export async function addItineraryItemAction(input: {
  tripId: string;
  inviteCode: string;
  dayNumber: number;
  timeSlot: string;
  placeName: string;
  notes: string;
}): Promise<ActionResult> {
  try {
    if (!input.placeName.trim()) {
      return { ok: false, error: "Nama tempat tidak boleh kosong." };
    }
    await repo.addItineraryItem(input);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menambah jadwal.",
    };
  }
}

export async function deleteItineraryItemAction(input: {
  itemId: string;
  inviteCode: string;
}): Promise<ActionResult> {
  try {
    await repo.deleteItineraryItem(input.itemId);
    revalidatePath(`/trip/${input.inviteCode}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus jadwal.",
    };
  }
}
