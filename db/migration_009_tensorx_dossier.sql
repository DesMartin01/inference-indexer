-- Migration 009: TensorX dossier - PRD-II-v2 Phase 4 Tier-1 expansion
-- Source documents, read 4 Dec 2026:
--   DPA (updated Oct 2026): https://tensorx.ai/dpa/
--     - s.2.2.3: "TensorX does not store, log or otherwise retain Customer API
--       Data. Customer API Data is processed only transiently in ephemeral
--       memory solely to the extent necessary to provide the Services and is
--       not persisted to any storage system. Accordingly, the return or
--       recovery of Customer API Data by TensorX is technically impossible."
--     - Annex 1(b): "Customer API Data is processed exclusively on a
--       transient basis for the duration necessary to perform the requested
--       inference operation. Upon completion of the request, TensorX does
--       not retain Customer API Data."
--     - Annex 1(b): operational processing includes "abuse detection and
--       prevention, security investigations ... and the retention of
--       operational metadata" - metadata only, not API Data.
--     - Annex 1(c) note: "TensorX does not store Customer API Data. All
--       prompts and completions are processed in ephemeral enclaves and are
--       not persisted to any storage system."
--   Trust & Security page: https://tensorx.ai/trust-security/
--     - ZDR: volatile memory only, never stored, not logged, not trained on.
--     - EU infrastructure: Dublin (Digital Realty) + Helsinki (Verda).
--     - ISO 27001: "In Progress (infrastructure partner certified)" - NOT
--       certified themselves. SOC 2 planned. => all certs FALSE.
--     - Sub-processors include G-Core Labs, Scaleway, AWS EMEA (all EU DCs),
--       Resend + Intercom (US with SCCs, but those handle support/email not
--       inference data).
--
-- Classification decisions:
--   zdr_mode = 'default' (transient-only processing applies to all customers,
--              no gate, DPA auto-incorporated into ToS)
--   abuse_log_days = NULL (no abuse-log window documented for API data; abuse
--              detection operates on metadata, content never retained)
--   caching_breaks_zdr = FALSE (no prompt caching documented)
--   forwarding_carveout = FALSE (hosts open-source models on own/served EU
--              infra; "selected providers" is a routing preference field but
--              their model routing is their own infra)
--   training_default = 'never' (s.2.2.3 + FAQ: never train or fine-tune)
--   all certifications FALSE (ISO 27001 only "in progress" via partner)
--   intermediary_chain = 'direct' (own GPU platform; sub-processors are
--              infrastructure providers, not model routers)
--   eu_entity = TRUE (TensorX Ltd, Dublin, Company No. 796387)

INSERT INTO provider_compliance (
  provider_name, tier, entity_country, eu_entity, regions,
  zdr_mode, abuse_log_days, caching_breaks_zdr, forwarding_carveout,
  training_default, soc2_type2, iso27001, hipaa_baa, hds_certified,
  intermediary_chain, onboarding_friction, console_keys_url,
  openrouter_provider_slug, exact_clause_quote, zdr_exceptions,
  source_urls, human_verified
) VALUES (
  'TensorX', 1, 'IE', TRUE, ARRAY['eu'],
  'default', NULL, FALSE, FALSE,
  'never', FALSE, FALSE, FALSE, FALSE,
  'direct',
  'Self-serve console, card or crypto top-up',
  'https://console.tensorx.ai',
  NULL,
  'Customer API Data is processed only transiently in ephemeral memory solely to the extent necessary to provide the Services and is not persisted to any storage system; return or recovery of Customer API Data by TensorX is technically impossible. Prompts and completions are processed in ephemeral enclaves, never logged, never used for training, and never shared with model providers or third parties. TensorX may process operational metadata for billing, reliability monitoring and abuse detection, but that processing excludes Customer API Data.',
  'ISO 27001 "in progress" (infrastructure partner certified, not TensorX itself); SOC 2 planned. Sub-processors include US-based Resend and Intercom under SCCs for email/support (not inference data). EU infrastructure: Dublin (Digital Realty) and Helsinki (Verda).',
  '[{"url": "https://tensorx.ai/dpa/"}, {"url": "https://tensorx.ai/trust-security/"}]'::jsonb,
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
