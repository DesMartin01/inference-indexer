# Dossier Verification Queue for Des

**When:** Your review window today (3 Dec 2026).
**What:** 15 provider_compliance dossiers are seeded and live on the API. Each was
auto-extracted from `reports/zdr-audit-dec-2026-brief.md` (audited against primary
docs on 2 Dec 2026). **None is marked human_verified yet.** Your sign-off flips
`human_verified=true, verified_by='des', verified_at=NOW()`.

**How to reply:** plain text, one line per number:
- `1 OK` (or `1 OK but fix X` to correct a field)
- or `all OK`
Anything not answered stays unverified and hidden from the "verified" surface.

---

## The 15 dossiers (zdr_mode summary + the exact clause quote on file)

1. **Scaleway** (FR, EU entity) - Default ZDR. Quote: Serverless HTTP 500 debug may store full request up to 2 weeks (~1 in 1M reqs); Dedicated has no such storage; per-project KV cache cannot be disabled.
2. **OVHcloud** (FR, EU entity) - Default ZDR. Quote: prompts excluded, billing metadata only; Batch mode is beta with no SLA; SecNumCloud scope is offer-specific.
3. **Fireworks** (US) - Default ZDR on open models. Quote: volatile RAM only; Responses API defaults store=True (30d) unless store=False; Batch API excluded from ZDR.
4. **DeepInfra** (US) - Default ZDR on self-hosted. Quote: nothing on disk; forwarded models (Google/Anthropic) subject to upstream terms; bulk inference may temp-store on disk.
5. **Baseten** (US) - Default ZDR on Model APIs + sync Dedicated. Quote: nothing on sync inference; async retains inputs until processed; training cache until project deletion.
6. **Novita** (US/APAC) - Default ZDR on Novita-hosted models only. Quote: 6-month metadata retention; third-party APIs NOT covered (Nov 2026 MiniMax notice).
7. **Venice** (US) - Default ZDR. Quote: prompts/outputs not stored; generated videos stored until downloaded.
8. **Amazon Bedrock** (US/EU/APAC) - Self-serve ZDR via data_retention_mode:none per Region. Quote: does not propagate across Regions; unconfigured fall back to model default.
9. **Together** (US) - Opt-in ZDR. Quote: prompts retained unless disabled in Settings > Profile; June-July 2026 leakage disclosed Nov 2026.
10. **OpenAI** (US) - Approval-gated ZDR. Quote: 30-day abuse monitoring logs default; store:true retains 30d; /v1/realtime not EU-compliant.
11. **Anthropic** (US) - Sales-gated ZDR. Quote: up to 30 days; per-org only, new orgs do not inherit; CORS blocked; code execution excluded.
12. **Mistral** (FR, EU entity) - Approval/contract ZDR. Quote: DPA s.2.3 authorizes abuse monitoring unless ZDR activated; 30-day default; feedback grants training rights.
13. **Google AI Studio** (US) - No default ZDR. Quote: Paid = limited abuse logs; Free = human review + training; transient global caching; Vertex for EU pinning.
14. **Azure** (US/EU) - Approval-gated. Quote: Modified Abuse Monitoring continues for pre-Nov 1 2026 models only; 30-day abuse monitoring default.
15. **Z.AI** (SG) - Unclear. Quote: DPA s.4(b) "not saved on our servers" conflicts with Privacy Policy log/error capture + account-duration retention.

Also attached per provider (not in the quotes above, part of the dossier):
- entity_country, eu_entity flag, regions, certifications (SOC2/ISO27001/HIPAA/HDS),
  intermediary_chain, onboarding_friction, console_keys_url, source_urls.

---

## How the data is stored

Table: `provider_compliance` (Supabase). One row per provider.
API: `GET /v1/providers/{name}/compliance` (all 15 currently return 200).

## What your sign-off unlocks

- Verified badge on the /reports/zdr-audit-dec-2026 page table
- Verified filter on /v1/providers/{name}/compliance (already live)
- The launch post can cite "human-verified" honestly (PRD copy rule)
