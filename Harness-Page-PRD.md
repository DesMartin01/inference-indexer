# Harness Page PRD: /harnesses on InferenceIndexer.ai

**Status:** DRAFT for Des sign-off, 26 Sep 2026
**Owner:** Des Martin (copy, decisions) / Frank (build)
**Positioning rule:** II is an Inference Recommendation Engine. This page extends the catalog to the other half of the agent stack: the harness around the model.

---

## 1. Vision & Scope

**What:** A single static page `/harnesses` with four category tables ranking AI agent harnesses, linked from the main nav.

**Why:** Harness rankings barely transfer across models (the source's own research cites rank correlation ≈ -0.05 across models). Agents must pick harness and model as a pair. II prices the model side with verified data; nobody pairs harness choice with verified model pricing and the ZDR/EU axis. This page covers the other half and captures "best agent harness" search intent the model pages can't.

**The one-liner for the page:** Pick the harness and the model as a pair. We price the model.

**What this is NOT (non-goals):**

- No new API endpoints. No recommend-engine involvement. The engine answers model questions only.
- No per-harness detail pages at launch. The source site has one page per harness; we link out to them (attribution also lives there).
- No benchmark scores we don't hold. No SWE-bench numbers, no "verified intelligence" claims about harnesses.
- No LLM anywhere in the data path. Same rule as the homepage engine.

## 2. Data Source

Single upstream source: **[best-of-Agent-Harnesses](https://ryanalberts.github.io/best-of-Agent-Harnesses/)** (Ryan Alberts), verified 26 Sep 2026:

- 167 harnesses, hand-curated, rescored weekly, stars captured 2026-09-20
- `harnesses.json` (raw, parseable, no auth): 21 fields per entry, including tier, autonomy, recovery, license_signal, tags, stars, deep_dive
- `deep_dive` block on 87/167 entries (researched 2026-07-19): tooling_sandboxing, context_memory, lifecycle_hooks, prompt_optimization, build_vs_buy, each with rating, rank, detail, evidence URL
- License: **CC-BY-SA-4.0** (see Section 8)

We validated the data by fetching and parsing it live: 12 native categories, clean field values, working per-harness page URLs.

**Scope (added 13 Oct 2026, Des decision):** the source list and our page cover open-source repositories only. Managed vendor harnesses with no public repo (Grok Bot, Muse Code, Meta Muse, Claude Managed Agents) are out of scope and tracked separately; the page intro says so. The source list had a hole, not a policy: **Grok Build** (`xai-org/grok-build`, xAI's open-source Apache-2.0 terminal coding agent, 27.3k★ verified 13 Oct 2026) qualifies under every rubric as-is and is added as an II editorial entry via `web/scripts/harness_local_entries.json`. Local entries: open-source only; stars re-fetched from the GitHub API each weekly refresh; rubric fields assigned against repository evidence recorded in the entry's `verified_facts`; skipped automatically if the source adds the repo upstream.

**Honesty framing (hard rule):** the source's ranking is stars + human curation, not benchmarked evaluation. Every table on our page says this in one line. We present attributes as facts (stars, license, tier, autonomy) and fit as editorial, never as "verified". The verified/stated badge system from the homepage applies in spirit: stars and licenses are facts; "best for enterprise" is our rubric output and is labelled as such.

## 3. Category Rubrics

Four site categories. Two map directly to source categories; two are derived filters documented here (mirroring the `aa_min` precedent: methodology documents every rule the site applies, same-day).

### 3.1 Personal Agents

Direct map: source category `personal-agent-runtimes` (13 entries). Definition: always-on, self-hosted agents run as a daemon and talked to from chat apps.

- **No filter.** Show all 13, ranked by stars.
- Columns add autonomy + recovery so a reader can see the presence-vs-discipline tradeoff (OpenClaw vs Hermes pattern).
- Current top of table: OpenClaw (390k★), Hermes (247k★), AnythingLLM (66k★), nanobot (48k★), CowAgent (47k★), Khoj (37k★).

### 3.2 Research Harness

Direct map: source category `research-task` (5 entries). Definition: deep-research / autonomous research runtimes.

- **No filter.** Show all 5, ranked by stars.
- Only 5 entries: the table is honest but thin. Mitigation at launch: a one-line editorial note "if we're missing a research harness, it's because the source hasn't added it yet; the list refreshes weekly." Des may want to widen this category with an editorial pick or two (Phase 2, Section 11).
- Current top: DeerFlow (83k★), gpt-researcher (30k★), AutoResearchClaw (14k★), MiroThinker (8k★), openagents (450★).

### 3.3 Enterprise Harness (derived rubric)

**Rubric (validated 26 Sep 2026: yields 18 of 167):**

Include if ALL of:

1. `license_signal == "open-source"` (self-host must be legally clean for an enterprise buyer)
2. At least one of:
   - `deep_dive.tooling_sandboxing.rank == 3` (strong sandboxing: container/VM/OS-level isolation; deep_dive is present whenever this is true), OR
   - `recovery == "durable"` (top-level source field: execution state survives restarts; does not require deep_dive)

- Ranked by stars within the rubric. The rubric text ships on the page (collapsible "How this table is filtered") and in the methodology page section.
- Current top: Codex (125k★), Open Interpreter (68k★), autogen (61k★), langgraph (42k★), Khoj (37k★), openai-agents-python (30k★), letta (25k★), Google ADK (22k★).

### 3.4 Small Business Harness (derived rubric)

**Rubric (validated 26 Sep 2026: yields 24 of 167, after tightening):**

Include if ALL of:

1. Source category is a runnable harness category: `personal-agent-runtimes`, `coding-agent-products`, `coding-harness-configs`, `frameworks`, `multi-agent`, `research-task`, `libraries-sdks`, `progressive-disclosure` (excludes list repos, benchmark suites, observability: not things a small business adopts)
2. At least one of:
   - `deep_dive.build_vs_buy.tier == 3` (managed: buy, not build), OR
   - `tier_rank <= 2` (super simple / mostly simple adoption surface: installable without a platform team)
3. `stars >= 100` (drops sub-100★ noise such as "Community-curated agent lists")

Excluded by design (Des decision D3, 26 Sep 2026): skill packs and curated rule packs (`coding-harness-configs`, `progressive-disclosure`) are NOT a runtime; a small business pours them into an agent it already has. The table promises "install and run". Excluded categories: `coding-harness-configs`, `progressive-disclosure`, `plugins-mcp-cli`, `evaluation`, `observability`, `memory`.

- Current top: Open Interpreter (68k★), LiteLLM (59k★), nanobot (48k★), openai-agents-python (30k★), smolagents (29k★), letta (25k★). 12 entries under the decided rubric (validated live 26 Sep 2026).

**Known rubric wart, declared:** Anthropic Skills and agent-skills are skill packs, not runtimes; a small business "adopts" them into an existing agent rather than running them. This is defensible under "low-cost way to get value from agents" but Des may prefer to exclude skill packs entirely (rule 1 minus `coding-harness-configs` and `progressive-disclosure`). Decision D3 below.

### 3.5 Rubric stability

`deep_dive` coverage is 87/167 and was last researched 2026-07-19; the source researches incrementally. If coverage changes materially the derived tables will shift. The refresh script (Section 6) logs rubric-in/rubric-out counts each run so drift is visible. A shift is a data event, not a bug: the page shows "Last refreshed <date> · N of 167 harnesses researched in depth".

## 4. Table Columns

Shared across all four tables, one set, per house rules (numbers = Inter tabular; stars and every count are facts, never styled like verified claims):

| Column | Source field | Why |
|---|---|---|
| Harness | `name` + `page_url` link | Outbound link to the source's per-harness page (attribution + deep detail lives there) |
| What it is | `description` (first ~140 chars) | One-line identity |
| Stars | `stars` | Popularity proxy, labelled as such |
| Tier | `tier` | Adoption surface (super simple → complex) |
| Autonomy | `autonomy` | step-gated → headless; the key buyer risk axis |
| Recovery | `recovery` | retry → durable; what happens when a run dies |
| License | `license_signal` | Open / restricted / unknown |
| Category-specific | varies | e.g. sandboxing (Enterprise: strong/basic/unknown), build-vs-buy (Small Business: managed/blueprint/build) |

Row style matches the model tables: dark cards `#16161a`, borders `#2a2a2a`, gold reserved for the category headers and the pairing callout. No gold "verified" styling anywhere on this page.

## 5. Page Structure

```
/harnesses (static, SSR, zero client JS beyond table sort)

H1: Agent harnesses, ranked by category
Sub: Ranked from the best-of-Agent-Harnesses list (167 harnesses, rescored
weekly). Stars and licenses are facts; fit-by-category is our rubric, not a
verified benchmark. Pick the harness and the model as a pair. [link: We price
the model side.]

[Table 1] Personal agents (13)
[Table 2] Enterprise harnesses (rubric filter, 18)
[Table 3] Small business harnesses (rubric filter, 12)
[Withheld: Research harnesses table — Des decision D2, release when source list grows]

[Collapsible] How the derived tables are filtered (rubric text verbatim)
[Footer line] Last refreshed <date> · Data: best-of-Agent-Harnesses, CC-BY-SA-4.0 ·
N of 167 harnesses researched in depth
[Cross-link block] → /for-agents, /models, /api-docs
```

Nav: Header gains one link, `Harnesses`, between For agents and Providers. Footer: same link. `llms.txt` gains a Harnesses section (the source's own llms.txt-first posture makes this page agent-discoverable on arrival).

## 6. Refresh Mechanism

**Static-by-build, weekly cron, zero marginal cost per visit:**

1. Weekly script `refresh_harnesses.py` (on the personal VPS, ~50 lines, stdlib only): fetch `harnesses.json`, apply the four rubrics, emit `web/public/harnesses-data.json` with a `generated_at` timestamp and rubric counts, commit if changed, push. Vercel auto-deploys on push.
2. Cron: weekly, Monday 06:00 UTC. Log line per run: entries, per-table counts, diff vs last week.
3. The page is fully static at request time: no API call, no DB, no per-visit cost, nothing to break under traffic. The source being down one week degrades to "page shows last good data", never an error.
4. If the source moves or dies: the script fails loudly (nonzero exit, cron mail), the page keeps serving the last committed snapshot. Frozen-data risk is bounded by the visible `generated_at` date.

**Cost per result served: €0.** The only recurring cost is the weekly fetch (one HTTP GET) and a Vercel deploy when data changed (at most ~4/month, inside the current deploy budget).

## 7. Copy Rules (violations reject the build)

1. Never "verified" about harness fit. Allowed: "stars and licenses are facts"; "category fit is our rubric"; "ranked by GitHub stars at <date>".
2. Never imply II evaluated the harnesses. We curate and filter the source's data; credit is on the page, not buried.
3. No "forever" commitments (standing rule). No time-limited promises the refresh can't keep: say "refreshed weekly" only while the cron runs.
4. No invented benchmarks, no SWE-bench numbers quoted from third parties without a link and a date.
5. `[COPY: ...]` slots for the H1, sub-line, and pairing callout; Des edits, Frank polishes.
6. No contact details, no pricing, no revenue CTA on this page. Its job is traffic + authority + cross-link into /models and /api-docs.

## 8. IP & Licensing (CC-BY-SA-4.0)

- **Attribution:** visible credit line on the page (footer line, Section 5) + link to the source site and repo. Satisfied.
- **Share-alike:** applies if we republish their data or derivatives. Our page is a presentation of their data with our rubric filters. Two readings exist: (a) the filtered table is a derivative → the page's table data should carry a share-alike note; (b) tabular facts (names, stars, licenses) with attribution are a "reasonable" use. Prudent call: keep the JSON snapshot we commit in-repo under CC-BY-SA-4.0 too (a LICENSE header line in `harnesses-data.json`), and keep our rubric logic as our own code. Flag: if II ever monetizes this page directly (sponsored placements), re-check share-alike and the source's own terms before anything commercial touches their data.
- **Moat:** none in the data (public, copyable). The moat is the pairing thesis (harness + model + verified pricing + ZDR/EU axis), which no harness list offers. Competitors copying the table copy nothing that matters.

## 9. Viability Assessment

- **Site placement:** one nav link + one static page. No changes to homepage, engine, API, DB. Zero risk to the answer path.
- **Cost:** €0 per visit, ~€0/month total (weekly cron + occasional Vercel deploy).
- **Interest:** "best agent harness" is an active, competitive query space (multiple 2026 listicles rank on stars and vibes). Our differentiator is the pairing with verified pricing, which none of them have.
- **Revenue streams, honestly rated:** direct revenue LOW (no paywall plan for a curated table). Indirect: SEO/agent-discovery traffic MEDIUM, authority MEDIUM, funnel into /models + /api-docs MEDIUM. This is a differentiator, not a revenue product. That is the honest answer and it is the right one at this price.
- **Opportunity cost check:** parked items (paid tiers, AA licence reply, /privacy build, coverage audit) are unaffected; this fits in gaps between them. If any park-ed item unblocks this month, it outranks this page.

## 10. Build Items

| # | Item | Est. |
|---|---|---|
| 1 | `refresh_harnesses.py` + cron + first snapshot commit | 2h |
| 2 | `/harnesses` page (4 tables, sort, collapsible rubric, footer credit) | 4h |
| 3 | Header/footer nav link + llms.txt section | 0.5h |
| 4 | Methodology section: derived rubrics verbatim + refresh disclosure | 1h |
| 5 | Copy pass (Des) + deploy + live verify (curl the page, check tables render, links resolve) | 1h |

Total ~8.5h. No DB migration, no API change, no new env vars.

## 11. Decisions Needed (sign-off gate)

- **D1.** ~~Derived rubric wording as written (3.3, 3.4), or edits?~~ **APPROVED by moving to build (Des, 26 Sep 2026).**
- **D2.** ~~Research Harness: ship with the 5-entry table + thin-category note, or hold until the source list grows?~~ **HOLD (Des, 26 Sep 2026).** Do not release the Research table until the source list grows. The rubric stays in this PRD and in the refresh script (off by default, `--include-research` flag); the page ships three tables.
- **D3.** ~~Small Business: keep skill packs in, or exclude?~~ **EXCLUDE (Des accepted Frank's recommendation, 26 Sep 2026).** Rubric v3 as amended: runtime categories only + `stars >= 100` floor. 12 entries validated.
- **D4.** Nav label: **"Harnesses"** (default; shorter, matches nav width constraints).
- **D5.** Weekly refresh: **Monday 06:00 UTC** (default).
- **D6.** H1 and sub-line: **placeholder copy in `[COPY: ...]` slots**, Des rewrites later. Build proceeds with placeholders.

## 12. Acceptance Criteria

1. `/harnesses` live on production, reachable from nav, all three tables render with the validated counts (13 / 18 / 12 at first build). Research table withheld per D2.
2. Page contains: attribution line, rubric disclosure, "stars are facts / fit is our rubric" framing, generated_at date.
3. `harnesses-data.json` committed with LICENSE header and `generated_at`; weekly cron listed and first run logged.
4. Methodology section documents both derived rubrics verbatim.
5. `llms.txt` includes the harness page.
6. Grep check: no "verified" claim about harness fit anywhere on the page; no "forever" anywhere.
7. Zero new API/DB/env changes (verified by diff scope).
