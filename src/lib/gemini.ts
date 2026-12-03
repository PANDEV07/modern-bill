import { GoogleGenAI, Type } from "@google/genai";
import type {
  GeneratedItineraryEntry,
  ScannedReceiptResult,
} from "@/lib/types";

const DEFAULT_MODELS = [
  process.env.GEMINI_MODEL?.trim(),
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  let lastError: unknown;
  for (const model of DEFAULT_MODELS) {
    try {
      return await ai.models.generateContent({
        ...params,
        model,
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isModelNotFound =
        msg.includes("404") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("no longer available");
      if (!isModelNotFound) {
        throw err;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Model Gemini tidak tersedia.");
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(
    key && key.trim().length > 10 && !key.includes("your-gemini-api-key")
  );
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("your-gemini-api-key")) {
    throw new Error(
      "GEMINI_API_KEY belum diisi di .env.local. Dapatkan API key gratis di Google AI Studio lalu restart server."
    );
  }
  return new GoogleGenAI({ apiKey });
}

export async function parseReceiptWithGemini(
  imageBase64: string,
  mimeType: string
): Promise<ScannedReceiptResult> {
  const ai = getGeminiClient();

  const prompt = `Kamu adalah asisten akuntansi & OCR struk belanja/restoran yang sangat teliti.
Ekstrak semua informasi dari foto struk ini ke dalam format JSON terstruktur.

Aturan penting:
1. merchant_name: Nama restoran/toko/kafe yang tertera di struk (jika tidak terbaca, tulis "Struk Belanja").
2. items: Daftar setiap menu/barang yang dibeli (JANGAN masukkan baris subtotal, diskon/voucher, tax, PB1, PPN, service charge, atau grand total ke dalam items).
   - name: Nama item/menu.
   - qty: Jumlah item (angka positif, default 1 jika tidak tertulis).
   - price: HARGA SATUAN (unit price) dalam angka murni tanpa titik/koma pemisah ribuan (contoh: jika struk menulis "2x Nasi Goreng 70.000", maka qty = 2 dan price = 35000).
3. discount: Total potongan diskon / voucher / promo dalam angka POSITIF (misal struk tertulis "-25.000", isi 25000; isi 0 jika tidak ada diskon).
4. tax: Total pajak (PPN / PB1 / Tax / VAT) dalam angka murni (0 jika tidak ada).
5. service_charge: Total service charge / biaya layanan / tip dalam angka murni (0 jika tidak ada).
6. total: Total akhir (Grand Total) pada struk dalam angka murni.
7. Perhatikan format angka Indonesia (titik sebagai pemisah ribuan, misal 45.000 = 45000, bukan 45).`;

  const response = await generateWithFallback(ai, {
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          merchant_name: {
            type: Type.STRING,
            description: "Nama restoran, kafe, atau toko pada struk",
          },
          items: {
            type: Type.ARRAY,
            description: "Daftar item menu atau barang yang dibeli",
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING, description: "Nama menu atau produk" },
                qty: { type: Type.NUMBER, description: "Kuantitas/jumlah item" },
                price: {
                  type: Type.NUMBER,
                  description: "Harga satuan per 1 item dalam angka murni",
                },
              },
              required: ["name", "qty", "price"],
            },
          },
          discount: {
            type: Type.NUMBER,
            description:
              "Total potongan diskon/voucher/promo sebagai angka positif (0 jika tidak ada)",
          },
          tax: {
            type: Type.NUMBER,
            description: "Total pajak (PPN/PB1/Tax), 0 jika tidak ada",
          },
          service_charge: {
            type: Type.NUMBER,
            description: "Total service charge, 0 jika tidak ada",
          },
          total: {
            type: Type.NUMBER,
            description: "Grand total pembayaran pada struk",
          },
        },
        required: [
          "merchant_name",
          "items",
          "discount",
          "tax",
          "service_charge",
          "total",
        ],
      },
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Gemini tidak mengembalikan hasil pembacaan struk.");
  }

  const parsed = JSON.parse(text) as ScannedReceiptResult;

  const normalizedItems = Array.isArray(parsed.items)
    ? parsed.items
        .filter(
          (it) => it && typeof it.name === "string" && it.name.trim().length > 0
        )
        .map((it) => ({
          name: it.name.trim(),
          qty: Math.max(1, Number(it.qty) || 1),
          price: Math.max(0, Math.round(Number(it.price) || 0)),
        }))
    : [];

  const discount = Math.abs(Math.round(Number(parsed.discount) || 0));
  const tax = Math.max(0, Math.round(Number(parsed.tax) || 0));
  const service_charge = Math.max(
    0,
    Math.round(Number(parsed.service_charge) || 0)
  );
  const computedSubtotal = normalizedItems.reduce(
    (sum, it) => sum + it.qty * it.price,
    0
  );
  const total = Math.max(
    0,
    Math.round(
      Number(parsed.total) ||
        Math.max(0, computedSubtotal - discount + tax + service_charge)
    )
  );

  return {
    merchant_name: parsed.merchant_name?.trim() || "Pengeluaran Struk",
    items: normalizedItems,
    discount,
    tax,
    service_charge,
    total,
  };
}

export async function generateItineraryWithGemini(params: {
  destination: string;
  dayCount: number;
  startDate: string;
  wishlistText: string;
  pace?: "santai" | "seimbang" | "padat";
}): Promise<GeneratedItineraryEntry[]> {
  const ai = getGeminiClient();

  const paceLabel =
    params.pace === "santai"
      ? "santai (2–3 tempat per hari, banyak waktu istirahat)"
      : params.pace === "padat"
        ? "padat & eksploratif (4–5 tempat per hari)"
        : "seimbang (3–4 tempat per hari, nyaman untuk liburan grup)";

  const prompt = `Kamu adalah perencana perjalanan (travel planner) lokal profesional berbahasa Indonesia.
Susun daftar tempat/kuliner incaran berikut menjadi jadwal liburan harian (Smart Itinerary) yang logis, efisien secara rute geografis (kelompokkan tempat yang berdekatan di hari yang sama), dan realistis dengan jam buka.

Detail Trip:
- Destinasi: ${params.destination}
- Durasi: ${params.dayCount} hari (mulai ${params.startDate})
- Gaya perjalanan: ${paceLabel}

Daftar tempat / kuliner / aktivitas incaran dari grup:
${params.wishlistText}

Aturan output:
- Gunakan day_number dari 1 sampai ${params.dayCount}.
- Urutkan aktivitas tiap hari dengan order_index mulai dari 0, 1, 2, dst.
- Format time_slot rapi seperti "09:00 - 11:00" atau "12:30 - 14:00".
- notes berisi tips singkat & praktis (1 kalimat dalam Bahasa Indonesia, misal rekomendasi menu, waktu terbaik berkunjung, atau estimasi jarak).
- Masukkan semua tempat dari daftar incaran user, dan boleh tambahkan rekomendasi makan siang/malam atau kafe terdekat jika masih ada slot kosong agar jadwal terasa lengkap.`;

  const response = await generateWithFallback(ai, {
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          itinerary: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                day_number: {
                  type: Type.INTEGER,
                  description: "Nomor hari (1, 2, 3, ...)",
                },
                order_index: {
                  type: Type.INTEGER,
                  description: "Urutan aktivitas dalam hari tersebut (mulai 0)",
                },
                time_slot: {
                  type: Type.STRING,
                  description: "Estimasi jam, contoh: 09:00 - 11:00",
                },
                place_name: {
                  type: Type.STRING,
                  description: "Nama tempat wisata, restoran, atau aktivitas",
                },
                notes: {
                  type: Type.STRING,
                  description: "Catatan singkat atau tips lokal",
                },
              },
              required: [
                "day_number",
                "order_index",
                "time_slot",
                "place_name",
                "notes",
              ],
            },
          },
        },
        required: ["itinerary"],
      },
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Gemini tidak mengembalikan jadwal perjalanan.");
  }

  const parsed = JSON.parse(text) as { itinerary?: GeneratedItineraryEntry[] };
  const entries = Array.isArray(parsed.itinerary) ? parsed.itinerary : [];

  return entries
    .filter((item) => item && item.place_name?.trim())
    .map((item, idx) => ({
      day_number: Math.max(
        1,
        Math.min(params.dayCount, Math.round(Number(item.day_number) || 1))
      ),
      order_index: Number.isFinite(Number(item.order_index))
        ? Math.max(0, Math.round(Number(item.order_index)))
        : idx,
      time_slot: item.time_slot?.trim() || "09:00 - 11:00",
      place_name: item.place_name.trim(),
      notes: item.notes?.trim() || "",
    }));
}
