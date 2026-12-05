# Harness Page Implementation Log

**Shipped:** 26 Sep 2026
**PRD:** Harness-Page-PRD.md (decisions D1-D6 recorded there)
**Plan:** Harness-Page-Build-Plan.md

## What shipped

- `/harnesses` live on production: three ranked tables (Personal agents 13, Enterprise 18, Small business 12), rubric disclosure, attribution footer, `[COPY: ...]` placeholders for Des.
- `web/scripts/refresh_harnesses.py`: fetches source JSON, applies rubrics, writes `web/public/harnesses-data.json`. 5 unit tests (all pass). `--cron` mode writes when changed and logs.
- Cron: Mondays 06:00 UTC (personal VPS crontab). First run logged: `cron: no change {'personal': 13, 'enterprise': 18, 'small_business': 12}`.
- Methodology section 12 "Harness Tables": both derived rubrics verbatim, fact-vs-rubric framing, refresh disclosure, withheld Research table note.
- Nav link (desktop only, after For agents), footer link, llms.txt entry, sitemap entry.

## Live verification (17/17 passed, 2026-09-26)

Run against production HTML after deploy: three table titles present; COPY placeholders present; attribution + CC-BY-SA-4.0 present; `2026-09-26` generated date present; row count 46 (43 data + 3 header, matching 13/18/12); homepage nav link present; `llms.txt` and `sitemap.xml` entries present; methodology section present. Honesty greps: "verified" appears exactly twice, both as "not a verified benchmark" (negation); "forever" zero hits. Table tops: Personal = OpenClaw, Enterprise = Codex, Small business = Open Interpreter.

## Deploy path (note for next time)

Push to GitHub auto-triggers Vercel production builds (build took ~9 min). Manual `vercel --prod` from this VPS failed twice: (1) bare `npx vercel` in the worktree had no token; (2) with `VERCEL_TOKEN` env var, path mismatch ("provided path .../web/web does not exist", Root Directory = `web`). The successful deploy was the auto-build after `git push` (credentials via `gh auth git-credential`, not stored git helper). Local uncommitted changes (pipeline.py, EnginePanel.tsx, engine_harness.py, unrelated to this work) were excluded by deploying from a pushed clean worktree; worktree removed after.

## Rebase note

Remote was one commit ahead at push time (`9ca656b` Vercel AI Gateway direct connector, Des's work). Rebased the four harness commits onto it (no file overlap, clean rebase). Final: `ab97e63`.

## Known limits

- Research table withheld (D2): rubric implemented (`rubric_research` + `--include-research` flag), 5 entries exist upstream, not rendered.
- `deep_dive` coverage 87/167 at refresh; derived tables shift if coverage changes (disclosed on-page via researched-in-depth count).
- Single-source dependency: if the upstream repo dies, the last committed snapshot keeps serving (static), and the cron logs the failure. Frozen data visible via generated_at.
- CC-BY-SA-4.0: attribution on-page; if this page is ever monetized (sponsored placements), re-check share-alike obligations first (PRD section 8).

## Copy slots awaiting Des

Three `[COPY: ...]` placeholders in `web/src/app/harnesses/page.tsx`: H1, sub-line, pairing callout. Swap in, rebuild/redeploy (~10 min).

## Update: Des feedback applied (26 Sep 2026, commit 2397925)

- Removed `[COPY: ...]` placeholders from H1 and sub-line (Des: "remove the []").
- Added three anchor jump buttons under the description: Personal agents, Enterprise harnesses, Small business harnesses.
- Row links now point at each harness's own GitHub repo instead of the source's per-harness pages.
- Attribution question (Des: "why the link? stars are public"): kept a muted footer credit because the tier/autonomy/recovery/deep-dive attributes are the curator's work under CC-BY-SA-4.0, not public GitHub data. Prominent link removed; plain-text-style credit remains for license compliance.
- Live verify 17→10 checks all PASS on production (brackets gone, buttons + anchors present, GitHub links, 46 rows, attribution retained, no 'forever', 'verified' only as negation).
