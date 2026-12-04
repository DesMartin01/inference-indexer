-- Migration 008: add Berget AI (SE) dossier — PRD-II-v2 Phase 4 Tier-1 expansion
-- Source documents, read 4 Dec 2026:
--   DPA (updated 2026-10-22): https://berget.ai/en/dpa
--     - s.3.1(b): "Berget AI applies a Zero Data Retention policy on its
--       inference services - for details see Appendix 2."
--     - Appendix 2: true ZDR on serverless inference incl. Berget Code.
--       Prompts/files/outputs not stored after completed calls and never on
--       persisted disks even during processing. No training on inference
--       input/output, no sharing with model providers for training.
--       Retained: service admin logs, API request metadata (HTTP, status,
--       timestamps), token counts, API key, subscription ID.
--   Security page: https://berget.ai/en/security
--     - ISO/IEC 27001:2022 cert C005753, issued by RISE 11 Nov 2026,
--       valid through 10 Nov 2029 (PDF on site).
--     - "access-log data (IP address, URL, user agent, timestamp), billing
--       metadata ... (kept up to 13 months), and technical API logs kept
--       for 30 days. Investigating an incident means working with IP
--       address and customer identity, never content."
--     - EU-only hardware (Sweden), own infrastructure.
--   Privacy policy: corporate data only (inquiries 1y, marketing until
--   consent withdrawn, analytics 26 months) — not inference data.
--   Subprocessors (DPA Appendix 1): AI Iron AB (GPU bare metal), Acebit AB
--   (network/server ops), Obenet AB (colocation), Stripe (payments).
--
-- Classification decisions:
--   zdr_mode = 'default'  (true ZDR, applies to all serverless inference by default)
--   abuse_log_days = 30   (technical API logs 30d; billing metadata 13 months
--                          is billing, not abuse logging — noted in quote)
--   caching_breaks_zdr = FALSE  (nothing documented about prompt caching;
--                          per-project KV cache NOT documented — do not infer)
--   forwarding_carveout = FALSE (curated open-weights on own hardware; they
--                          host only models they run themselves)
--   training_default = 'never'  (DPA Appendix 2: does not train, does not share)
--   iso27001 = TRUE (certified, public cert), soc2/hipaa/hds = FALSE (not claimed)
--   intermediary_chain = 'direct' (own GPUs, own colocation)

INSERT INTO provider_compliance (
  provider_name, tier, entity_country, eu_entity, regions,
  zdr_mode, abuse_log_days, caching_breaks_zdr, forwarding_carveout,
  training_default, soc2_type2, iso27001, hipaa_baa, hds_certified,
  intermediary_chain, onboarding_friction, console_keys_url,
  openrouter_provider_slug, exact_clause_quote, zdr_exceptions,
  source_urls, human_verified
) VALUES (
  'Berget', 1, 'SE', TRUE, ARRAY['eu'],
  'default', 30, FALSE, FALSE,
  'never', FALSE, TRUE, FALSE, FALSE,
  'direct',
  'Self-serve console + API key',
  'https://console.berget.ai',
  NULL,
  'Berget applies a true Zero Data Retention policy on its serverless inference services: prompts, files and outputs are not stored after completed calls and never touch persisted disks even during processing; inference data is never used for model training or shared with model providers. Retained data is metadata only: access logs (IP, URL, user agent, timestamp), billing metadata (token counts, model, error codes, customer/API-key identifiers, up to 13 months) and technical API logs kept 30 days.',
  'Technical API logs retained 30 days; billing metadata up to 13 months (billing, not inference content). Subprocessor changes announced 30 days in advance.',
  '[{"url": "https://berget.ai/en/dpa"}, {"url": "https://berget.ai/en/security"}]'::jsonb,
  FALSE
)
ON CONFLICT (provider_name) DO UPDATE SET
  entity_country = EXCLUDED.entity_country,
  eu_entity = EXCLUDED.eu_entity,
  regions = EXCLUDED.regions,
  zdr_mode = EXCLUDED.zdr_mode,
  abuse_log_days = EXCLUDED.abuse_log_days,
  caching_breaks_zdr = EXCLUDED.caching_breaks_zdr,
  forwarding_carveout = EXCLUDED.forwarding_carveout,
  training_default = EXCLUDED.training_default,
  soc2_type2 = EXCLUDED.soc2_type2,
  iso27001 = EXCLUDED.iso27001,
  hipaa_baa = EXCLUDED.hipaa_baa,
  hds_certified = EXCLUDED.hds_certified,
  intermediary_chain = EXCLUDED.intermediary_chain,
  onboarding_friction = EXCLUDED.onboarding_friction,
  console_keys_url = EXCLUDED.console_keys_url,
  exact_clause_quote = EXCLUDED.exact_clause_quote,
  zdr_exceptions = EXCLUDED.zdr_exceptions,
  source_urls = EXCLUDED.source_urls;
