import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "ModernBill: Patungan Struk AI dan Jadwal Liburan Grup",
  description:
    "Scan foto struk pakai AI, hitung patungan plus pajak dan diskon proporsional otomatis, salin ringkasan ke WhatsApp, dan susun jadwal liburan harian.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#f6f4ee",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@700&family=Instrument+Sans:wght@400;500&family=DM+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh bg-paper font-body text-ink antialiased">
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            className: "rounded-card font-body text-sm border border-rule bg-paper text-ink",
          }}
        />
      </body>
    </html>
  );
}
