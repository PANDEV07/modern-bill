-- =============================================================================
-- Migration 002: Info Rekening per Anggota & Diskon Proporsional Pengeluaran
-- =============================================================================

ALTER TABLE trip_members
  ADD COLUMN IF NOT EXISTS payment_info TEXT NOT NULL DEFAULT '';

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0;
