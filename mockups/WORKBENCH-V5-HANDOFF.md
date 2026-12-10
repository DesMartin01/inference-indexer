# InferenceIndexer Workbench v5 - Final Design & Implementation Handoff

**Visual & HTML Reference:** `/home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/mockups/homepage-workbench-v5-final.html`  
**Status:** Design locked by Des (9 Dec 2026). No production code modified yet. Ready for GLM 5.3 implementation after Des sign-off.

---

## 1. Product & UX Decisions Locked

1. **Wide default posture (no ZDR lock on load):** Opens on `Coding Agent`, `Privacy: Any`, `Geography: Any`, `Direct (0 hops): ON`, `Min Capability: AA 30+`. Users see frontier 1st-party models AND standout open-weight value models immediately, then filter down.
2. **Capability column:** Display **AA Intelligence Score** (number + tier + mini bar) instead of host-level Task Pass %. (Eliminates duplicate host-level pass rates across different models until model-on-host evals are populated.)
3. **Separate sortable columns for speed & reliability:** `TTFT p50 (EU)` and `7d Uptime` are two distinct, directly sortable columns alongside `AA Score` and `Blended Price`.
4. **Two jobs unified in one single toolbar:**
   - **Discovery mode (default):** Ranked endpoints for the selected use case (`Coding Agent`, `Tool-Use & JSON`, `RAG & Extraction`, `Research & Synthesis`, `High-Volume Support`).
   - **Compare hosts for one model:** Search input in the toolbar (or clicking inline `Compare N hosts` on any row / quick-compare links) flips the exact same table into a side-by-side host comparison for that model (`Host Provider & Path`, `TTFT p50`, `7d Uptime`, `Privacy/Residency/Hops`, `Blended Price`, inline DPA receipt + SDK snippet).
5. **Four lightweight intent presets (top pill strip):**
   - **Best Value** *(default)*: Wide posture, `AA 30+`, `Direct (0 hops)`, `250M/mo`, ranked `Capability -> Speed/Uptime -> Price`.
   - **Speed & High Volume**: `AA 25+`, `Direct (0 hops)`, `1B/mo`, sorted by `TTFT p50 ASC`.
   - **Privacy & EU Residency**: `Default ZDR only` + `EU processing` + `Direct (0 hops)`, `AA 25+`, `250M/mo`, ranked by production score.
   - **Security & 0-Hop Direct**: `Direct (0 hops)` + `SOC 2 / ISO / HIPAA`, `AA 25+`, sorted by `AA DESC`.
6. **Composable AND gates:** Quick toggles (`ZDR`, `EU`, `Direct (0 hops)`) sit in the main toolbar; advanced controls (`ZDR strictness: Any / All ZDR / Default ZDR only`, `Geography: Any / EU Region / EU Entity / US`, `SOC 2 / ISO`, `90%+ Uptime`, `Min AA`, `Monthly volume`) live in a collapsible `Filters` tray (closed by default, badge count when active).
7. **Inline accordion drawer (Row 1 expanded by default):** Clicking any row or its `Inspect / Hide` button opens the 2-column DPA receipt + switch snippet (`Direct SDK`, `Pin via OpenRouter`, `LiteLLM Config`) directly beneath that row. Replaces the old bottom-of-table drawer.
8. **Clickable Model & Host links:**
   - Model name links to `/models/[model_id]` (`e.stopPropagation()`).
   - Host name links to `/providers/[provider]` (`e.stopPropagation()`).
9. **Gate transparency callout:** When strict privacy/region/SLA gates hide higher-AA models, render an amber callout bar above the table stating how many stronger models were hidden and offering 1-click escape hatches (`Include approval-gated ZDR`, `Show all privacy tiers`, `All regions`).
10. **Honesty rule (critical):** The HTML mockup uses `sample` TTFT/uptime values on unprobed hosts for visual review ONLY. In production (`WorkbenchPanel.tsx`), **never render placeholder/sample numbers**: render `pending` whenever `ttft_p50_ms` or `uptime_7d_pct` is `null`. Keep prompt-injection evals labeled `roadmap (not yet measured)`.

---

## 2. Backend Changes Required (`api.py` + DB/Pipeline)

### A. Ranking & `POST /v1/recommend` (`api.py`)
1. **Default coding floor:** Set `USE_CASE_PROFILES["coding"]["aa_floor"] = 30` (keeps DeepSeek V4.1 Flash 1017 at AA 32 eligible).
2. **Production ranking formula (replaces pure `blended / AA` for default sort):**
   Add an optional `sort` parameter to `RecommendRequest`: `"production"` (default for workbench), `"cost_iq"` (preserve backwards compatibility for existing API/MCP callers unless explicitly requested, or document the change in `/methodology`), `"capability"`, `"ttft"`, `"uptime"`, `"price"`.
   ```python
   # Production score (higher = better): capability leads, use-case fit + live telemetry nudge,
   # log-price rewards high-value coders (e.g. DeepSeek V4.1) without letting $0.20 low-AA flash dominate.
   score = aa * 100.0
   if prefer_reasoning and is_reasoning: score += 320.0
   if not prefer_reasoning and not is_reasoning: score += 260.0
   if ttft_p50_ms is not None: score += max(0.0, (1000.0 - ttft_p50_ms) * 0.25)
   if uptime_7d_pct is not None: score += (uptime_7d_pct - 75.0) * 6.0
   price_w = 280.0 if use_case in ("support", "rag", "extraction", "volume") else 215.0
   score -= math.log10(max(blended_price, 0.15) + 0.35) * price_w * 6.0
   ```
3. **Emit `uptime_7d_pct` and `host_count` on each `/v1/recommend` item:**
   - `uptime_7d_pct`: 7-day probe success rate from `provider_latency_snapshots` (already computed for provider compliance `telemetry_7d.success_rate`; attach per host alongside `ttft_p50_ms`).
   - `host_count`: count of active audited hosts serving that `model_id` (powers the inline `Compare N hosts` link).
   - `intermediary_chain` / hop flag: ensure `receipt.intermediary_chain` is present for every row so the `0 hops` vs `+1 hop` tag and `Direct (0 hops)` filter work accurately.
4. **Normalize `source_urls` to plain strings** at every emission point (pitfall #3 in `ii-workbench-frontend`).

### B. DeepSeek V4.1 Flash Data & Alias Fix (`pipeline.py` / DB)
Currently two active rows exist:
- `deepseek/deepseek-v4.1-flash-1017` -> AA `32.0`, `$0.84/M` (47 endpoints)
- `deepseek/deepseek-v4.1-flash` -> AA `None`, `$0.63/M` (`$0.44/M` on DeepInfra, 28 endpoints) -> invisible to `/v1/recommend` because `sit_adjusted_price IS NULL`.
- Also `/v1/explain?model_id=deepseek/deepseek-v4.1` currently trigram-resolves to `deepseek/deepseek-v3.1`.

Fix:
1. Map AA score `32.0` onto `deepseek/deepseek-v4.1-flash` (or consolidate/inherit AA score from `deepseek-v4.1-flash-1017` in `pipeline.py` AA matcher) so its `$0.44/M` DeepInfra endpoint is eligible in `/v1/recommend`.
2. Add explicit `model_aliases` entries mapping `deepseek/deepseek-v4.1` and `deepseek-v4.1` to `deepseek/deepseek-v4.1-flash-1017` so fuzzy resolution never falls back to `v3.1`.

---

## 3. Frontend Changes Required (`web/`)

1. **`web/src/lib/api.ts` (`getRecommendBatch`):**
   - Update SSR prefetch body to match the new wide default preset: `{ limit: 10, use_case: "coding", aa_min: 30, sort: "production" }` (no `zdr: true` lock).
   - Pass a lightweight model catalog list (or expose an SSR proxy route `/api/models/[...modelId]/endpoints`) so the toolbar search box can autocomplete models and fetch live cross-host endpoints on selection.
2. **`web/src/components/WorkbenchPanel.tsx`:**
   - Port the exact structure and CSS class names from `mockups/homepage-workbench-v5-final.html`.
   - Maintain SSR-safe initial render (`selectedId = filtered[0]?.id ?? null`, Row 1 open on first paint).
   - Use `next/link` for model (`/models/${encodeURIComponent(r.model_id)}`) and host (`/providers/${encodeURIComponent(provider)}`) with `onClick={(e) => e.stopPropagation()}`.
   - Keep `Math.round(ttft)` and `uptime.toFixed(1)%` in IBM Plex Sans `tabular-nums` (`.num`).
   - Show honest `pending` when `ttft_p50_ms` or `uptime_7d_pct` is null.
3. **`web/src/app/globals.css`:**
   - Replace/update the `.wb-*` rules (around lines 496-820) with the v5 CSS classes from `mockups/homepage-workbench-v5-final.html`. All colors must stay on `data-theme` CSS variables (`--bg`, `--bg-sub`, `--bg-elev`, `--ink`, `--accent`, `--ok`, `--warn`, etc.).
4. **`web/src/app/page.tsx`:**
   - Pass model list (id, name, aa, tier, context_length, host_count) or wire search endpoint to `WorkbenchPanel`.
   - Review whether the lower static 3-model `CrossHostMatrix` block stays or becomes redundant once the workbench search handles every model. (Confirm with Des before removing any existing section.)

---

## 4. Verification Checklist (before marking done)

1. `git pull` + `git log -n 5` first (shared repo with 2nd agent).
2. Syntax check `api.py` on both vault and Lightsail (`ast.parse`); deploy via `scp` + `sudo systemctl restart inferenceindexer-api`; confirm `diff vault Lightsail` empty.
3. Verify live `POST /v1/recommend` with `{use_case: "coding", aa_min: 30, sort: "production", limit: 10}` returns frontier models + `DeepSeek V4.1 Flash`, with `aa_index_score`, `ttft_p50_ms`, `uptime_7d_pct`, `host_count`, and string `source_urls`.
4. `tsc --noEmit -p tsconfig.json` clean in `web/`.
5. Check no stray `next-build` / `tsc` processes before running `next build` in background; verify `.next/BUILD_ID` exists and `BUILD EXIT: 0`.
6. Deploy via `~/.hermes/node/bin/vercel --prod --yes --token=...` from repo root as background process.
7. Verify live `https://inferenceindexer.ai`: HTTP 200 on `/`, `/models`, `/methodology`, `/for-agents`, no `$$` double-dollar bugs, no `NaN`/sample strings in rendered HTML.
