-- Migration 007: Trust & Effective-Cost Engine (II v2)
-- Date: 2026-12-02
-- PRD: PRD-II-v2-Website-Rebuild.md (section 7)
--
-- Adds:
--   1. provider_compliance      - human-verified DPA/ZDR/residency/security dossiers (Tier 1)
--   2. trust_events             - policy diff / ZDR change / fidelity / host changelog
--   3. endpoint_eval_runs       - deterministic eval + fidelity canary results
--   4. trust_alert_subscribers  - early-access alert capture (no public SELECT)
--   5. mv_model_detail          - precomputed per-model detail for /v1/models/<slug> (<50ms)
--
-- Run once via psql using SUPABASE_DB_URL (pooler URL). Idempotent where safe.

-- =====================================================================
-- 1. provider_compliance
-- =====================================================================
CREATE TABLE IF NOT EXISTS provider_compliance (
  provider_name TEXT PRIMARY KEY,
  tier INT NOT NULL DEFAULT 1,
  entity_country TEXT NOT NULL,
  eu_entity BOOLEAN NOT NULL DEFAULT FALSE,
  regions TEXT[] NOT NULL DEFAULT '{}',
  zdr_mode TEXT NOT NULL CHECK (zdr_mode IN (
    'default','self_serve','opt_in','approval_gated','none','unclear'
  )),
  abuse_log_days INT,
  caching_breaks_zdr BOOLEAN,
  forwarding_carveout BOOLEAN NOT NULL DEFAULT FALSE,
  training_default TEXT NOT NULL DEFAULT 'unclear' CHECK (training_default IN (
    'never','opt_out','opt_in','on','unclear'
  )),
  soc2_type2 BOOLEAN NOT NULL DEFAULT FALSE,
  iso27001 BOOLEAN NOT NULL DEFAULT FALSE,
  hipaa_baa BOOLEAN NOT NULL DEFAULT FALSE,
  hds_certified BOOLEAN NOT NULL DEFAULT FALSE,
  intermediary_chain TEXT NOT NULL DEFAULT 'direct' CHECK (intermediary_chain IN (
    'direct','hyperscaler','router'
  )),
  onboarding_friction TEXT NOT NULL DEFAULT '',
  console_keys_url TEXT,
  openrouter_provider_slug TEXT,
  exact_clause_quote TEXT NOT NULL DEFAULT '',
  zdr_exceptions TEXT,
  source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  vercel_audited_zdr_url TEXT,
  human_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE provider_compliance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read provider compliance" ON provider_compliance;
CREATE POLICY "Public can read provider compliance"
  ON provider_compliance FOR SELECT
  USING (true);

-- =====================================================================
-- 2. trust_events
-- =====================================================================
CREATE TABLE IF NOT EXISTS trust_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'dpa_diff','zdr_change','fidelity_drop','host_added','model_added'
  )),
  provider_name TEXT NOT NULL,
  model_id TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','ok','warn','critical')),
  source_url TEXT,
  raw_diff TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','published','dismissed')),
  event_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_trust_events_published
  ON trust_events (published_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_trust_events_provider
  ON trust_events (provider_name, event_date DESC);

ALTER TABLE trust_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published trust events" ON trust_events;
CREATE POLICY "Public can read published trust events"
  ON trust_events FOR SELECT
  USING (status = 'published');

-- =====================================================================
-- 3. endpoint_eval_runs
-- =====================================================================
CREATE TABLE IF NOT EXISTS endpoint_eval_runs (
  id BIGSERIAL PRIMARY KEY,
  model_id TEXT NOT NULL,
  endpoint_provider TEXT NOT NULL,
  suite_type TEXT NOT NULL CHECK (suite_type IN ('full_readiness','fidelity_canary')),
  workload_bucket TEXT NOT NULL CHECK (workload_bucket IN ('coding','tooluse','rag','chat','canary')),
  tasks_run INT NOT NULL,
  tasks_passed INT NOT NULL,
  pass_rate FLOAT NOT NULL,
  avg_input_tokens INT NOT NULL DEFAULT 0,
  avg_output_tokens INT NOT NULL DEFAULT 0,
  avg_reasoning_tokens INT NOT NULL DEFAULT 0,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eval_runs_lookup
  ON endpoint_eval_runs (model_id, endpoint_provider, workload_bucket, run_at DESC);

ALTER TABLE endpoint_eval_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read eval runs" ON endpoint_eval_runs;
CREATE POLICY "Public can read eval runs"
  ON endpoint_eval_runs FOR SELECT
  USING (true);

-- =====================================================================
-- 4. trust_alert_subscribers (NO public SELECT: privacy)
-- =====================================================================
CREATE TABLE IF NOT EXISTS trust_alert_subscribers (
  id BIGSERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  source_page TEXT DEFAULT '/',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE trust_alert_subscribers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can subscribe" ON trust_alert_subscribers;
CREATE POLICY "Anyone can subscribe"
  ON trust_alert_subscribers FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);
-- Deliberately NO SELECT policy: reads go through the service-role connection only.

-- =====================================================================
-- 5. mv_model_detail: precomputed per-model detail rows
--    Collapses what /v1/models/{slug} used to compute live:
--    latest price row + tier rank + 24h/7d changes + tier median + composite.
--    Refreshed hourly right after latest_prices refresh in the pipeline.
-- =====================================================================
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_model_detail AS
WITH tier_ranked AS (
  SELECT
    m.id AS model_id,
    m.name, m.provider, m.tier, m.context_length, m.aa_index_score,
    m.modality, m.tokenizer, m.is_reasoning, m.created_at, m.description,
    lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m,
    lp.sit_score, lp.reasoning_multiplier, lp.sit_adjusted_price,
    lp.source, lp.fetched_at, lp.source_count,
    RANK() OVER (
      PARTITION BY m.tier
      ORDER BY lp.sit_score ASC NULLS LAST
    ) AS tier_rank
  FROM models m
  JOIN latest_prices lp ON m.id = lp.model_id
  WHERE m.is_active = TRUE AND lp.blended_price_per_m > 0
),
tier_medians AS (
  SELECT tier, sit_price FROM sit_index_values sv
  WHERE sv.date = (SELECT MAX(date) FROM sit_index_values sv2 WHERE sv2.tier = sv.tier)
),
composite_latest AS (
  SELECT sit_price FROM sit_index_values
  WHERE tier = 'composite'
  ORDER BY date DESC LIMIT 1
),
ch24 AS (
  SELECT model_id, change_24h_pct FROM price_changes_24h
),
ch7 AS (
  SELECT model_id, change_pct FROM price_changes_7d
)
SELECT
  t.model_id, t.name, t.provider, t.tier, t.context_length, t.aa_index_score,
  t.modality, t.tokenizer, t.is_reasoning, t.created_at, t.description,
  t.input_price_per_m, t.output_price_per_m, t.blended_price_per_m,
  t.sit_score, t.reasoning_multiplier, t.sit_adjusted_price,
  t.source, t.fetched_at, t.source_count,
  t.tier_rank,
  (SELECT COUNT(*) FROM tier_ranked t2 WHERE t2.tier = t.tier) AS tier_total,
  COALESCE(tm.sit_price, 0) AS tier_median_price,
  (SELECT sit_price FROM composite_latest) AS composite_price,
  COALESCE(c24.change_24h_pct, 0) AS change_24h,
  COALESCE(c7.change_pct, 0) AS change_7d
FROM tier_ranked t
LEFT JOIN tier_medians tm ON tm.tier = t.tier
LEFT JOIN ch24 c24 ON c24.model_id = t.model_id
LEFT JOIN ch7 c7 ON c7.model_id = t.model_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_model_detail_id
  ON mv_model_detail (model_id);

-- Public read for the matview (RLS does not apply to matviews, but keep explicit
-- grants so the anon/pooler roles used by the API can read it).
GRANT SELECT ON mv_model_detail TO anon, authenticated;

-- =====================================================================
-- Done. api.py / pipeline.py patches reference these objects:
--   api.py:  /v1/models/{slug} reads mv_model_detail (fallback to legacy path)
--   pipeline.py: REFRESH MATERIALIZED VIEW CONCURRENTLY mv_model_detail after
--                the hourly latest_prices refresh (guard: skip if not yet created)
--   /v1/models?tier=zdr|eu -> zdr/region filters read provider_compliance
-- =====================================================================
