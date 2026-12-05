import { CreateTripForm } from "@/components/create-trip-form";
import { isBlobConfigured } from "@/lib/blob";
import { isDatabaseConfigured } from "@/lib/db";
import { isGeminiConfigured } from "@/lib/gemini";

export default function HomePage() {
  const dbReady = isDatabaseConfigured();
  const blobReady = isBlobConfigured();
  const geminiReady = isGeminiConfigured();

  return (
    <main className="min-h-dvh bg-paper px-4 pb-12 pt-5 sm:pt-8">
      <div className="mx-auto w-full max-w-lg space-y-6">
        {/* Clean wordmark top bar */}
        <header className="space-y-4">
          <div className="flex items-center justify-between border-b border-rule pb-3">
            <span className="font-display text-lg font-bold tracking-tight text-ink">
              ModernBill
            </span>
            <span className="text-xs font-medium text-muted">
              Tanpa akun, gratis
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-display font-bold tracking-tight text-ink">
              Patungan struk dan jadwal liburan grup.
            </h1>
            <p className="lead text-sm text-ink-2">
              Foto struk makan, AI baca menu, diskon, dan pajak secara
              proporsional. Cukup bagikan tautan ke grup WhatsApp.
            </p>
          </div>
        </header>

        {/* Main Create Trip Workbench */}
        <CreateTripForm />

        {/* Environment status note (only when local env keys are missing) */}
        {(!dbReady || !blobReady || !geminiReady) && (
          <div className="dose-notice-warn rounded-card px-4 py-3 text-xs leading-relaxed">
            <p className="font-medium text-ink">Status koneksi lokal</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-2">
              {!dbReady && (
                <li>
                  Database lokal aktif. Isi{" "}
                  <code className="font-outlier">DATABASE_URL</code> di{" "}
                  <code className="font-outlier">.env.local</code> lalu jalankan{" "}
                  <code className="font-outlier">npm run db:migrate</code>.
                </li>
              )}
              {!blobReady && (
                <li>
                  Isi <code className="font-outlier">BLOB_READ_WRITE_TOKEN</code>{" "}
                  untuk menyimpan foto struk ke Vercel Blob.
                </li>
              )}
              {!geminiReady && (
                <li>
                  Isi <code className="font-outlier">GEMINI_API_KEY</code> untuk
                  mengaktifkan Scan Struk dan Smart Itinerary AI.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
