-- Migration 005 (Dec 12 2026): telemetry aggregates for /v1/recommend.
-- Replaces per-request scans of model_endpoints / provider_latency_snapshots
-- with tiny precomputed rows. Pipeline refreshes hourly (same cadence as the
-- data it summarizes), so the API reads ~60 rows instead of aggregating 84k.
-- Rows carry their own as-of timestamp; the API discloses nothing the
-- pipeline didn't compute.
CREATE TABLE IF NOT EXISTS telemetry_agg (
    agg_key text PRIMARY KEY,
    agg_type text NOT NULL CHECK (agg_type IN ('provider_ttft','host_count')),
    provider text,
    model_id text,
    value numeric NOT NULL,
    computed_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_telemetry_agg_type ON telemetry_agg (agg_type);
COMMENT ON TABLE telemetry_agg IS 'Hourly aggregates for /v1/recommend: provider ttft_p50_ms and 7d uptime (agg_type=provider_ttft, provider column = provider name, value = ttft p50 ms, and a companion row per provider with agg_key = uptime:<provider> storing uptime pct), host_count per model (agg_type=host_count, model_id set). Refreshed by pipeline.py after each hourly ingest.';
