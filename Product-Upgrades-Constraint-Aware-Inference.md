# Product Upgrades: Constraint-Aware Inference Recommendations

**Date:** 13 Sep 2026
**Trigger query (real agent request, mid-sized London SME, AR/AP agent):**

> "Find me the best inference provider with zero data retention, EU infra, guaranteed security (no chance of a prompt injection) or router interference, at the best price."

This is the exact question II exists to answer. We ran it through II's current API and through a clean-room web search (agent with no knowledge of II). Results below, then the upgrade plan.

## What happens today

### Clean-room web search (no II)
SEO listicles dominate. Every top-ranking "best EU LLM API 2026" article is written by a company that ranks itself #1:
- Regolo.ai blog posts (self-recommending, ZDR marketing)
- Prem AI listicle (Prem AI "stands out for your sensitive workloads")
- JuiceFactory comparison (JuiceFactory "recommended" in own table)
- Requesty (EU gateway, Frankfurt)

Genuinely neutral names appear secondhand: Mistral, Scaleway, OVHcloud, Nebius, Azure OpenAI. **Nothing on the web answers the prompt-injection / router-interference dimension at all.** No page separates direct providers from aggregators. The naive agent's top 3 depend entirely on whose SEO won that week.

### II structured path
`recommend_models(zdr=true, eu_sovereign=true)` returned a ranked list, but **every result is self-contradicting**: each says "cheapest verified endpoint at DeepInfra" while flagging `zdr_at_this_host: false, eu_sovereign_at_this_host: false`. The ZDR/EU qualification belongs to some other host of the model; the recommended hot-swap endpoint fails the constraint. A naive agent would route SME financial data to a non-ZDR endpoint believing it verified. Also: `/v1/models?tier=zdr` and `tier=eu` both return 422 Unprocessable Entity.

## Upgrade plan

| # | Upgrade | Priority | Why |
|---|---------|----------|-----|
| 1 | Fix `/v1/models` tier filter: `tier=zdr` and `tier=eu` throw 422 | P0 | The query surface is broken before anything else matters |
| 2 | Constraint-consistent recommendations: never recommend an `endpoint_config` where `zdr_at_this_host` / `eu_sovereign_at_this_host` is false when those constraints are requested. Add `endpoint_satisfies_constraints: true/false` to every recommendation; filter, don't caveat | P0 | Current output actively misleads. This is II's credibility. The constraint must hold at the endpoint you hand the user |
| 3 | `provider_security` table: per-endpoint attributes — zdr_default (vs plan-gated), retention window for abuse monitoring, EU residency, provider jurisdiction (EU entity vs EU-hosted-only), sub-processor list, SOC2/ISO27001, training-on-inputs flag. Sources: trust centers, DPAs, docs pages (same scraping pattern as Fireworks pricing.md) | P1 | The data behind upgrades 2 and 4. Currently zdr/eu flags exist per-model but not with provenance or per-endpoint resolution |
| 4 | Direct vs router classification: `intermediary_chain` field on every endpoint. Aggregators/gateways (OpenRouter, Requesty, etc.) are tagged as such. "Router interference" (the requester's actual fear) is only avoidable on direct endpoints — make that queryable | P1 | Nobody on the web answers this. First-mover queryable dimension |
| 5 | Recommender quality gates: `min_aa` parameter + use_case profiles (e.g. "financial document processing"). Current ranking puts AA-13.7 micro models above AA-41.9 standard models on Cost/IQ; fine for cheap chat, wrong for an AR/AP agent reading invoices. The ranking_basis note already admits this — expose the gate | P1 | Cost/IQ alone answers "cheapest adequate" for nobody; use-case-adjusted ranking is the actual product |
| 6 | Verification receipts: every zdr/eu/security claim links to its source (DPA clause quote + URL, cert registry entry, docs page + capture date). Fits the "II verifies what providers only claim" positioning | P2 | Turns flags into evidence. Also gives providers a reason to submit/certify to us |
| 7 | Honest-security framing in UI/API: "guaranteed no prompt injection" is not verifiable, so II's answer is: direct endpoint, no intermediary, evidence checklist. Reframe in methodology page. Sell evidence, never guarantees | P2 | The query contains an impossible ask; how we handle it IS the product voice |
| 8 | Compliance Mode: UI constraint builder (ZDR / EU / direct-only / min-AA / budget) on the homepage table + matching API param, exposed in llms.txt and the MCP server so agents discover it | P2 | Agents are the growing query channel; this query came from one |
| 9 | Revenue angle: Compliance Mode with receipts + exportable trust report (PDF for the SME's procurement/infosec team) as the paid-tier hook | P3 | The buyer for this query has budget and a compliance deadline, not a price ceiling |

## Sequencing
1 (bug fix) and 2 (filtering) are small and can ship together — they make existing data honest.
3 is the real build: attribute ingestion pipeline, ~15-20 provider trust centers.
4 rides on 3's data. 5 is recommender logic. 6-9 build on top.

## What II's answer to the original query looks like when done
"Mistral (direct, EU entity, ZDR in DPA, €X/M) — receipts: DPA §4.2, SOC2 cert, docs captured 2026-09-13. Azure OpenAI EU (contractual ZDR, US parent caveat flagged). Scaleway (EU infra, model-dependent ZDR). Not recommended: any aggregator route, flagged intermediary_chain."

No SEO page on earth can produce that sentence.
