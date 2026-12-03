-- =============================================================================
-- Migration 003: AI Rate Limiting (per IP & Trip) + Receipt SHA-256 Cache
-- =============================================================================

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  ip_hash TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('receipt_scan', 'itinerary_gen')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_ip_time
  ON ai_usage_logs (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_trip_time
  ON ai_usage_logs (trip_id, action_type, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_receipt_cache (
  image_hash TEXT PRIMARY KEY,
  result_json JSONB NOT NULL,
  receipt_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
