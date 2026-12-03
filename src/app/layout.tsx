import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "BagiJalan — Smart Itinerary & AI Split-Bill Liburan Grup",
  description:
    "Scan foto struk pakai AI, hitung patungan plus pajak proporsional otomatis, ringkas transfer ke WhatsApp, dan susun jadwal liburan harian.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0d9488",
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
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh bg-slate-50 font-sans text-slate-900 antialiased selection:bg-teal-100 selection:text-teal-900">
        {children}
        <Toaster
          position="top-center"
          richColors
          toastOptions={{
            className: "rounded-2xl font-sans text-sm",
          }}
        />
      </body>
    </html>
  );
}
