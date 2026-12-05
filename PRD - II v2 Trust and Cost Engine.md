# PRD — InferenceIndexer v2: The Trust & Effective-Cost Engine

**Date:** 30 Nov 2026
**Author:** Frank (from Des's Gemini/Antigravity strategy session + II vault research)
**Status:** DRAFT — awaiting Des sign-off on numbered decisions. No code written.
**Trigger:** Traction stall (GA: 330 views/mo, 6s engagement, $0). Traffic is 95% probers/crawlers. Three scrapers dead since Oct. Position validated by fresh competitor scan, but the window is narrowing (Vercel Audited ZDR launched Nov 2026).

---

## 1. Vision & Goals

### One-line vision
II becomes the **independent, agent-queryable authority on verified inference trust (ZDR/DPA/residency/security) and effective cost per solved task** — the only engine that answers "cheapest endpoint for this task that is *actually* EU-sovereign, *actually* zero-retention, and *actually* serves the real model" with receipts.

### Why now (the honest diagnosis)

| Signal | Reading |
|---|---|
| GA: 307 users, 1.07 views/user, 6s engagement, 0 key events | Humans bounce; site reads as a directory, not an answer |
| Lightsail: 90k req/8d but ~31% from top-10 IPs; mcpbeat/SentinelOracle/alalanet are liveness-only | Agent traffic is prober illusion (Reality B confirmed) |
| MCP: tools/list dominates, tools/call thin; agent-api mostly /v1/models slug crawling | No agent is *using* the data, they're scraping it |
| Integrity check failed 5 weeks running: moonshot/openrelay/sarvam scrapers dead since 22 Oct, 17/81 providers unpriced, 185 models unpriced, AA ingest scored=0 for 3 days | Breadth is rotting faster than depth accrues |
| OpenRouter stripped 125 endpoints from ZDR eligibility after security disclosures (22 Nov 2026); Vercel launched Audited ZDR tier (launch partners Baseten, Modal, Wafer; reports due 9 Dec 2026) | The market is actively demanding verified ZDR right now. Attention window is open |

### Goals
1. **G1 — Honest core:** every privacy/quality claim on II is either verified-with-receipt or explicitly labelled unverified. No "in development" badges on the flagship pages.
2. **G2 — Defensible wedge:** 20 providers × ~20 core models covered *deeply* (dossiers + evals + telemetry) instead of 81 shallowly.
3. **G3 — Self-owned ranking:** replace third-party-score-dependent Cost/IQ ranking with self-owned deterministic evals driving **Effective Cost per Solved Task (ECT)**.
4. **G4 — Distribution:** programmatic compliance pages + llms.txt + one flagship audit report. Become citable by search-grounding agents.
5. **G5 — Validation-gated spend:** 30-day traction gate decides whether paid features get built. No Stripe, no dashboards before the gate.

### Non-goals (explicit)
- **No** migration off Vercel/Supabase. Stack stays. (Gemini's advice here is correct and matches the Sep 2026 architecture.)
- **No** paid billing/webhooks/dashboards in the validation window. Email/Slack early-access signup only.
- **No** affiliate/referral revenue from providers or routers, ever. Independence is the moat (vault v7 memo, unchanged).
- **No** new competitor features copied feature-for-feature (latency pinger, price table).
- **No** claims of "guaranteed no prompt injection" or any security guarantee. Evidence checklist framing only (Product-Upgrades doc, item 7).
- **No** "coming soon" promises for unbuilt features; no "forever" commitments (Des copy rules).
- **No** ZDR claims stated as absolute. Tiered vocabulary only (see §4.1) — "verified ZDR" means what the DPA clause says, quoted and dated.

### Success definition (30-day gate, §9)
Non-prober /v1/recommend + MCP tools/call usage ↑, human engagement 6s → 45s+, Search Console clicks ↑, ≥10 early-access alert signups. Pass → build paid layer. Fail → stop and replan per v7 Phase -1 discipline.

---

## 2. What's already built — do NOT rebuild

The Gemini session specced several things as new that already exist. Verified against the repo and vault:

| Already shipped | Where |
|---|---|
| Hourly price pipeline, 200k+ snapshot rows, 1.06M snapshots | Lightsail `pipeline.py`, Supabase |
| `/v1/recommend` + `/v1/explain` with constraint filters | Deployed; spec + impl log in vault |
| Constraint-consistency fixes (endpoint-satisfies-constraint filtering) | Product-Upgrades items 1–2, Sep 2026 |
| MCP server (10 tools incl. recommend/explain), PyPI package, agent skill | `mcp-server/`, PyPI, GitHub |
| SIT/TPI price index + methodology pages | Live |
| `probe_quality.py`, direct scrapers (alibaba, engy, tensorx, zai working) | Repo |
| Homepage v6 engine-first redesign | Live since 23 Sep 2026 |
| llms.txt, sitemap, agent discoverability scaffolding | Live |
| Privacy/compliance schema plan (top-20, sources+dates) | v7 memo Phase 1 — specced, not built |
| Held-out task suite plan, probe API-keys TODO | `TODO-API-Keys-for-Probes.md`, `probe_quality.py` |

**The v2 PRD is therefore a re-scoping and deepening of the v7 plan, not a green-field rebuild.** Gemini's contribution that is genuinely new: the 20-provider hard cap, the ECT formula replacing AA-dependent Cost/IQ, the cross-host fidelity canary, and the competitor scan below.

---

## 3. Competitive landscape (verified 30 Nov 2026)

Every site Gemini named was checked live. Corrections and additions in bold.

| Player | What it does (verified) | Threat to II | What it lacks |
|---|---|---|---|
| Artificial Analysis | Intelligence/price/TTFT; endpoint-accuracy index (3 models, Aug 2026) | Owns generic leaderboards | No DPA/ZDR work, no uptime history, endpoint coverage tiny |
| OpenRouter | Routing marketplace; stripped **125** endpoints from ZDR after security review (22 Nov 2026) | Owns routing | Sells the inference it rates; labels self-declared |
| pricepertoken.com | Price tables + free pricing MCP server | Owns "price table for humans" | No verification, no task-cost model |
| **pricetoken.ai** | Open-source real-time pricing REST API + npm/PyPI (verified live) | **Owns "pricing API" lane — do not compete here** | No compliance, no telemetry |
| llmlatency.dev | Multi-region TTFB/TTFT/uptime, JSON API, MCP, deprecation calendar | Owns latency/uptime pings | No price, no compliance, no fidelity |
| **ttft.eu** | EU open-weight TTFT/throughput/price, live with real EU host data (munito, melious, geometric, entrim, inceptron, berget, tensorx, scaleway, nebius, mistral) | Owns "EU speed+price" niche | Pre-launch polish; no compliance/ZDR; no closed labs; no agent API |
| **euvetted.com** | **Manually verifies DPAs, sub-processors, CLOUD-Act exposure for 259 SaaS products, re-checked quarterly, incl. a Sovereign AI category (12 products)** | **Closer to II's compliance lane than Gemini claimed. It does DPA teardown + receipts for SaaS. But: no live pricing, no telemetry, no per-endpoint granularity, no agent API, no model×host matrix** | Inference-specific depth |
| sovereigntyscore.io | One-off €99 stack sovereignty audits | Minor | SaaS-stack consulting, not an index |
| **openbenchmarks.com** | **YC-backed domain benchmarks; OB-Inference (Microtasks) ran 600 paired requests/provider across 10 providers (Sep 2026)** | **This is the nearest neighbour to the eval/canary idea. It measures task correctness per provider but: no pricing layer, no compliance, no ZDR, no EU angle, no recommend API** | Combined trust+cost engine |
| **Vercel Audited ZDR** | **NEW (Nov 2026): independent security firm audits provider ZDR end-to-end; public reports; canary monitoring between audits; Baseten/Modal/Wafer launch partners** | **Biggest new threat. Validates the demand, but: Vercel is a gateway selling the traffic it audits (conflicted), audits are point-in-time + partner-only, gated inside its own AI Gateway, no public scorecard across providers, no pricing/cost layer, no model-level evals** |
| cascadeflow.ai | In-process agent runtime governance (MIT, 3.9k stars); routes cascades, enforces policy | Complementary — potential integration partner (downstream consumer of II's guardrail feed) | Not an index |
| Portkey | Acquired by Palo Alto Networks (closed May 2026) | Confirms gateway consolidation; gateways are buyers, not competitors | — |

**Verdict on the white-space claim:** the *combination* — independent + verified ZDR/DPA per endpoint + per-host fidelity + ECT + agent-queryable solver + EU depth — remains unclaimed. But "nobody does compliance verification" is now false as a broad statement (Vercel audited tier, euvetted for SaaS). II's differentiation must be stated precisely: **provider-neutral, endpoint-granular, always-on (not point-in-time), cross-provider public scorecard, free for agents, monetised only buyer-side.** The PRD copy must name Vercel's tier and answer "why trust an independent scraper over a paid audit": audits are point-in-time, provider-funded, and locked inside one gateway; II watches continuously across every provider and publishes the diffs.

---

## 4. Product spec

### 4.1 Verified Trust layer (privacy + security)

**Provider compliance dossier** — one per Top-20 provider, human-reviewed, machine-maintained:

```
provider_compliance (
  provider_slug, checked_at, source_url,
  zdr_mode: default | approval_gated | contractual | hardware_tee | none,
  abuse_log_days: int | null,          -- 30-day abuse logging breaks naive ZDR
  caching_breaks_zdr: bool,            -- prompt caches, batch APIs, vector stores
  training_default: opt_out | opt_in | on,
  eu_residency: full | partial | none, -- per-region endpoints listed
  eu_entity: bool,                     -- EU entity vs EU-hosted-only (CLOUD Act)
  soc2: type1|type2|none, iso27001: bool, hipaa_baa: bool,
  sub_processors: jsonb,               -- chain, with US exposure flags
  exact_clause_quote: text, source_urls: jsonb,   -- receipts
  vercel_audited_zdr: bool | null,     -- link report if published
  human_verified: bool, verified_by, verified_at
)
```

**Policy diff watcher** (runs on Lightsail): daily hash of each provider's DPA/privacy/terms/sub-processor pages; on change, extract candidate diff, store in `policy_change_events`, alert Des for 15-minute human review. LLM only *extracts*; only Des approves. One hallucinated compliance claim kills the franchise — this is the vault's "one wrong ZDR claim" risk control made structural.

**Security claims framing:** provider certifications (SOC 2/ISO/HIPAA/BAA), BYOK/VPC, guardrail add-ons, and whether enabling guardrails breaks ZDR — all recorded per endpoint. Prompt-injection risk is a **model-level empirical measurement** (below), never a host claim.

### 4.2 Task-Readiness layer (quality, self-owned)

**Deterministic Agent-Readiness Suite** — 40–60 parameterized tasks, auto-graded, no LLM-as-judge:

| Bucket | Count | Grading |
|---|---|---|
| Tool-use & schema reliability | ~15 | Pydantic/jsonschema strict validation, incl. abstention cases |
| Coding & patching | ~15 | Unit-test execution |
| Long-context extraction | ~15 | Deterministic answer matching with distractors + "not present" traps |
| Constraint following | ~10 | IFEval-style programmatic checks |
| Prompt-injection resistance | ~5 | Adversarial instructions in untrusted context; measure leak % |

- Parameterized templates re-randomized per cycle (anti-memorization).
- Full suite run **once per model release**, not hourly. Canary subset runs continuously.
- **Cross-host fidelity canary:** 5–10 fixed prompts run daily against every host serving the same open-weight model (glm, deepseek, kimi, llama, qwen, gpt-oss across direct + Together/Fireworks/DeepInfra/Groq/Scaleway/Nebius/tensorx...). A host whose pass rate drops vs. reference gets a **quantization-suspect badge with evidence**. This is the differentiator AA covers on only 3 models and openbenchmarks covers without a pricing/compliance join.
- **Telemetry probes:** TTFT p50/p95, tokens/sec, HTTP error rate, uptime — hourly for cheap endpoints, 4–6h for frontier. Store in `host_telemetry_rollups` (7d/30d windows).

### 4.3 Effective Cost per Solved Task (ECT) — replaces AA-dependent Cost/IQ

```
tokens_per_attempt = avg_input + avg_output + avg_reasoning   (measured from suite runs)
expected_attempts  = 1 / pass_rate
ECT(workload)      = tokens_per_attempt × blended_price × expected_attempts
                     ÷ cache_adjustment(workload)
```

Workload profiles (selectable): Coding Agent (10:1 in:out, cache-hit assumption), RAG/Extraction (20:1), Chat (3:1), custom. `blended_price` = II's own SIT blend (keep 40/60 methodology; publish AA's 7:2:1 alongside where caching matters — existing pitfall note).

**Ranking:** constraint floors first (ZDR mode, EU residency, security certs, max TTFT, min uptime, min pass-rate, min injection-resistance), then Pareto-optimal set on (ECT, pass_rate, TTFT), then cheapest ECT. No division-by-IQ anywhere. AA scores retained as a *secondary reference column*, clearly labelled third-party, not the ranking basis. **This removes the AA v4.3→v5.0 rebase fragility and the scored=0 single-point-of-failure from the ranking path.**

### 4.4 Scope cut: 81 providers → Top 20; 1,295 slugs → ~20–25 core models

**Provider shortlist** (per Gemini's matrix, sanity-checked against real EU-host data seen on ttft.eu):

| Group | Providers |
|---|---|
| Frontier direct | OpenAI, Anthropic, Google AI Studio, xAI, Mistral, DeepSeek direct, Alibaba (Qwen), Z.ai (GLM) |
| Hyperscalers | AWS Bedrock, Google Vertex AI, Azure AI Foundry |
| Open-weight hosts | Together, Fireworks, DeepInfra, Groq, Cerebras, Baseten |
| EU sovereign | Scaleway, Nebius, OVHcloud |
| Benchmark reference | OpenRouter (routing baseline + ZDR-strip tracking) |

Swap rule: slots are negotiable on demand evidence (moonshot/Kimi is in real demand per ttft.eu host coverage — treat "Kimi via EU hosts" as covered; fix `moonshot_direct` or drop the direct scraper). The rule is the **hard cap of 20**, not the exact names.

**Model shortlist (~20–25):** frontier tier (Claude Opus/Sonnet current, Gemini 4 Carbon/Neon/Hydrogen, GPT-6.x current, Grok current, Mistral Large 4, Qwen flagship, GLM 5.3), workhorses (DeepSeek V4/V4.1 Flash, GLM 5.3-flash, Qwen3.8-27b, gpt-oss-120b, Kimi K2.6/K2.7), plus multi-hosted open weights where the cross-host comparison bites, plus Llama 3.3 70B (GA-proven organic traffic — keep the page, 301-redirect if slug changes). Final list fixed in Phase 0 from Search Console data — **do not prune any slug that currently brings clicks** (Gemini's own caveat, adopted).

**Slug policy:** retired model pages get 301 redirects to the closest live page or a compact archive page. No 404s for previously-indexed URLs.

**Retired scrapers:** `openrelay_direct`, `sarvam_direct` retired (not Top-20). `moonshot_direct`: fix or replace with Kimi API pricing page scrape. Data-integrity cron updated to the new scope so it stops failing on retired sources.

---

## 5. Site & API changes

### 5.1 Homepage
Above the fold: **constraint solver + ECT calculator** (exists in embryo as homepage v6 engine panel — deepen it). Pick workload + floors (privacy/residency/security/latency/budget) → instant Pareto-ranked table with receipt links and one-click "Copy API / MCP / Gateway JSON". Static `<title>` (drop the model-count fragmenting — GA confirmed three title variants). Kill any "in development" badge on homepage-facing claims.

### 5.2 New page families (programmatic SEO)
- `/providers/<slug>` — provider report card: dossier summary, ZDR/DPA/residency/security, telemetry, policy-change history, receipts. One per Top-20.
- `/models/<slug>` — cross-host matrix: price, fidelity, ZDR, ECT per host of the same weights.
- `/compare/<a-vs-b>` — precomputed pair pages for high-intent queries ("fireworks-zdr-dpa-review", "eu-sovereign-inference-providers").
- `/llms.txt` updated; JSON-LD on all of the above.
- Copy rules: no guarantee language, no forever promises, no coming-soon, `[COPY]` slots for Des.

### 5.3 API / MCP v2
- `/v1/recommend` returns ECT + constraint-satisfaction + **receipts** (probe IDs, clause quotes, source URLs, capture timestamps) per recommendation.
- MCP tools gain `get_effective_cost` and `get_compliance` (or recommend/explain gain those fields). tools/list/docs updated so directory crawls surface the new capability.
- Performance: precomputed Supabase materialized views so endpoints answer <50ms (fixes the 499/504 pattern — 6,459 of the 499s were a crawler aborting on slow `/v1/models/<slug>`; the underlying latency is real).
- Fix `tier=zdr`/`tier=eu` 422s (Product-Upgrades P0 item 1 — verify it's still broken before fixing).

---

## 6. Viability assessment (Des's three questions)

| Question | Answer |
|---|---|
| **Where does this sit on the site?** | Homepage solver (replaces directory-first fold), /providers/* and /models/* (replaces thin list pages), /v1/recommend + MCP (existing surfaces, richer payload). No new product shell. |
| **Cost per result served?** | Marginal probe/eval burn $25–60/mo (frontier probes at 4–6h cadence, canary <$5/mo, diff-watcher <$2/mo). Serving cost *falls* — precomputed views vs today's uncached 90k-req load. Does not scale badly with popularity: data accrues per provider, not per user. |
| **Likely interest / revenue streams, ranked?** | 1. **Change-feed subscriptions** (deprecation/outage/price/policy-change webhooks; $99–299/mo) — high viability, already the v7 thesis, this PRD deepens the payload with trust events. 2. **Compliance exports / procurement packs** (timestamped DPA dossiers, PDF/JSON) — medium, buyer = SME-Enterprise procurement, matches the real Sep 2026 agent query. 3. **Signed guardrail feeds for gateways/frameworks** (cascadeflow, LiteLLM licensing) — medium, needs distribution. 4. Provider badges — low, deferred until methodology is public (proof-of-reserves risk). No affiliate. Honest verdict: differentiator-first, revenue-second; the 30-day gate decides if the buyer demand is real before any billing build. |

---

## 7. Technical architecture (unchanged stack, new layers)

```
Lightsail (Hermes + cron):          Vercel:                       Supabase:
  price pipeline (existing)   ────►   Next.js site                price snapshots (existing)
  telemetry probes (NEW)      ────►   homepage solver             + provider_compliance (NEW)
  fidelity canary (NEW)       ────►   /providers /models /compare + policy_change_events (NEW)
  eval runner (NEW)           ────►   /v1/recommend /v1/explain   + model_eval_runs (NEW)
  DPA diff watcher (NEW)      ────►   /v1/models <50ms views      + host_telemetry_rollups (NEW)
  policy-change alerts → Des          /mcp + /.well-known         + materialized views (NEW)
```

- Eval runner + canary: Python on Lightsail, provider API keys from `TODO-API-Keys-for-Probes.md` list (warn before handling keys; secrets never in chat).
- Eval token budget: ~$35–90 for the initial 20-model full run; provider minimum top-ups are the real cash item ($100–250 parked credit) — start with 10–12 providers that need no deposit to halve it.
- Integrity cron re-scoped to Top-20 (stops 5-week failure noise on retired sources).

---

## 8. Build phases & gates

| Phase | Content | Effort | Gate |
|---|---|---|---|
| **P0 — Audit & prune** | Repo/route/schema audit; fix slow `/v1/models/<slug>`; fix 422s; scope Search Console for keep-list; retire/redirect pruned slugs; re-scope integrity cron | 5–7h | Keep-list approved by Des |
| **P1 — Trust layer** | Compliance schema; diff watcher; scrape+extract 20 dossiers; Des verifies each (~15–20 min each) | 8–10h | 20 dossiers human-stamped |
| **P2 — Quality layer** | Eval suite build; injection canary; fidelity canary; telemetry probes live; first full 20-model run | 8–10h | 14 days of probe history |
| **P3 — Engine + UI** | ECT engine; homepage solver; report-card pages; /compare; llms.txt; API/MCP receipts | 8–10h | Staging review by Des |
| **P4 — Launch & report** | Flagship empirical report ("Top 20 providers: what ZDR claims actually hold"); HN/Reddit/X; MCP directory submissions; early-access signup | 4–5h | — |
| **GATE — 30-day verdict** | Measure §9 metrics | — | Pass → paid layer per v7 Phases 3–4. Fail → stop, replan, run v7 Phase -1 demand calls before more build |

Two-gate budget variant (Gemini's, adopted): ship 10–12 highest-contrast providers by week 2, share early with 5–10 target engineers, then finish the 20.

---

## 9. Metrics (30-day gate)

| Metric | Baseline (23 Nov) | Gate |
|---|---|---|
| GA engagement time | 6s | ≥45s median |
| GA views/mo (humans) | 330 | ≥1,500 |
| Non-prober /v1/recommend + MCP tools/call /day | thin (quantify in P0) | 10× baseline |
| Search Console clicks/wk | TBD in P0 | 3× baseline |
| Early-access alert signups | 0 | ≥10 |
| Integrity check | failing 5 wks | green 4 consecutive weeks |

Weekly digest cron extended with these lines so the gate measures itself.

---

## 10. Budget (Des-set)

| Item | Amount |
|---|---|
| One-off build (eval run, provider credit deposits, misc) | **$200** |
| Monthly ops (probes, canary, evals, diffs) | **$100** buffer (expect $25–60 actual) |
| Monthly tweaks/new models/UX | **$50** |
| Antigravity/Google AI Pro (if needed for Neon build access) | ~$20/mo — **confirm current plan state** |
| Vercel Pro / Supabase Pro | $45/mo **only if current tiers block commercial use or hit limits — decide in P0** |

Neon API pricing verified: $3/$15 per 1M in/out ($0.15 cached input; batch 50% off). Neon is the *build* model inside Antigravity; II's runtime extraction jobs stay on cheap models.

---

## 11. Risks & mitigations

| Risk | Mitigation |
|---|---|
| One wrong ZDR/DPA claim kills credibility | Human sign-off on every dossier; clause quotes + URLs + timestamps; tiered vocabulary; "informational, not legal advice" disclaimer |
| Vercel Audited ZDR commoditises ZDR verification | Differentiate: continuous vs point-in-time, all-providers vs partner-tier, endpoint-granular, public scorecard, price+cost join. Reference their tier honestly in copy |
| Pruning 81→20 loses existing SEO/indexed pages | GSC-driven keep-list; 301s; archive pages |
| Eval suite gamed/stale | Parameterized regeneration; re-runs on release; canary continuity |
| Probe API spend creep | Hard cap in config; weekly burn line in digest |
| Alert fatigue if feed launches too eager | Severity taxonomy before any webhook ships (paid phase only) |
| Time evaporates (this is a side project) | Two-gate budget rule; gate metrics auto-measured in weekly digest, not by memory |

---

## 12. Decisions for Des (sign off before Phase 0)

1. **Adopt the wedge positioning?** "Independent Trust & Effective-Cost Engine" as the site's identity (homepage, meta, llms.txt). Y/N
2. **AA demotion:** self-owned evals become the ranking basis; AA stays as labelled secondary reference. Y/N
3. **20-provider cap:** approve the shortlist in §4.4 (and the moonshot fix-or-drop call). Y/N + edits
4. **Slug policy:** 301-redirect retired model pages, keep Llama 3.3 70B page regardless. Y/N
5. **Vercel Pro / Supabase Pro:** upgrade now ($45/mo) or stay Hobby/Free until the gate passes? Recommend: stay until a gate metric forces it.
6. **Launch report:** commit to publishing the "Top 20 ZDR/DPA/Fidelity Audit" as the launch flagship (Des drafts headline copy, Frank assembles data). Y/N
7. **Build model:** Antigravity + Gemini Neon for repo work, Hermes/Lightsail for probes/crons — confirm Google AI plan state (quota refresh 7 Dec noted).
8. **Budget:** $200 / $100 / $50 confirmed as set.

## 13. Open questions

1. What is the real non-prober `/v1/recommend` + `tools/call` daily count? (P0 measurement, quantifies Reality A vs B precisely.)
2. Which of the 17 unpriced providers overlap the Top-20 keep-list vs get retired? (P0.)
3. Does the current Google AI plan already include Neon, or is Pro needed? (Affects budget line only.)
4. GSC top queries — which model slugs currently earn clicks? (P0, before pruning.)
5. Kimi: fix `moonshot_direct` scraper or cover Kimi via EU-host endpoints only? (P0 decision, low stakes.)

---

## Appendix A — fact-check of the Gemini session (what was verified 30 Nov 2026)

| Gemini claim | Verdict |
|---|---|
| llmlatency.dev exists, MCP + JSON API + deprecation calendar | ✅ verified |
| pricetoken.ai open-source pricing API | ✅ verified (real, active) |
| pricepertoken.com + free pricing MCP | ✅ verified |
| ttft.eu EU open-weight benchmark | ✅ verified live (small, pre-launch polish, no search footprint) |
| euvetted.com SaaS-only DPA directory | ⚠️ real but **understated**: manual DPA/sub-processor/CLOUD-Act verification with a Sovereign AI category — the nearest human-verification analogue; still no inference granularity |
| openbenchmarks.com build-vs-buy benchmarks | ✅ verified (YC-backed; OB-Inference ran 600 paired req/provider × 10 providers) |
| Portkey acquired by Palo Alto Networks | ✅ verified (closed 29 May 2026) |
| OpenRouter stripped ~100 endpoints from ZDR | ✅ verified, actual number **125**, 22 Nov 2026, 3 providers offboarded |
| Gemini 4 Neon $3/$15 pricing | ✅ verified (multiple sources) |
| Antigravity plan tiers / quota behaviour | ⚠️ plausible, not independently verified; check plan state in P0 |
| "Nobody owns verified privacy/compliance for inference" | ⚠️ **directionally true, no longer literally true** — Vercel Audited ZDR (Nov 2026) is the exception; positioning must answer it |
| cascadeflow as integration partner | ✅ plausible (lists Hermes Agent among supported frameworks) |
