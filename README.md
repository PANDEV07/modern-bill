# ModernBill — Smart Itinerary & AI Split-Bill untuk Liburan Grup

Aplikasi web **mobile-first** untuk liburan grup tanpa perlu bikin akun/login. Cukup buat trip, bagikan link undangan ke WhatsApp, foto struk makan dengan **Gemini AI**, dan biarkan sistem menghitung patungan + pajak proporsional serta instruksi transfer paling ringkas.

## Tech Stack
- **Framework:** Next.js 15 (App Router) + TypeScript
- **UI & Styling:** Tailwind CSS v4 + shadcn/ui
- **Database:** **Neon Postgres** (`@neondatabase/serverless`) — gratis banyak project
- **File Storage:** **Vercel Blob** (`@vercel/blob`) untuk foto struk
- **AI Engine:** Google Gemini API (`gemini-2.5-flash` Structured JSON Output)

## Cara Menjalankan

### 1. Install Dependencies
```bash
npm install
```

### 2. Konfigurasi `.env.local`
Salin `.env.example` menjadi `.env.local` lalu isi:
```env
DATABASE_URL=postgresql://user:password@ep-example.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_xxxxx
GEMINI_API_KEY=AIzaSyxxxxx
```
> **Tips cepat lewat Vercel Marketplace:**
> - Buat database Neon: `vercel install neon` (atau buat gratis di https://neon.tech)
> - Buat Vercel Blob store: `vercel storage create --type blob` (atau lewat Vercel Dashboard → Storage)
> - Tarik env otomatis ke lokal: `vercel env pull .env.local`
>
> **Catatan:** Jika `DATABASE_URL` belum diisi, aplikasi otomatis berjalan di mode penyimpanan lokal (`.local-data/store.json`).

### 3. Jalankan Migrasi Tabel ke Neon Postgres
Cukup jalankan satu perintah ini (otomatis membaca `DATABASE_URL` dari `.env.local`):
```bash
npm run db:migrate
```
Atau salin isi file `db/migrations/001_initial_schema.sql` dan jalankan di **Neon SQL Editor**.

### 4. Jalankan Aplikasi
```bash
npm run dev
```
Buka `http://localhost:3000`.
