-- ============================================================
-- Migration 005: RLS lockdown (Supabase security alert, 2026-10-20)
--
-- Supabase findings fixed:
--   1. rls_disabled_in_public    - tables with RLS off, readable via anon REST API
--   2. sensitive_columns_exposed - mcp_call_log (client_ip / client_ua / session_id / args_summary)
--
-- Verified 2026-10-20: every public TABLE now has RLS on; materialized views
-- cannot have RLS (Postgres limitation) so their privileges are revoked instead.
-- Writes are unaffected: pipeline.py, api.py and the MCP call logger all connect
-- as the 'postgres' role (BYPASSRLS), which ignores RLS. The web app reads only
-- 'api_users' via supabase-js and that table already had RLS before this change.
--
-- Note: RLS-filtered reads return HTTP 200 with [] via REST (not 401); 401 only
-- appears when privileges are revoked, as on the materialized views.
-- ============================================================

-- 1. Enable RLS on every public table that lacked it.
ALTER TABLE public.aa_daily_ingest          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aa_index_versions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.endpoint_provider_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_aliases            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_call_log             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_daily_stats          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_model_alias     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_stats           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_stats     ENABLE ROW LEVEL SECURITY;

-- 2. Materialized views cannot have RLS: revoke anon/authenticated access entirely.
--    (API reads these via the postgres-role connection, unaffected.)
REVOKE ALL ON public.latest_prices              FROM anon, authenticated;
REVOKE ALL ON public.price_changes_24h          FROM anon, authenticated;
REVOKE ALL ON public.price_changes_7d           FROM anon, authenticated;
REVOKE ALL ON public.provider_stats             FROM anon, authenticated;
REVOKE ALL ON public.mcp_daily_stats            FROM anon, authenticated;
REVOKE ALL ON public.recommendation_stats_total FROM anon, authenticated;

-- 3. mcp_call_log: NO anon policy. IP/UA/session data is personal data (GDPR);
--    never readable through the public REST API.

-- 4. Public-readable non-personal data: explicit SELECT policies.
CREATE POLICY "Public can read alias resolution" ON public.model_aliases            FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can read provider config"  ON public.endpoint_provider_config FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can read provider aliases" ON public.provider_model_alias     FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can read AA ingest log"    ON public.aa_daily_ingest          FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "External verifiable stats"        ON public.recommendation_stats     FOR SELECT TO anon, authenticated USING (true);

-- 5. aa_index_versions: RLS on, no policy -> locked. Internal versioning metadata.
-- 6. mcp_daily_stats / provider_stats: RLS is not supported (matviews); locked via REVOKE.
