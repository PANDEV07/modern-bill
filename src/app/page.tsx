import { Sparkles, ReceiptText, CalendarRange, Share2 } from "lucide-react";
import { CreateTripForm } from "@/components/create-trip-form";
import { isBlobConfigured } from "@/lib/blob";
import { isDatabaseConfigured } from "@/lib/db";
import { isGeminiConfigured } from "@/lib/gemini";

export default function HomePage() {
  const dbReady = isDatabaseConfigured();
  const blobReady = isBlobConfigured();
  const geminiReady = isGeminiConfigured();

  return (
    <main className="min-h-dvh bg-gradient-to-b from-teal-50/80 via-slate-50 to-slate-50 px-4 pb-12 pt-6 sm:pt-10">
      <div className="mx-auto w-full max-w-lg space-y-6">
        {/* Compact Brand & Hero */}
        <header className="space-y-3 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white px-3.5 py-1.5 text-xs font-bold text-teal-700 shadow-xs">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span>BagiJalan • AI Split-Bill & Smart Itinerary</span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Liburan Grup Tanpa Ribet{" "}
            <span className="text-teal-600">Hitung Patungan</span>
          </h1>

          <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
            Foto struk makan, AI otomatis baca menu & pajak proporsional. Tanpa
            login — cukup bagikan link ke grup WhatsApp.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80">
              <ReceiptText className="h-3.5 w-3.5 text-teal-600" />
              Scan Struk AI
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80">
              <Share2 className="h-3.5 w-3.5 text-emerald-600" />
              Ringkasan WA
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80">
              <CalendarRange className="h-3.5 w-3.5 text-amber-500" />
              Smart Itinerary
            </span>
          </div>
        </header>

        {/* Main Form */}
        <CreateTripForm />

        {/* Subtle Environment Hint (only shown when keys are not configured yet) */}
        {(!dbReady || !blobReady || !geminiReady) && (
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs leading-relaxed text-amber-900">
            <p className="font-semibold">Status Koneksi Lingkungan:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-800">
              {!dbReady && (
                <li>
                  <strong>Database (Neon Postgres):</strong> Mode penyimpanan
                  lokal aktif. Isi{" "}
                  <code className="rounded bg-amber-100 px-1">DATABASE_URL</code>{" "}
                  di <code className="rounded bg-amber-100 px-1">.env.local</code>{" "}
                  lalu jalankan{" "}
                  <code className="rounded bg-amber-100 px-1">
                    npm run db:migrate
                  </code>
                  .
                </li>
              )}
              {!blobReady && (
                <li>
                  <strong>Storage Foto (Vercel Blob):</strong> Isi{" "}
                  <code className="rounded bg-amber-100 px-1">
                    BLOB_READ_WRITE_TOKEN
                  </code>{" "}
                  untuk menyimpan foto struk ke cloud.
                </li>
              )}
              {!geminiReady && (
                <li>
                  <strong>Gemini AI:</strong> Isi{" "}
                  <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY</code>{" "}
                  di <code className="rounded bg-amber-100 px-1">.env.local</code>{" "}
                  untuk Scan Struk &amp; Smart Itinerary AI.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
