# Provider Privacy Research: Staged Findings (Top 25 by endpoint weight)

**Date:** 2026-09-25 | **Status:** STAGED - no DB writes yet, awaiting Des sign-off
**Method:** Public policy pages + trust centers + DPA documents. Every claim is provider-stated with a source URL. No independent verification performed (we aggregate, not certify).

## Proposed schema additions (providers table)
- `zdr_policy` text: default | opt-in | tier-gated | none | unclear | not_found
- `training_data_usage` text: never | opt-out | opt-in | unclear | not_found
- `infra_regions` text
- `log_retention` text
- `privacy_sources` jsonb (list of URLs)
- Keep existing: is_zdr, is_eu_sovereign, zdr_notes, eu_notes, verified_at

## Proposed is_zdr flips (all provider-stated, quoted, sourced)

| Provider | Current | Proposed | Basis |
|---|---|---|---|
| DeepInfra | FALSE | TRUE | "Input data is not stored to disk during inference... Output data is not stored" - default (deepinfra.com/docs/data). Exceptions: Google/Anthropic models, image-gen outputs stored short-term |
| Novita | FALSE | TRUE | "Zero Data Retention is the default for all endpoints, including serverless API calls" (trust.novita.ai/faq) |
| Fireworks | FALSE | TRUE | "Fireworks has Zero Data Retention by default" for open models; exception: Response API store=True (30d, opt-out via store=False) (docs.fireworks.ai/guides/security_compliance/data_handling) |
| Baseten | FALSE | TRUE | "Baseten does not store model inputs, outputs, or weights by default. This ZDR posture applies to synchronous inference out of the box." Async: inputs stored until processed (docs.baseten.co/observability/security) |
| Cloudflare | FALSE | TRUE | "Cloudflare does not use your Customer Content to train any AI models... does not make your Customer Content available to any other customer"; content not stored unless paired with R2/KV/DO/Vectorize (developers.cloudflare.com/workers-ai/platform/data-usage) |
| Z.AI | FALSE | **UNCLEAR (Des decision, option C, 2026-09-25)** | DPA s.4(b) claims "do not store any of the content... not saved on our servers" BUT same policy s.7 retains "input... as long as you have an account"; training language elsewhere; no mechanism disclosed. Des: poor reputation for privacy, hold at FALSE/unclear until absolute proof. Source: docs.z.ai/legal-agreement/privacy-policy.md |

## Confirmed as-is (no flag change)

| Provider | ZDR policy | Training | Log retention | Regions | Sources |
|---|---|---|---|---|---|
| OpenAI | opt-in (approval-gated) | never (API, since Mar 2023) | 30d abuse logs default; excluded under ZDR | US, EU (EEA+CH), UAE | developers.openai.com/api/docs/guides/your-data |
| Azure OpenAI | opt-in (modified abuse monitoring) | never, stated explicitly | Flagged content human-reviewed; no stated duration | Customer geography; Global/DataZone may vary | learn.microsoft.com/.../data-privacy |
| Google | tier-gated | never (paid tier); FREE TIER TRAINS | "limited period" for abuse detection | Vertex: region-pinned at rest; Gemini API: any Google facility | ai.google.dev/gemini-api/terms |
| Together | opt-in (Privacy & Security settings, choose "No") | never w/o opt-in | retention per policy, not numeric | n/a (AWS-hosted) | together.ai/privacy s.2.6 |
| Venice | default (contract-enforced) | never | prompts not stored; uploads deleted <=1h | US | venice.ai/legal/privacy-policy |
| Phala | default (TEE-based) | n/a | no-logs claim | TEE CVMs | phala.com/solutions/private-ai-inference |
| TensorX | default (by design) | n/a | n/a | EU-dedicated compute | tensorx.ai homepage. NOTE: source is marketing homepage, not a legal policy doc |
| Anthropic | unclear (no general ZDR product confirmed) | never (commercial, default) | 30d backend deletion (third-party reported) | n/a | privacy.claude.com article 7996868 |
| Alibaba | unclear | never ("will never use your data for model training") | not_found | Singapore, US, China x2, Japan, Germany | alibabacloud.com/help/en/model-studio |

## not_found this pass (keep FALSE, mark not_found, do not guess)

AtlasCloud (generic ToS only), SiliconFlow (PDPA boilerplate, no API data claim), Parasail (privacy policy covers personal data only), SambaNova (same), CoreWeave (processor-role policy, no inference ZDR claim), GMICloud (JS-rendered page, no data extracted), StreamLake (nothing public found), DigitalOcean GenAI (not fetched this pass).

## Impact estimate if flips land
ZDR-reachable priced models: 105/783 (13%) -> ~460/783 (~59%): DeepInfra 158 + Novita 139 + Fireworks 24 + Baseten 14 + Cloudflare 18 + Z.AI 20 + existing Venice 97 + Phala 21 + TensorX 18 + AkashML.

## Presentation rule (from this pass)
The binary is_zdr hides the real product tiers: default (DeepInfra/Novita/Fireworks/Baseten) vs opt-in approval-gated (OpenAI/Azure) vs tier-gated (Google). A privacy-filtering agent cares about this distinction. -> zdr_policy field is the payload; is_zdr = (zdr_policy == 'default').
