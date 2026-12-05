# PRD: InferenceIndexer.ai v2 Rebuild - Trust, Fidelity & Effective-Cost Engine

**Document status:** APPROVED BY DES (2 Dec 2026) - ready for handoff to GLM 5.3 for implementation
**Date:** 2 December 2026
**Author:** Frank Drebin (Gemini 4 Neon) from Des Martin's strategy, design review, and primary DPA audit
**Repo:** `/home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange`
**Live URL:** `https://www.inferenceindexer.ai` (API: `https://api.inferenceindexer.ai`)
**Approved Visual Reference:** `mockups/homepage-workbench-impeccable.html` (Impeccable detector: 0 findings, 0 advisories)
**Supersedes:** `PRD - II v2 Trust and Cost Engine.md` (30 Nov 2026 draft)

---

## 1. Product Vision, Diagnosis & Goals

### Headline & Positioning
- **Homepage H1:** `Verify AI inference before you ship it.`
- **One-line identity:** Independent AI inference trust, host fidelity, latency, and effective-cost engine for engineers and AI agents.
- **Core promise:** Quickly find better-priced, higher-quality, lower-latency, more private and secure inference by geography, backed by verifiable primary receipts rather than provider marketing checkboxes.

### Why This Rebuild Exists (Verified Evidence)
1. **Humans bounce in 6 seconds:** GA shows 330 views/mo, 307 active users, 1.07 views/user, 6s engagement, 0 key events. Visitors do not grasp the core benefit fast enough and see unverified/"in development" flags on the exact trust axes II promises.
2. **Agent traffic is mostly prober noise:** Lightsail saw 90,275 requests over 8 days, but `mcpbeat`, `SentinelOracle`, `alalanet-prober`, and a single AWS `node` crawler causing 6,459 `499` aborts on slow `/v1/models/<slug>` routes dominate volume. Genuine `/v1/recommend` and MCP `tools/call` traffic is thin.
3. **Maintenance rot on long-tail scrapers:** Weekly data-integrity check failed 5 consecutive runs because `moonshot_direct`, `openrelay_direct`, and `sarvam_direct` broke in Oct 2026 and 17/81 providers had no priced models.
4. **Market inflection point (Nov 2026):** Following Dragos's canary-token disclosures (19 Nov), OpenRouter off-boarded 3 providers and stripped **125 endpoints** from ZDR eligibility (22 Nov). Vercel launched Audited ZDR on AI Gateway (partner-only, point-in-time, inside a conflicted gateway). The market now actively understands that a router's `zdr: true` checkbox is unreliable.

### Primary Goals
1. **G1 - Time to understanding (<3s):** First viewport immediately communicates all four verified axes (Price/Effective Cost, Quality/Fidelity + Latency, Privacy/ZDR by Geography, Security) with zero "in development" or "coming soon" placeholders.
2. **G2 - Time to first action (<5s):** Pre-loaded interactive Recommender Workbench on first paint with one-click presets, region/ZDR/workload/security filters, monthly savings math, quoted DPA receipts, and zero-friction switching recipes (Direct SDK + OpenRouter/LiteLLM pin).
3. **G3 - Real differentiation vs. OpenRouter and `llmlatency.dev`:** Pair primary-source DPA clause audits (catching 30-day abuse logs, `store=True` traps, third-party forwarding carve-outs, org/region non-inheritance) with cross-host quantization fidelity canaries, live TTFT/uptime probes, and Effective Cost per Solved Task (ECT).
4. **G4 - Reduce bounce rate & drive repeat visits:** Add a live weekly Trust & Fidelity Changelog, cross-host comparison matrix, copyable "Vendor Proof Summary" for Slack/PR security reviews, and a free DPA/drift alert subscription.
5. **G5 - Bounded maintenance & validation-gated spend:** Cap audited/probed Tier 1 at **25-30 regional + global hosts** (while keeping passive OpenRouter pricing in Tier 2 at $0 cost). Do not build Stripe billing or paid dashboards until the 30-day traction gate passes.

### Explicit Non-Goals (Hard Rules)
- **No migration off Vercel, Supabase, or Lightsail.** Keep the existing stack.
- **No "coming soon", "in development", or "forever" copy** anywhere on public pages. Violations reject the build.
- **No black-and-gold vibecoding or AI-slop UI tells.** Must pass `impeccable detect` with **0 primary findings** before deploy.
- **No affiliate or referral commissions** from providers or routers on ranked recommendations. Independence (0% commission) is the moat.
- **No LLM in the `/v1/recommend` answer path.** Deterministic ranking and template receipts only.
- **No fake or placeholder data in production.** Every compliance quote, latency number, and pass rate rendered on live pages must come from Supabase.
- **No Stripe billing, paywalls, or paid webhook delivery** before the 30-day gate passes. Early-access email capture only.
- **No claims of "guaranteed no prompt injection".** Frame security strictly as verifiable posture (certifications, intermediary chain, empirical instruction-hierarchy score where tested).
- **No em-dashes in user-facing copy.** Use colons, commas, or standard hyphens.

---

## 2. Viability Assessment (Commercial Gate)

| Question | Verified Answer |
|---|---|
| **1. Where does this sit on the existing site?** | Replaces homepage `/` (`page.tsx` + `EnginePanel.tsx`), upgrades `/providers/[providerName]`, `/models/[...modelId]`, `/methodology`, `/for-agents`, `/api-docs`, and `/llms.txt`. Adds `/compare/[slug]` programmatic pages and `/reports/zdr-audit-dec-2026`. No new app shell or domain. |
| **2. Cost per result served & scaling?** | Serving cost **falls** versus today because `/v1/models/<slug>` and workbench queries read from precomputed materialized views / TTL cache (<50ms) instead of live uncached joins. Data acquisition scales with **provider count (capped at 30)**, not user traffic: Gate 1 probes + 15-task canary cost **$15-$35/mo** (full 28 hosts + occasional new-model evals: **$25-$60/mo**, well inside the $100/mo buffer). Hosting stays on existing Lightsail + Vercel Hobby + Supabase Free (compacted to ~426MB with monthly collapse + vacuum) until commercial billing activates post-gate. |
| **3. Likely interest & ranked revenue streams?** | Honest verdict: **v2 is a differentiation and demand-validation sprint first; revenue follows the 30-day gate.** Ranked streams once validated:<br>1. **DPA, ZDR & Fidelity Drift Alerts / Webhooks ($49-$199/mo)** - High viability. Teams pay to avoid manually re-reading 20 DPAs every month.<br>2. **Signed Gateway Guardrail Feeds ($99-$499/mo)** - Medium viability. Machine-readable JSON allowlists for LiteLLM / CascadeFlow / enterprise routers.<br>3. **Procurement & Security Dossier Exports ($299+ one-off or team tier)** - Medium viability. Timestamped PDF/JSON vendor packs for DPO/CISO sign-off.<br>4. **Provider certification badges** - Low/deferred (avoid conflict-of-interest risk). |

---

## 3. What Is Already Built - Do NOT Rebuild

GLM 5.3 MUST inspect and reuse these existing assets instead of rewriting them from scratch:

| Existing Asset | Location in Repo | Reuse Rule |
|---|---|---|
| FastAPI backend + auth + rate limits | `api.py` (Lightsail systemd `inferenceindexer-api`) | Extend `/v1/recommend`, `/v1/explain`, `/v1/providers/*`, `/v1/models/*`. Keep `openapi()` override delegating to `_original_openapi`. Keep `X-SSR-Secret` and `X-Admin-Token` env-only fail-fast. |
| Hourly OpenRouter + direct price pipeline | `pipeline.py` (Lightsail cron) | Keep passive OpenRouter ingestion running (Tier 2). Retire broken non-Tier-1 scrapers (`openrelay_direct`, `sarvam_direct`, fix/retire `moonshot_direct`). Preserve deterministic tier-aware read path (`tests/test_headline_golden.py --live` must stay green). |
| Endpoint base URLs & native aliases | `endpoint_provider_config`, `provider_model_alias` tables | Reuse to power the Direct SDK and LiteLLM **Switch Recipes** inside the workbench and API payload. |
| Quality latency probe runner & table | `probe_quality.py`, `db/provider_latency_snapshots.sql` | Upgrade and expand to Tier 1 providers rather than inventing a new latency table from scratch. |
| Staged 15-provider primary DPA audit | `Privacy-Provider-Research-2026-09-25.md` + `reports/zdr-audit-dec-2026-brief.md` | Seed data for the new `provider_compliance` table (already verified against live docs on 2 Dec 2026). |
| Hosted MCP server + PyPI package | `mcp-server/` | Extend existing tools (`recommend_models`, `explain_model`, `compare_providers`, `get_provider`) with compliance receipt + ECT fields and add `get_compliance`. |
| Homepage engine & SSR proxies | `web/src/app/api/recommend/route.ts`, `recommend-stats/route.ts`, `web/src/lib/format.ts`, `counts-fetch.ts` | Keep B8 server/client split intact (`api.ts` stays `server-only`). Keep `<Suspense>` boundary in `web/src/app/layout.tsx`. |
| Provider submission & admin dashboard | `web/src/app/providers/submit/`, `web/src/app/admin/` | Wire "Dispute / Submit DPA Evidence" links from provider scorecards straight into `/providers/submit`. |

---

## 4. Target Users & Switching-Friction Strategy

### Primary Personas
1. **Compliance-Constrained Engineering Lead / CTO (Primary Human Buyer):** Shipping production AI in EU/UK/regulated US (fintech, healthcare, B2B SaaS) spending $2k-$50k/mo. Needs to prove to Legal/Security that prompts aren't retained for 30 days or forwarded to unverified sub-providers, while cutting spend versus closed frontier defaults.
2. **Production Agent Engineer:** Building tool-calling/coding workflows on OpenRouter, LiteLLM, or direct SDKs. Burned by silent open-weight quantization breaks, slow TTFT, or unexpected token costs from reasoning loops.
3. **Autonomous Research / Routing Agent:** Queries `/v1/recommend`, `inferenceindexer-mcp`, or web-grounds on `/providers/*` and `/compare/*` to pick a compliant, fast, cost-effective endpoint with citations to show its human operator.

### Minimizing Switching Friction (Direct vs. Aggregator)
To beat OpenRouter's zero-signup convenience without becoming a conflicted proxy, **every recommendation row and API response must provide two execution paths plus transparent onboarding friction:**
1. **Direct SDK (2-line OpenAI-compatible drop-in):** Exact `baseURL`, native `model` ID, `env` var name, direct console URL, and **Onboarding Friction tag** (`Free tier · no card`, `Instant card · EUR billing`, `Enterprise ZDR approval`).
2. **Zero-Signup Router Pin (OpenRouter / LiteLLM):** Exact JSON block pinning OpenRouter (`provider: { only: ["<Host>"], allow_fallbacks: false, data_collection: "deny" }`) or `litellm_config.yaml` so developers already using a gateway can enforce II's verified pick in 10 seconds with zero new account creation (with proxy intermediary honestly disclosed).
3. **Paste-to-Slack Proof Artifact:** One-click **"Copy Vendor Proof Summary"** button generating a clean Markdown block (model, host, exact DPA clause quote, source URL, audit date, CLOUD Act posture, 7-day TTFT p50, and canary pass rate) ready for PRs, Slack, or vendor review tickets.

---

## 5. Two-Tier Provider & Model Scope

### Provider Architecture (Hard Cap: 30 Tier 1 Audited Hosts)
Keep passive OpenRouter pricing running in Tier 2 ($0 maintenance), and enforce a **strict 25-30 provider cap on Tier 1 Audited & Probed coverage** (default website view):

| Group | Target Tier 1 Providers | Gate 1 Launch (15) | Gate 2 Expansion (+10-13) |
|---|---|---|---|
| **Frontier Labs (Direct)** | OpenAI, Anthropic, Google AI Studio, Mistral AI, DeepSeek (contrast), xAI, Alibaba Cloud, Z.AI | OpenAI, Anthropic, Google AI Studio, Mistral AI, DeepSeek, Z.AI | xAI, Alibaba Cloud |
| **Hyperscalers (Multi-Region)** | AWS Bedrock (US/EU/APAC), Google Vertex AI (US/EU/APAC), Azure AI Foundry (US/EU) | AWS Bedrock, Google Vertex AI, Azure AI Foundry | Regional sub-endpoints |
| **US Open-Weight Hosts** | Fireworks, Together, DeepInfra, Groq, Baseten, Cerebras, Venice | Fireworks, Together, DeepInfra, Groq, Baseten, Venice | Cerebras, SambaNova |
| **EU Sovereign Open-Weight** | Scaleway (FR), OVHcloud (FR), Nebius (NL), Berget AI (SE), TensorX (EU) | Scaleway, OVHcloud | Nebius, Berget AI, TensorX |
| **APAC / Global & Baseline** | Novita AI (SG/Global), OpenRouter (routing baseline + ZDR strip tracking) | Novita AI, OpenRouter (baseline) | Moonshot/Kimi (if clean pricing source) |

**Tier 1 Admission Rule (30-provider initial cap + fast-track scaling):** Cap Tier 1 at **30 audited providers** for launch so maintenance stays bounded. If user telemetry, Search Console queries, or `/providers/submit` requests validate the hypothesis that users want broader regional/model choice, expand beyond 30 using a strict scalability rule: a provider enters Tier 1 only if it has (a) a clean pricing API or stable markdown/JSON docs source (zero brittle HTML scrapers), (b) a distinct regional/sovereignty or price/speed advantage, and (c) a public DPA/privacy policy (or primary evidence submitted via `/providers/submit`).
**Tier 2 (Passive Price Index):** Remaining ~50 OpenRouter-sourced providers remain queryable via `/models?include_unverified=true` and API, explicitly tagged `Unverified / Price-only`. Zero custom scrapers maintained for Tier 2.
**Moonshot scraper decision (locked 2 Dec 2026):** Retire `moonshot_direct` permanently. Cover Kimi models via audited EU/US open-weight hosts (Fireworks, DeepInfra, Scaleway, etc.) plus passive OpenRouter pricing.

### Core Model Matrix (~20-25 Probed & Eval'd Models)
- **Frontier:** Claude Opus 5.5, Claude Sonnet (current), Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Hydrogen, GPT-6.x (current flagship + mini), Grok 4.7, Mistral Large 4, GLM 5.3.
- **Multi-Host Open-Weight Workhorses (primary cross-host fidelity targets):** DeepSeek V4.1 Flash, GLM 5.3 Flash, Qwen 3.8 27B / Qwen flagship, Llama 3.3 70B Instruct (**mandatory keep - proven GA organic traffic**), Kimi K3, gpt-oss-120b.
- **Slug Preservation Rule:** Pull Google Search Console top queries in Phase 0. Never 404 any previously indexed model or provider URL; retired slugs return HTTP 301 to the closest live model or `/models`.

---

## 6. Core Engine Specifications (Deterministic - No LLM in Answer Path)

### 6.1 Verified Trust & Compliance Engine
Every Tier 1 provider has a human-verified dossier with exact quotes and source URLs. **Binary `is_zdr` is retired as the primary UI/API concept** (kept only as a derived boolean `zdr_mode == 'default'` for backwards compatibility).

**Tiered ZDR Vocabulary (mandatory across DB, API, UI):**
- `default` - Prompts/outputs not written to persistent storage by default (note any feature-level carve-outs like Responses API `store=True` or HTTP 500 debug windows in `zdr_exceptions`).
- `self_serve` - ZDR available immediately via API/region config without sales approval (e.g. AWS Bedrock `data_retention_mode: none`).
- `opt_in` - Requires toggling a dashboard setting (e.g. Together AI Settings > Profile).
- `approval_gated` - Defaults to abuse-monitoring retention (typically 30d); ZDR requires sales/enterprise approval (e.g. OpenAI, Anthropic, Mistral, Vertex, Azure).
- `none` - No ZDR offered or prompts retained/trained on by default.
- `unclear` - Contradictory clauses or missing public API data-handling terms (e.g. Z.AI).

**Automated DPA Diff Watcher (Lightsail daily cron):**
1. Fetches configured `policy_urls` per Tier 1 provider, normalizes boilerplate, computes SHA-256 hash.
2. On hash mismatch, stores raw diff in `policy_change_events` (`status = 'pending_review'`), optionally runs a cheap LLM extraction to summarize candidate clause changes, and sends an alert to Des via Hermes.
3. **Human-in-the-loop rule:** Automated diffs NEVER auto-flip `provider_compliance` fields. Only Des approves changes (`human_verified = true`, `verified_at = NOW()`).

### 6.2 Quality, Fidelity Canary & Latency Engine
- **Live Telemetry Probes (upgraded `probe_quality.py` on Lightsail):**
  - Hourly probes for cheap open-weight hosts; 4-6h cadence for expensive frontier endpoints.
  - Captures: `ttft_ms` (p50/p95 over 7d), `throughput_tps`, `http_status`, `success`, `error_type`, `uptime_7d_pct`.
  - Latency remains a first-class column and filter (`max_ttft_ms`, `min_uptime_7d`) in the recommender.
- **Gate 1 Deterministic Agent-Readiness & Fidelity Suite (15 parameterized tasks, code-graded, zero LLM-as-judge):**
  - **Tool-Use & Strict JSON Schema (8 tasks):** nested function calls, strict Pydantic/jsonschema validation, abstention when required args are missing.
  - **Constraint Following (4 tasks):** IFEval-style deterministic formatting/exclusion checks.
  - **Grounded Extraction & Distractor Trap (3 tasks):** structured extraction with explicit "not present in context" traps.
  - Full 15-task suite runs **once per model release** (plus monthly refresh).
- **Daily Cross-Host Fidelity Canary (5 fixed deterministic JSON/tool prompts):**
  - Runs daily against every Tier 1 host serving the same open-weight model (DeepSeek V4.1 Flash, Qwen 3.8 27B, Llama 3.3 70B, GLM 5.3 Flash).
  - If a host's 48-hour pass rate drops >= 5 percentage points below the reference checkpoint host, automatically sets `fidelity_status = 'drift_warning'` and logs an event to the Trust Changelog.
- **Gate 2 Expansion (only after Gate 1 is live):** Docker-sandboxed coding unit tests (15 tasks), 64k long-context suite, and 20-case empirical instruction-hierarchy / prompt-injection resistance benchmark.

### 6.3 Effective Cost per Solved Task (ECT) Formula
Replaces AA-dependent `Cost/IQ` as the primary ranking metric (removing the AA rebase fragility and `scored=0` single point of failure). Artificial Analysis scores remain stored and displayed only as a clearly labelled secondary third-party reference column.

```text
tokens_per_attempt = avg_input_tokens + avg_output_tokens + avg_reasoning_tokens
expected_attempts  = 1 / max(pass_rate, 0.05)
effective_cost_per_1k_tasks =
    (tokens_per_attempt / 1,000,000)
    * workload_blended_price(input_price, output_price, cache_price, workload_profile)
    * expected_attempts
    * 1000
```

**Workload Profiles:**
- `coding` (10:1 in:out, 60% cache hit assumption where supported)
- `tooluse` (6:1 in:out, strict schema pass rate)
- `rag` (20:1 in:out, extraction pass rate)
- `chat` (3:1 in:out, constraint pass rate)

**Ranking Order in `/v1/recommend`:**
1. Apply **hard endpoint-level constraints** first (`region`, `zdr_mode`, `eu_entity_only`, `direct_only`, `cert` SOC2/ISO/HIPAA, `max_ttft_ms`, `min_uptime_7d`, `min_pass_rate`, `max_blended_price`). **Constraint consistency rule:** every returned `endpoint_config` MUST satisfy all requested constraints at that exact host (never return a non-ZDR host just because another host of the same model has ZDR).
2. Exclude endpoints with `fidelity_status = 'broken'` or `uptime_7d_pct < 95.0` unless explicitly requested.
3. Rank surviving endpoints by **lowest `effective_cost_per_1k_tasks`** (tie-break: higher `pass_rate`, then lower `ttft_p50_ms`). Mark Pareto-optimal rows on `(ECT, pass_rate, ttft_p50_ms)`.

---

## 7. Database Schema Additions (Supabase Postgres)

Add via `db/migration_007_trust_and_ect.sql` (with RLS enabled + public `SELECT` policies matching `migration_005_rls_lockdown.sql`):

```sql
-- 1. Audited compliance dossiers (Tier 1 providers)
CREATE TABLE provider_compliance (
  provider_name TEXT PRIMARY KEY,
  tier INT NOT NULL DEFAULT 1,                     -- 1 = Audited, 2 = Passive
  entity_country TEXT NOT NULL,                    -- ISO2 e.g. 'FR', 'US', 'SE', 'NL', 'SG'
  eu_entity BOOLEAN NOT NULL DEFAULT FALSE,        -- True only for non-US-CLOUD-Act EU entities
  regions TEXT[] NOT NULL DEFAULT '{}',            -- {'eu','us','apac'}
  zdr_mode TEXT NOT NULL CHECK (zdr_mode IN (
    'default','self_serve','opt_in','approval_gated','none','unclear'
  )),
  abuse_log_days INT,                              -- e.g. 30, 14, 0, NULL
  caching_breaks_zdr BOOLEAN,
  forwarding_carveout BOOLEAN NOT NULL DEFAULT FALSE,
  training_default TEXT NOT NULL CHECK (training_default IN ('never','opt_out','opt_in','on','unclear')),
  soc2_type2 BOOLEAN NOT NULL DEFAULT FALSE,
  iso27001 BOOLEAN NOT NULL DEFAULT FALSE,
  hipaa_baa BOOLEAN NOT NULL DEFAULT FALSE,
  hds_certified BOOLEAN NOT NULL DEFAULT FALSE,
  intermediary_chain TEXT NOT NULL DEFAULT 'direct', -- 'direct' | 'hyperscaler' | 'router'
  onboarding_friction TEXT NOT NULL,               -- e.g. 'Instant card · EUR billing'
  console_keys_url TEXT,
  openrouter_provider_slug TEXT,                   -- NULL if direct-only
  exact_clause_quote TEXT NOT NULL,
  zdr_exceptions TEXT,
  source_urls JSONB NOT NULL DEFAULT '[]',
  vercel_audited_zdr_url TEXT,
  human_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Policy & fidelity changelog (drives homepage Trust Log + alerts)
CREATE TABLE trust_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('dpa_diff','zdr_change','fidelity_drop','host_added','model_added')),
  provider_name TEXT NOT NULL,
  model_id TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info','ok','warn','critical')),
  source_url TEXT,
  raw_diff TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','published','dismissed')),
  event_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

-- 3. Deterministic eval & fidelity canary results
CREATE TABLE endpoint_eval_runs (
  id BIGSERIAL PRIMARY KEY,
  model_id TEXT NOT NULL,
  endpoint_provider TEXT NOT NULL,
  suite_type TEXT NOT NULL CHECK (suite_type IN ('full_readiness','fidelity_canary')),
  workload_bucket TEXT NOT NULL CHECK (workload_bucket IN ('coding','tooluse','rag','chat','canary')),
  tasks_run INT NOT NULL,
  tasks_passed INT NOT NULL,
  pass_rate FLOAT NOT NULL,
  avg_input_tokens INT NOT NULL,
  avg_output_tokens INT NOT NULL,
  avg_reasoning_tokens INT NOT NULL DEFAULT 0,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_eval_runs_lookup ON endpoint_eval_runs (model_id, endpoint_provider, workload_bucket, run_at DESC);

-- 4. Early-access alert subscribers (validation gate capture)
CREATE TABLE trust_alert_subscribers (
  id BIGSERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  source_page TEXT DEFAULT '/',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Note: RLS enabled with NO public SELECT policy on trust_alert_subscribers (service role insert/read only).

-- 5. Precomputed fast-read view / materialized view for <50ms API & workbench queries
CREATE MATERIALIZED VIEW mv_verified_endpoints AS
  -- Joins latest Standard-tier model_endpoints + provider_compliance + 7d provider_latency_snapshots + latest endpoint_eval_runs
  -- Refreshed hourly after pipeline.py and after probe_quality.py / canary runs.
```

---

## 8. API & MCP v2 Contract

### 8.1 Fixes (Phase 0)
- **Eliminate `/v1/models/<slug>` 504s & 499s:** Serve `/v1/models` and `/v1/models/<slug>` from precomputed materialized views + 60-second in-memory TTL cache in `api.py` (target p95 < 50ms).
- **Fix `tier=zdr` / `tier=eu` 422s:** Support `zdr=true`, `region=eu|us|apac`, `eu_entity=true`, `direct_only=true`, and clean validation errors on `/v1/models` and `/v1/recommend`.
- **Clean up `/.well-known/*` 404s & `/mcp` 400s:** Serve standard `/.well-known/mcp.json`, `/.well-known/mcp-config.json`, `/.well-known/agent.json`; return clean JSON-RPC error payloads on malformed MCP handshakes.

### 8.2 Extended Endpoints
- **`POST /v1/recommend` & `GET /v1/recommend`:**
  - New query/body params: `region` (`any|eu|us|apac`), `zdr_mode` (`any|default|self_serve|any_zdr`), `eu_entity_only` (bool), `direct_only` (bool), `cert` (`any|soc2|iso27001|hipaa`), `workload` (`coding|tooluse|rag|chat`), `max_ttft_ms`, `min_uptime_7d`, `min_pass_rate`, `volume_m_tokens` (optional, returns `est_monthly_savings_usd`).
  - Each result includes:
    - `effective_cost_per_1k_tasks_usd`, `blended_price_per_m`, `pass_rate`, `ttft_p50_ms`, `uptime_7d_pct`, `canary_7d_pct`, `fidelity_status`
    - `receipt`: `{ zdr_mode, eu_entity, entity_country, abuse_log_days, exact_clause_quote, zdr_exceptions, source_urls, verified_at, intermediary_chain }`
    - `switch_recipe`: `{ direct_base_url, native_model_id, env_var, onboarding_friction, console_keys_url, openrouter_pin, litellm_yaml }`
- **`GET /v1/trust/events?limit=10`:** Published rows from `trust_events` for homepage Trust Log and RSS/JSON feeds.
- **`GET /v1/providers/{name}/compliance`:** Full audited compliance dossier + live 7d latency/uptime + canary fidelity history.
- **`POST /v1/alerts/subscribe`:** Validates email, upserts into `trust_alert_subscribers` (rate-limited, proxied via Next.js `/api/alerts/subscribe`).
- **MCP Server (`mcp-server/`):** Expose `get_compliance(provider)` and include `receipt` + `switch_recipe` + `effective_cost_per_1k_tasks_usd` in `recommend_models` and `explain_model`. Update `/llms.txt` and `/for-agents`.

---

## 9. UI/UX & Design System Specification

### Visual System (Impeccable-Verified - Replaces Black & Gold)
Approved reference artifact: `mockups/homepage-workbench-impeccable.html`.

- **Default Palette ("Slate Signal" + Daylight Toggle - locked 2 Dec 2026):**
  - Default theme is **Slate** (`data-theme="slate"`): Canvas `--bg: #0c0e12`, Secondary `--bg-sub: #12151c`, Elevated `--bg-elev: #171b24`, Hover `--bg-hover: #1d222e`, Code `--bg-code: #090b0f`, Borders `--border: #252b38` / `--border-strong: #343c4d`, Text `--ink: #f3f5f8` / `--ink-2: #b4bdcc` / `--ink-3: #8c96a8`, Accent `--accent: #6cb4ff` (`--accent-soft: #132236`, `--accent-border: #284b73`), CTA `--cta-bg: #f3f5f8` / `--cta-ink: #0c0e12`, Semantic `--ok: #5cd69b` on `#10261d`, `--warn: #f0b85c` on `#292011`.
  - Toggleable **Daylight** theme (`data-theme="daylight"`, persisted in `localStorage` via a compact toggle in `Header.tsx`): Canvas `--bg: #ffffff`, Secondary `--bg-sub: #f6f7f9`, Elevated `--bg-elev: #ffffff`, Hover `--bg-hover: #eff1f5`, Code `--bg-code: #11141a`, Borders `--border: #dfe3ea` / `--border-strong: #c5ccd8`, Text `--ink: #0e131b` / `--ink-2: #3b4454` / `--ink-3: #525d70`, Accent `--accent: #1d4ed8` (`--accent-soft: #eef4ff`, `--accent-border: #bfd4fe`), CTA `--cta-bg: #0e131b` / `--cta-ink: #ffffff`, Semantic `--ok: #146c43` on `#eaf6ef`, `--warn: #92400e` on `#fef5e7`.
  - Every foreground/background pair in both themes passes WCAG AA >= 4.5:1.
- **Typography (`web/src/app/layout.tsx`):**
  - Primary UI & ALL numbers: **`IBM Plex Sans`** (400, 500, 600, 700) with `font-variant-numeric: tabular-nums` (replaces Inter; preserves Des's zero-dotted-zero rule).
  - Code blocks & URLs only: **`IBM Plex Mono`** (400, 500).
- **Mandatory Impeccable Craft Rules (enforced by CI / pre-deploy `impeccable detect`):**
  - **Zero** status/pulsing dots in hero eyebrows.
  - **Zero** tracked uppercase kickers above section headings (headings carry their own weight).
  - **Zero** `01 / 02 / 03 / 04` chapter numbers or generic 4-icon SaaS card grids.
  - **Zero** radial gradient hero glows, glassmorphism bars, or decorative sparklines standing in for data.
  - **Zero** dynamic model-count `<title>` tags (lock homepage `<title>` to: `Verify AI Inference Before You Ship | InferenceIndexer.ai`).

### Homepage Information Architecture (Top to Bottom)
```text
[Header] InferenceIndexer.ai | Recommender · Models · Providers · Trust Log · API & MCP | [Get DPA Alerts]
----------------------------------------------------------------------------------------------------------
[Hero]   H1: Verify AI inference before you ship it.
         Sub: Compare effective cost per solved task, audited ZDR policies, EU/US/APAC residency,
              live latency, and host fidelity across audited providers.
         CTAs: [Inspect Live Recommendations] [Connect via API or MCP]
         Inline facts: 28 audited hosts · Deterministic tool & fidelity checks · 0% router commission

[Interactive Recommender Workbench - PRE-LOADED on first paint]
  Bar 1: Quick presets (EU Sovereign + ZDR | Best Coding Value | Strict Tool-Use <300ms | High-Volume <$1/M)
         + Monthly token volume selector (50M / 250M / 1B tokens/mo)
  Bar 2: 4 controls -> Geography (Any/EU/US/APAC) | Privacy (Any/Verified ZDR) | Workload | Security Cert
  Table: Rank | Model & Host | Privacy, Region & Onboarding Friction | Task Pass | TTFT p50 | Effective Cost / 1k Tasks (+ Monthly Savings)
  Drawer (on selected row):
    Left:  Audited DPA Receipt (exact quote, audit date, source URL, intermediary chain, 7d canary)
           + [Copy Vendor Proof Summary] button (Slack/PR Markdown)
    Right: 3-tab Zero-Friction Switch Recipe (Direct SDK 2-line | Pin via OpenRouter 0-signup | LiteLLM YAML)
           + direct console API keys link

[Coverage Strip] Audited regional + global hosts with ISO country tags

[Specification Ledger] 4 hairline rows (Effective Task Cost | Host Quality, Latency & Fidelity |
                       Audited Privacy & Geography | Security & Zero-Friction Switching)

[Cross-Host Matrix] "Same model weights. Different host reality."
                    Tabs: DeepSeek V4.1 Flash | Qwen 3.8 27B | Llama 3.3 70B
                    Columns: Host | Jurisdiction | ZDR Mode | Blended $/M | Canary Fidelity | TTFT p50 | 7d Uptime

[Weekly Trust Log + Standard Inference Token]
  Left:  Live verified events from trust_events (DPA diffs, fidelity drops, ZDR changes, host additions)
  Right: Standard Inference Token (SIT) card (headline $/M, tier medians, 7d/30d/90d deltas)

[API & MCP Section] REST API / MCP Config / Receipt JSON tabs + free tier limits (1k no-key / 10k free key)

[DPA & Drift Alerts Band] Email capture form -> POST /api/alerts/subscribe
[Footer] Links incl. "Dispute or Submit DPA Evidence" -> /providers/submit
```

### New & Upgraded Secondary Pages
1. **`/providers/[providerName]`:** Full Trust & Telemetry Report Card - DPA clause quotes, ZDR mode & exceptions, sub-processor/CLOUD Act posture, live 7d TTFT/uptime, hosted models table, and prominent **"Dispute / Submit Updated DPA Evidence"** CTA.
2. **`/models/[...modelId]`:** Cross-Host Matrix for that model (every host side-by-side on ECT, blended price, canary fidelity, ZDR mode, EU entity, TTFT p50, 7d uptime).
3. **`/compare/[slug]` (Programmatic SEO + Agent Grounding):** Ship initial 6 high-intent pages:
   - `/compare/eu-sovereign-inference-providers`
   - `/compare/verified-zdr-inference-providers`
   - `/compare/deepseek-v4-hosted-vs-direct`
   - `/compare/fireworks-vs-together-vs-deepinfra`
   - `/compare/scaleway-vs-ovhcloud-vs-mistral`
   - `/compare/bedrock-vs-vertex-vs-azure-zdr`
4. **`/reports/zdr-audit-dec-2026`:** Flagship empirical audit report hosted on-site (using Des's final copy + live verified 15-provider table from `reports/zdr-audit-dec-2026-brief.md`), cross-linked to every provider card and the alerts signup form.
5. **`/methodology`:** Updated to document tiered ZDR definitions, ECT formula, 15-task deterministic suite, cross-host fidelity canary, and AA demotion to secondary reference.

### 9.3 Internal Pages, Navigation & Theme Continuity (Zero Pages Dropped)

All existing internal pages stay live and indexed. Do NOT delete routes or orphan them from navigation.

**Header vs. Footer Navigation Split (`web/src/components/Header.tsx`):**
- **Header (kept clean and scannable, 5 top-level links):** `Models` (`/models`) · `Providers` (`/providers`) · `API & MCP` (`/api-docs`) · `Methodology` (`/methodology`) · `About` (`/about`) + **Slate/Daylight toggle** + `Get DPA Alerts` / auth link (`Login`/`Dashboard`).
- **Footer (complete site directory so crawlers, agents, and repeat users reach every page in 1 click):**
  - Core: `/models`, `/providers`, `/compare/eu-sovereign-inference-providers`, `/reports/zdr-audit-dec-2026`, `/methodology`
  - Developers & Agents: `/api-docs`, `/for-agents`, `/embed-docs`, `/harnesses`, `/llms.txt`
  - Specialised Indexes & Quality: `/embeddings`, `/model-type`, `/data-quality`, `/providers/submit` ("Dispute or Submit DPA Evidence")
  - Company & Legal: `/about`, `/privacy`, `/terms`, `@inferenceindex`

**Three-Tier Handling of All 26 Existing Routes (for GLM 5.3):**

| Treatment | Routes | What GLM 5.3 Does |
|---|---|---|
| **A. Full v2 Redesign / New Build** | `/`, `/providers/[providerName]`, `/models/[...modelId]`, `/methodology`, `/for-agents`, `/api-docs`, `/compare/[slug]` (new), `/reports/zdr-audit-dec-2026` (new) | Build to full v2 spec in §9. Wired to live compliance receipts, ECT, latency, and cross-host matrix. |
| **B. Mechanical Theme-Token Sweep (Preserve Layout & Copy)** | `/about`, `/models`, `/providers`, `/providers/submit`, `/harnesses`, `/embed`, `/embed-docs`, `/embeddings`, `/model-type`, `/data-quality`, `/dashboard`, `/login`, `/signup`, `/privacy`, `/terms` | **Do NOT rewrite structure or delete content.** Replace hardcoded legacy inline colors (`#0a0a0a`, `#16161a`, `#C4A038`, `#e5e5e5`, `#8a8a8a`, `#2a2a2a`, `Inter`, `JetBrains Mono`) with semantic CSS variables (`var(--bg)`, `var(--bg-sub)`, `var(--accent)`, `var(--ink)`, `var(--ink-2)`, `var(--border)`) so Slate + Daylight theme switching works consistently across the entire domain. Keep `/about` 4-layer inference stack primer and `/model-type` intact. |
| **C. Internal Ops (Untouched)** | `/admin`, `/admin/login`, `/admin/api-usage`, `/admin/feeds`, `/admin/pricing`, `/admin/submissions` | Leave untouched. Do not alter `ADMIN_SECRET` or `X-Admin-Token` wiring. |

---

## 10. Phased Build Plan for GLM 5.3 Implementation

### Phase 0: Audit, Speed & Hygiene (Days 1-3)
- Pull Google Search Console top 50 queries/pages to lock the URL keep-list.
- Add `db/migration_007_trust_and_ect.sql` and precomputed `mv_verified_endpoints` materialized view.
- Fix `/v1/models/<slug>` latency (<50ms via view + TTL cache), fix `tier=zdr`/`eu` 422s, clean up `/.well-known/*` and `/mcp` 400s.
- Retire broken non-Tier-1 scrapers (`openrelay_direct`, `sarvam_direct`; drop or fix `moonshot_direct`) and update `data_integrity_check.py` so weekly integrity turns green.
- **Verification:** `tests/test_headline_golden.py --live` passes; `/v1/models/<slug>` responds <50ms; integrity check exits 0.

### Phase 1: Trust Layer & Flagship Audit Page (Week 1)
- Seed `provider_compliance` with the 15 Gate-1 verified providers from `reports/zdr-audit-dec-2026-brief.md` (exact quotes, URLs, friction tags, OpenRouter slugs).
- Build Lightsail daily **DPA Diff Watcher** script (`~/.hermes/scripts/` wrapper + Lightsail runner) writing candidate diffs to `trust_events`.
- Build `POST /api/alerts/subscribe` + `GET /v1/trust/events` + `GET /v1/providers/{name}/compliance`.
- Ship `/reports/zdr-audit-dec-2026` (using Des's approved copy) so Des can launch the validation post immediately while Phase 2 runs.

### Phase 2: Live Latency Probes, 15-Task Eval & Fidelity Canary (Week 2)
- Upgrade `probe_quality.py` on Lightsail for all Gate-1 providers (using keys from `TODO-API-Keys-for-Probes.md` + free tiers; warn Des before any key handling).
- Build `eval_runner.py` (15 parameterized deterministic tasks) and `fidelity_canary.py` (5 daily cross-host prompts) writing to `endpoint_eval_runs` and `trust_events`.
- Wire ECT calculation + `receipt` + `switch_recipe` into `api.py` (`/v1/recommend`, `/v1/explain`) and `mcp-server/`.

### Phase 3: Homepage Redesign & Programmatic Pages (Week 3)
- Port `mockups/homepage-workbench-impeccable.html` into Next.js (`web/src/app/layout.tsx`, `globals.css`, `Header.tsx` with Slate/Daylight toggle + 5 top links + full Footer directory, `page.tsx`, `WorkbenchPanel.tsx`) wired to live API/SSR data.
- Upgrade `/providers/[providerName]`, `/models/[...modelId]`, `/methodology`, `/for-agents`, `/api-docs`, `/llms.txt`, and build the 6 `/compare/[slug]` pages.
- Run the mechanical CSS-variable theme sweep across all 15 Tier-B internal pages (§9.3) so Slate + Daylight toggle works seamlessly site-wide while keeping all existing routes and copy intact. Leave `/admin/*` untouched.
- Run `/home/ubuntu/.hermes/skills/impeccable/scripts/impeccable detect web/src/` and fix every finding to **0 primary findings**.
- Build locally (`npx next build` in background, confirm `.next/BUILD_ID`), deploy via `~/.hermes/node/bin/vercel --prod` from repo root, verify live URLs with `curl`.

### Phase 4: Tier-1 Expansion to 25-30 Hosts & 30-Day Gate (Week 4)
- Expand `provider_compliance` + probes to remaining regional/global hosts (Nebius, Berget AI, TensorX, Cerebras, Alibaba, xAI).
- Extend Monday traffic digest cron to report the 30-day gate scorecard automatically.

---

## 11. Acceptance Criteria (Violations Reject the Build)

1. **Zero forbidden copy:** `grep -riE "coming soon|in development|SIT-Composite|—" web/src/` returns 0 user-facing hits.
2. **Impeccable clean:** `impeccable detect` returns exit code 0 (0 primary anti-patterns) on all redesigned homepage and provider components.
3. **Zero fake numbers:** Every price, TTFT, uptime, pass rate, and DPA quote on `/` and `/providers/*` comes live from Supabase/API (never hardcoded mock arrays).
4. **Constraint consistency verified:** Calling `/v1/recommend?region=eu&zdr_mode=default` returns ONLY endpoints where `eu_entity=true OR 'eu'=ANY(regions)` AND `zdr_mode='default'` at that exact host.
5. **Switching friction verified:** Every recommendation row renders a valid Direct SDK snippet, LiteLLM YAML, onboarding friction tag, Copy Vendor Proof Summary button, and (where applicable) OpenRouter host-pin JSON.
6. **Latency & uptime verified:** `/v1/models/<slug>` p95 < 50ms; `tests/test_headline_golden.py --live` passes; `.next/BUILD_ID` exists before Vercel deploy; HTTP 200 verified on prod URLs.
7. **Static SEO title:** Homepage `<title>` does not interpolate daily model count.

---

## 12. 30-Day Traction Gate (Auto-Tracked in Monday Digest)

| Metric | Nov 23 Baseline | 30-Day Pass Gate |
|---|---|---|
| GA median engagement time | 6s | >= 45s |
| GA human monthly views | 330 | >= 1,500 |
| Non-prober `/v1/recommend` + MCP `tools/call` / day | Thin (quantify in P0) | 10x baseline |
| Google Search Console weekly clicks | TBD in P0 | 3x baseline |
| DPA/Drift alert signups (`trust_alert_subscribers`) | 0 | >= 10 |
| Weekly data-integrity check | Failing 5 wks | Green 4 consecutive weeks |

**Pass:** Build paid webhook alerts, signed gateway feeds, and procurement PDF exports.
**Fail:** Freeze backend build, conduct 5-10 user interviews with EU/regulated engineering leads, and reassess before spending further budget.

---

## 13. Budget Guardrails (Des-Approved)

| Line Item | Cap | Notes |
|---|---|---|
| One-off build (initial eval run + minimal provider key top-ups) | **$200** | Start Gate 1 with free-tier/no-deposit keys to stay under $75 upfront. |
| Monthly probes, canaries & DPA diff watcher | **$100/mo** buffer | Expected actual burn: $25-$60/mo. Hard spend cap in probe config. |
| Monthly updates, new models & UX tweaks | **$50/mo** | PostHog/Clarity free tier for session replays to verify bounce-rate drop. |
| Hosting (Vercel + Supabase + Lightsail) | **$0 extra** | Stay Hobby/Free during 30-day validation; upgrade to Pro ($45/mo) only when commercial tier launches post-gate. |

---

## 14. Signed-Off Decisions (Locked 2 Dec 2026)

1. **Palette & Theme Toggle:** **Slate** default (`#0c0e12` + `#6cb4ff`) with a **Daylight** toggle (`#ffffff` + `#1d4ed8`) in `Header.tsx`, applied site-wide via CSS variables across all public internal pages (§9.3).
2. **Audit Report Launch Strategy:** Two-part launch using the verified 15-provider DPA audit (`reports/zdr-audit-dec-2026-brief.md`):
   - **On-site canonical report:** Hosted at `/reports/zdr-audit-dec-2026` (with full primary-source table + DPA alert signup form) so backlinks, Google Search, and AI web-search agents cite `inferenceindexer.ai`.
   - **Social distribution:** Des posts his own voice summary/thread on X, LinkedIn, HN, and Reddit linking straight to `/reports/zdr-audit-dec-2026`. Timing: ready to ship at end of Phase 1 (or hold until Phase 3 homepage is live if Des prefers a single launch splash - Des to confirm before Phase 1 deploy).
3. **Gate 1 Probe Keys:** Approved. Des will supply free-tier keys from `TODO-API-Keys-for-Probes.md` when GLM 5.3 reaches Phase 2 (GLM must warn before any credential step; never paste keys in Telegram).
4. **Tier 1 Provider Cap:** Locked at **30 audited providers** initially (15 in Gate 1 -> up to 30 in Phase 4), with passive OpenRouter pricing kept in Tier 2. Fast-track admission rule (§5) allows expanding cleanly above 30 if user demand proves broader choice is needed.
5. **Moonshot Scraper:** **Retire `moonshot_direct`.** Cover Kimi models via audited EU/US open-weight hosts and passive OpenRouter pricing.
6. **Internal Pages Retention:** Keep all 26 existing routes live; top nav holds 5 primary links (`Models`, `Providers`, `API & MCP`, `Methodology`, `About`), footer holds the complete directory, and all public internal pages receive the Slate/Daylight CSS-variable sweep (§9.3).
