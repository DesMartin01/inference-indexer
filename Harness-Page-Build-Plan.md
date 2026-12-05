# Harness Page Implementation Plan (/harnesses on InferenceIndexer.ai)

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Ship `/harnesses`: a static page with three ranked harness tables (Personal 13, Enterprise 18, Small Business 12), nav link, llms.txt entry, methodology section, weekly refresh script + cron.

**Architecture:** Weekly Python script fetches the source JSON, applies four rubrics (three shipped, Research held per D2), emits `web/public/harnesses-data.json`. The Next.js page reads the public JSON at build time (Server Component) and renders static tables. Zero new API/DB/env surface.

**Tech Stack:** Python stdlib (refresh script), Next.js 16 App Router Server Components (page), Vercel (hosting).

**Authoritative reference:** `Harness-Page-PRD.md` in this folder. All rubric wording, copy rules, and column specs come from there.

**Decisions baked in (26 Sep 2026):**
- D1: rubric wording approved as written
- D2: Research table WITHHELD, script supports it via `--include-research` flag but page ships 3 tables
- D3: Small Business excludes skill packs (`coding-harness-configs`, `progressive-disclosure`) + `stars >= 100` floor → 12 entries
- D4: nav label "Harnesses"
- D5: refresh cron Monday 06:00 UTC
- D6: H1/sub-line are `[COPY: ...]` placeholders

**Warnings for the implementer:**
1. **Read `node_modules/next/dist/docs/` relevant guides before writing page code.** The web/AGENTS.md warns this Next version has breaking changes vs training data.
2. Numbers use **Inter with `font-variant-numeric: tabular-nums`**, never JetBrains Mono (dotted zero rejected by Des).
3. Design tokens: bg `#0a0a0a`, cards `#16161a`, borders `#2a2a2a`, gold `#C4A038` (category headers + pairing callout only), muted `#8a8a8a`, body `#e5e5e5`/`#c9c9c9`, content maxWidth 1320px + 28px padding.
4. Copy rules (Section 7 of the PRD): no "verified" about harness fit, no "forever", no invented benchmarks. `[COPY: ...]` slots stay verbatim in the page until Des rewrites.
5. Never use `pkill`/`nohup` on the VPS; no DB migration; no API change. This is frontend + one script.

---

## Task 1: Rubric module + refresh script (Python, stdlib only)

**Objective:** A script that fetches the source JSON, applies the rubrics, and writes the public data file.

**Files:**
- Create: `web/scripts/refresh_harnesses.py`
- Create: `web/scripts/test_refresh_harnesses.py`

**Step 1: Write the failing test**

```python
# web/scripts/test_refresh_harnesses.py
"""Tests for refresh_harnesses rubric functions. Run: python3 test_refresh_harnesses.py"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from refresh_harnesses import (
    rubric_personal, rubric_enterprise, rubric_small_business, rubric_research,
    _sandbox_rank, _buy_tier, entry_to_row,
)

def load_fixture():
    p = Path(__file__).parent / "fixture_harnesses.json"
    return json.loads(p.read_text())["projects"]

def test_personal_is_direct_category():
    rows = rubric_personal(load_fixture())
    names = [r["name"] for r in rows]
    assert "OpenClaw" in names and "Hermes" in names
    assert all(r["source_category"] == "personal-agent-runtimes" for r in rows)

def test_enterprise_needs_license_and_sandbox_or_durable():
    rows = rubric_enterprise(load_fixture())
    for r in rows:
        assert r["license"] == "open-source"
        assert r["sandbox"] == "strong" or r["recovery"] == "durable"

def test_small_business_excludes_skill_packs():
    rows = rubric_small_business(load_fixture())
    for r in rows:
        assert r["source_category"] not in ("coding-harness-configs", "progressive-disclosure",
                                            "plugins-mcp-cli", "evaluation", "observability", "memory")
        assert r["stars"] >= 100
        assert r["tier_rank"] <= 2 or r["buy"] == "managed"

def test_research_flag_gated():
    rows = rubric_research(load_fixture())
    names = [r["name"] for r in rows]
    assert "DeerFlow" in names and "gpt-researcher" in names
    # Fixture carries 2 of the 5 live research entries (subset for speed);
    # the live count is asserted by Task 1 Step 6's expected output, not here.

if __name__ == "__main__":
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for fn in fns:
        fn()
        print(f"PASS {fn.__name__}")
    print(f"All {len(fns)} tests passed")
```

**Step 2: Run test to verify failure**

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/web/scripts
python3 test_refresh_harnesses.py
```
Expected: `ModuleNotFoundError: No module named 'refresh_harnesses'`

**Step 3: Create the fixture** (trimmed real entries; full entries keep all fields the rubrics read)

```json
{
  "meta": {"project_count": 167, "stars_captured": "2026-09-20", "license": "CC-BY-SA-4.0"},
  "projects": [
    {"name": "OpenClaw", "github_id": "openclaw/openclaw", "url": "https://github.com/openclaw/openclaw", "slug": "openclaw", "description": "Always-on personal agent runtime.", "category": "personal-agent-runtimes", "category_title": "Personal agent runtimes", "stars": 390149, "tier": "complex", "tier_rank": 4, "autonomy": "headless", "autonomy_rank": 4, "recovery": "resumable", "recovery_rank": 3, "license_signal": "open-source", "tags": ["memory"], "example": null, "deep_dive": {"tooling_sandboxing": {"rank": 1}, "context_memory": {"rank": 3}, "lifecycle_hooks": {"rank": 2}, "prompt_optimization": {"rank": 2}, "build_vs_buy": {"tier": 2, "label": "blueprint"}, "researched": "2026-07-19"}},
    {"name": "Hermes", "github_id": "hermes/hermes", "url": "https://github.com/hermes/hermes", "slug": "hermes", "description": "Personal agent runtime with discipline-first design.", "category": "personal-agent-runtimes", "category_title": "Personal agent runtimes", "stars": 247414, "tier": "slightly complex", "tier_rank": 3, "autonomy": "headless", "autonomy_rank": 4, "recovery": "durable", "recovery_rank": 4, "license_signal": "open-source", "tags": [], "example": null, "deep_dive": {"tooling_sandboxing": {"rank": 2}, "context_memory": {"rank": 3}, "lifecycle_hooks": {"rank": 3}, "prompt_optimization": {"rank": 2}, "build_vs_buy": {"tier": 2, "label": "blueprint"}, "researched": "2026-07-19"}},
    {"name": "Codex", "github_id": "openai/codex", "url": "https://github.com/openai/codex", "slug": "codex", "description": "OpenAI coding agent CLI.", "category": "coding-agent-products", "category_title": "Coding agent products", "stars": 125493, "tier": "slightly complex", "tier_rank": 3, "autonomy": "bounded", "autonomy_rank": 3, "recovery": "resumable", "recovery_rank": 3, "license_signal": "open-source", "tags": ["sandbox"], "example": null, "deep_dive": {"tooling_sandboxing": {"rank": 3}, "context_memory": {"rank": 3}, "lifecycle_hooks": {"rank": 3}, "prompt_optimization": {"rank": 2}, "build_vs_buy": {"tier": 2, "label": "blueprint"}, "researched": "2026-07-19"}},
    {"name": "Open Interpreter", "github_id": "openinterpreter/open-interpreter", "url": "https://github.com/openinterpreter/open-interpreter", "slug": "open-interpreter", "description": "Natural-language code execution on your computer.", "category": "coding-agent-products", "category_title": "Coding agent products", "stars": 68390, "tier": "mostly simple", "tier_rank": 2, "autonomy": "bounded", "autonomy_rank": 3, "recovery": "resumable", "recovery_rank": 3, "license_signal": "open-source", "tags": [], "example": null, "deep_dive": {"tooling_sandboxing": {"rank": 3}, "context_memory": {"rank": 2}, "lifecycle_hooks": {"rank": 1}, "prompt_optimization": {"rank": 1}, "build_vs_buy": {"tier": 2, "label": "blueprint"}, "researched": "2026-07-19"}},
    {"name": "awesome-claude-code", "github_id": "x/awesome-claude-code", "url": "https://github.com/x/awesome-claude-code", "slug": "awesome-claude-code", "description": "Curated list.", "category": "coding-harness-configs", "category_title": "Coding harness configs", "stars": 54348, "tier": "super simple", "tier_rank": 1, "autonomy": "n/a", "autonomy_rank": 0, "recovery": "n/a", "recovery_rank": 0, "license_signal": "open-source", "tags": [], "example": null, "deep_dive": {"tooling_sandboxing": {"rank": 1}, "context_memory": {"rank": 1}, "lifecycle_hooks": {"rank": 1}, "prompt_optimization": {"rank": 2}, "build_vs_buy": {"tier": 1, "label": "build"}, "researched": "2026-07-19"}},
    {"name": "Community-curated agent lists", "github_id": "y/curated", "url": "https://github.com/y/curated", "slug": "curated", "description": "List repo.", "category": "libraries-sdks", "category_title": "Libraries and SDKs", "stars": 15, "tier": "super simple", "tier_rank": 1, "autonomy": "n/a", "autonomy_rank": 0, "recovery": "n/a", "recovery_rank": 0, "license_signal": "open-source", "tags": [], "example": null, "deep_dive": null},
    {"name": "botpress", "github_id": "botpress/botpress", "url": "https://github.com/botpress/botpress", "slug": "botpress", "description": "Managed agent platform.", "category": "frameworks", "category_title": "Frameworks", "stars": 14919, "tier": "complex", "tier_rank": 4, "autonomy": "bounded", "autonomy_rank": 3, "recovery": "resumable", "recovery_rank": 3, "license_signal": "open-source", "tags": [], "example": null, "deep_dive": {"tooling_sandboxing": {"rank": 2}, "context_memory": {"rank": 3}, "lifecycle_hooks": {"rank": 2}, "prompt_optimization": {"rank": 2}, "build_vs_buy": {"tier": 3, "label": "managed"}, "researched": "2026-07-19"}},
    {"name": "DeerFlow", "github_id": "deerflow/deerflow", "url": "https://github.com/deerflow/deerflow", "slug": "deerflow", "description": "Deep research runtime.", "category": "research-task", "category_title": "Research and task-specific harnesses", "stars": 82754, "tier": "complex", "tier_rank": 4, "autonomy": "bounded", "autonomy_rank": 3, "recovery": "resumable", "recovery_rank": 3, "license_signal": "open-source", "tags": [], "example": null, "deep_dive": null},
    {"name": "gpt-researcher", "github_id": "assafelovic/gpt-researcher", "url": "https://github.com/assafelovic/gpt-researcher", "slug": "gpt-researcher", "description": "Autonomous research agent.", "category": "research-task", "category_title": "Research and task-specific harnesses", "stars": 29540, "tier": "complex", "tier_rank": 4, "autonomy": "bounded", "autonomy_rank": 3, "recovery": "resumable", "recovery_rank": 3, "license_signal": "open-source", "tags": [], "example": "https://docs.gptr.dev", "deep_dive": null}
  ]
}
```

**Step 4: Implement the module**

```python
# web/scripts/refresh_harnesses.py
"""Weekly refresh for the /harnesses page data.

Fetches harnesses.json from best-of-Agent-Harnesses (CC-BY-SA-4.0), applies the
II category rubrics, writes web/public/harnesses-data.json.

Usage:
  python3 refresh_harnesses.py                 # live fetch + write
  python3 refresh_harnesses.py --source PATH   # read local file instead (tests)
  python3 refresh_harnesses.py --include-research  # also emit research table (D2: off)
  python3 refresh_harnesses.py --check         # exit 1 if the live file differs from disk

Rubric source of truth: ../10-Projects/inference-futures-exchange/Harness-Page-PRD.md
sections 3.1-3.5. Do not change rubric logic without updating the PRD first.
"""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SOURCE_URL = "https://ryanalberts.github.io/best-of-Agent-Harnesses/harnesses.json"
OUT_PATH = Path(__file__).resolve().parent.parent / "public" / "harnesses-data.json"
ATTRIBUTION = "Data: best-of-Agent-Harnesses (https://ryanalberts.github.io/best-of-Agent-Harnesses/), CC-BY-SA-4.0"
LICENSE_LINE = "LICENSE: CC-BY-SA-4.0 (source data) - see ATTRIBUTION"

SB_RUNTIME_CATS = {"personal-agent-runtimes", "coding-agent-products", "frameworks",
                   "multi-agent", "research-task", "libraries-sdks"}
SB_EXCLUDED = {"coding-harness-configs", "progressive-disclosure",
               "plugins-mcp-cli", "evaluation", "observability", "memory"}


def _sandbox_rank(p):
    d = p.get("deep_dive") or {}
    a = d.get("tooling_sandboxing") or {}
    return a.get("rank")


def _buy_tier(p):
    d = p.get("deep_dive") or {}
    b = d.get("build_vs_buy") or {}
    return b.get("tier")


def rubric_personal(projects):
    return [entry_to_row(p, "Personal agents") for p in projects
            if p.get("category") == "personal-agent-runtimes"]


def rubric_research(projects):
    return [entry_to_row(p, "Research harnesses") for p in projects
            if p.get("category") == "research-task"]


def rubric_enterprise(projects):
    rows = []
    for p in projects:
        if p.get("license_signal") != "open-source":
            continue
        if _sandbox_rank(p) == 3 or p.get("recovery") == "durable":
            rows.append(entry_to_row(p, "Enterprise harnesses"))
    return rows


def rubric_small_business(projects):
    rows = []
    for p in projects:
        cat = p.get("category")
        if cat not in SB_RUNTIME_CATS or cat in SB_EXCLUDED:
            continue
        stars = p.get("stars") or 0
        buy = _buy_tier(p)
        is_managed = (buy == 3)
        is_simple = (p.get("tier_rank") or 9) <= 2
        if stars >= 100 and (is_managed or is_simple):
            rows.append(entry_to_row(p, "Small business harnesses"))
    return rows


def entry_to_row(p, table):
    d = p.get("deep_dive") or {}
    buy = d.get("build_vs_buy") or {}
    sand = d.get("tooling_sandboxing") or {}
    return {
        "name": p.get("name"),
        "url": p.get("url"),
        "page_url": p.get("page_url"),
        "description": (p.get("description") or "")[:140],
        "stars": p.get("stars") or 0,
        "tier": p.get("tier"),
        "tier_rank": p.get("tier_rank"),
        "autonomy": p.get("autonomy"),
        "recovery": p.get("recovery"),
        "license": p.get("license_signal"),
        "source_category": p.get("category"),
        "sandbox": {3: "strong", 2: "basic", 1: "none", 0: "unknown"}.get(sand.get("rank"), "unknown"),
        "buy": {3: "managed", 2: "blueprint", 1: "build"}.get(buy.get("tier"), "unknown"),
    }


def build_payload(projects, include_research=False):
    personal = sorted(rubric_personal(projects), key=lambda r: -r["stars"])
    research = sorted(rubric_research(projects), key=lambda r: -r["stars"])
    enterprise = sorted(rubric_enterprise(projects), key=lambda r: -r["stars"])
    small_business = sorted(rubric_small_business(projects), key=lambda r: -r["stars"])
    meta_in = projects_src.get("meta", {})
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "attribution": ATTRIBUTION,
        "license": "CC-BY-SA-4.0",
        "source_meta": {
            "project_count": meta_in.get("project_count"),
            "stars_captured": meta_in.get("stars_captured"),
            "deep_dive_researched": sum(1 for p in projects if p.get("deep_dive")),
        },
        "tables": {
            "personal": {"title": "Personal agents", "rows": personal},
            "enterprise": {"title": "Enterprise harnesses", "rows": enterprise},
            "small_business": {"title": "Small business harnesses", "rows": small_business},
        },
    }
    if include_research:
        payload["tables"]["research"] = {"title": "Research harnesses", "rows": research}
    return payload


def main():
    include_research = "--include-research" in sys.argv
    src_arg = sys.argv[sys.argv.index("--source") + 1] if "--source" in sys.argv else None
    if src_arg:
        projects_src = json.loads(Path(src_arg).read_text())
    else:
        projects_src = json.loads(urllib.request.urlopen(SOURCE_URL, timeout=60).read().decode())
    projects = projects_src["projects"]
    payload = build_payload(projects, include_research)
    counts = {k: len(v["rows"]) for k, v in payload["tables"].items()}
    if "--check" in sys.argv:
        current = json.loads(OUT_PATH.read_text()) if OUT_PATH.exists() else None
        if current and current.get("tables") == payload["tables"]:
            print(f"No change: {counts}")
            return
        print(f"CHANGE detected: {counts}")
        sys.exit(1)
    OUT_PATH.write_text(json.dumps(payload, indent=1))
    print(f"Wrote {OUT_PATH} with {counts} (generated_at {payload['generated_at']})")


if __name__ == "__main__":
    main()
```

**Step 5: Fix the module-level bug the test will surface**

Note the code above references `projects_src` inside `build_payload` but only defines it in `main`. Fix: pass `meta_in` into `build_payload(projects, meta, include_research)` and use that parameter instead of the module-global reference. Run the tests and make them pass.

```bash
python3 test_refresh_harnesses.py
```
Expected: `All 4 tests passed`

**Step 6: First live run**

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/web/scripts
python3 refresh_harnesses.py
```
Expected: `Wrote .../public/harnesses-data.json with {'personal': 13, 'enterprise': 18, 'small_business': 12} ...`
If counts differ from 13/18/12, STOP: the source data changed. Diff against the PRD rubric and report before adjusting anything.

**Step 7: Commit**

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange
git add web/scripts/refresh_harnesses.py web/scripts/test_refresh_harnesses.py web/scripts/fixture_harnesses.json web/public/harnesses-data.json
git commit -m "feat: harness refresh script with validated rubrics (13/18/12)"
```

## Task 2: /harnesses page

**Objective:** Static Server Component page rendering the three tables from the public JSON.

**Files:**
- Create: `web/src/app/harnesses/page.tsx`

**Step 1: Read the Next.js docs first**

```bash
ls web/node_modules/next/dist/docs/ | head -40
```
Read whichever guides cover Server Components + static data imports for this version. Then write the page.

**Step 2: Implement the page**

Key requirements (full design tokens in the plan header; copy rules in PRD Section 7):

```tsx
// web/src/app/harnesses/page.tsx  (Server Component, no "use client")
import fs from "fs";
import path from "path";
import { Header, Footer } from "@/components/Header";
import HarnessTable from "@/components/HarnessTable";

// Read at build time (static). Falls back to {} if the snapshot is missing so
// the build never hard-fails on a data problem.
function loadHarnessData() {
  try {
    const p = path.join(process.cwd(), "public", "harnesses-data.json");
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}
```

Page body: H1 `[COPY: H1 placeholder - Agent harnesses, ranked by category]`, sub-line `[COPY: sub-line placeholder - Pick the harness and the model as a pair. We price the model side.]` as a link to `/models`. Then `HarnessTable` for `tables.personal`, `tables.enterprise`, `tables.small_business` in that order. Collapsible `<details>` with the rubric text verbatim from PRD 3.3/3.4. Footer line with `generated_at`, attribution link, and `deep_dive_researched` count ("N of 167 harnesses researched in depth"). Cross-link block: For agents, Models, API.

**Step 3: Create the table component**

Create: `web/src/components/HarnessTable.tsx` (Server Component, no client JS; columns per PRD Section 4: Harness link, What it is, Stars, Tier, Autonomy, Recovery, License; per-table extra column: Enterprise adds Sandbox, Small Business adds Build vs buy). Stars formatted `Intl.NumberFormat`, rendered with `fontVariantNumeric: "tabular-nums"` in Inter. Row style: cards `#16161a`, borders `#2a2a2a`, gold only on category titles.

**Step 4: Build check**

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/web
npx next build 2>&1 | tail -20
```
Expected: `/harnesses` in the route list, build success. If TypeScript errors: fix them (the `data` from `loadHarnessData()` must be typed; use a minimal interface, not `any`).

**Step 5: Commit**

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange
git add web/src/app/harnesses/page.tsx web/src/components/HarnessTable.tsx
git commit -m "feat: /harnesses page with three ranked tables"
```

## Task 3: Nav + llms.txt + sitemap

**Objective:** Make the page reachable and agent-discoverable.

**Files:**
- Modify: `web/src/components/Header.tsx` (nav link after For agents, line ~186; `{isMobile ? null : (...)}` wrapper exactly like Methodology/About; `activePage === "harnesses"` styling; footer link after For Agents)
- Modify: `web/public/llms.txt` (add to Key pages: `- [Agent harnesses ranked by category](https://www.inferenceindexer.ai/harnesses) - pick harness + model as a pair; stars/licenses are facts, fit is our rubric (CC-BY-SA-4.0 source)`)
- Modify: `web/src/app/sitemap.ts` (add `/harnesses` entry; read the file first and match its URL pattern)

**Step 1:** Edit Header nav + footer per the exact pattern in the file (read lines 177-210 for the wrapper style). Label: `Harnesses`.

**Step 2:** llms.txt edit per the line above.

**Step 3:** sitemap entry.

**Step 4: Verify build still passes**

```bash
cd web && npx next build 2>&1 | tail -5
```

**Step 5: Commit**

```bash
git add web/src/components/Header.tsx web/public/llms.txt web/src/app/sitemap.ts
git commit -m "feat: nav + llms.txt + sitemap entries for /harnesses"
```

## Task 4: Methodology section

**Objective:** Document both derived rubrics verbatim, same-day, per the aa_min precedent.

**Files:**
- Modify: `web/src/app/methodology/page.tsx`

**Step 1:** Read the page's section pattern (numbered `<section>` blocks with `id` anchors matching `TOC_ITEMS`).

**Step 2:** Add section `12` "Harness Tables" (`id="harness-tables"`): source, refresh cadence, what is fact vs rubric (stars/licenses = facts; fit = our filter), both rubrics verbatim from PRD 3.3/3.4, the withheld Research table note, attribution + license. Update `TOC_ITEMS` with `{ n: "12", title: "Harness Tables", href: "#harness-tables" }`.

**Step 3: Build check + commit**

```bash
cd web && npx next build 2>&1 | tail -5
cd .. && git add web/src/app/methodology/page.tsx
git commit -m "docs: methodology section 12, harness table rubrics"
```

## Task 5: Deploy + cron + live verify

**Objective:** Production page live, refresh automated, everything verified.

**Step 1: Deploy** (from repo ROOT, background process, 8-12 min):

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange
~/.hermes/node/bin/vercel --prod --yes --token=$(grep -oE "vcp_[A-Za-z0-9]+" ~/.hermes/.env | head -1) > /tmp/harness-deploy.log 2>&1 &
```
Watch: `tail -f /tmp/harness-deploy.log` (or `process poll`). Verify completion in the log.

**Step 2: Live verification**

```bash
curl -s https://www.inferenceindexer.ai/harnesses | grep -oE "Personal agents|Enterprise harnesses|Small business harnesses|\[COPY" | sort | uniq -c
curl -s https://www.inferenceindexer.ai/harnesses | grep -c "<tr"   # row count across tables
curl -s https://www.inferenceindexer.ai/harnesses | grep -ioE "verified|forever"  # MUST return nothing
curl -s https://www.inferenceindexer.ai/harnesses | grep -c "best-of-Agent-Harnesses"  # attribution present
curl -s https://www.inferenceindexer.ai/llms.txt | grep -c harnesses
```
Expected: three table titles present, COPY placeholders present (until Des rewrites), zero "verified"/"forever" hits, attribution present, llms.txt updated. Nav check: `curl -s https://www.inferenceindexer.ai/ | grep -c 'href="/harnesses"'` ≥ 1.

**Step 3: Cron on the VPS** (Monday 06:00 UTC):

```bash
crontab -l >> /tmp/crontab_backup_$(date +%Y%m%d).txt
(crontab -l; echo "0 6 * * 1 cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/web/scripts && python3 refresh_harnesses.py --check >> /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/data/harnesses-refresh.log 2>&1") | crontab -
```
Note: `--check` exits 1 on change but the script must be amended for cron use: in `--check` mode when data changed, ALSO write the new snapshot and let cron mail the diff line (use `--cron` flag: write + log, never exit-1-fail silently). Decision for the implementer: implement `--cron` mode as "always write if changed, append log line, exit 0", and use `--cron` in the crontab entry.

**Step 4: Verify cron entry** with `crontab -l | grep harnesses`.

**Step 5: Log the deploy** in `Recommend-Explain-Implementation-Log.md` or a new `Harness-Page-Implementation-Log.md` following the vault's implementation-log convention: what shipped, live-verify outputs verbatim, known limits (Research table withheld, deep_dive coverage 87/167, source-dependency risk).

## Task 6: Copy handoff to Des

**Step 1:** Tell Des the page is live with `[COPY: ...]` placeholders in three spots: H1, sub-line, pairing callout. He writes; Frank polishes; then swap in, rebuild, redeploy (10 min total).

## Verification (whole plan)

- [ ] Rubric counts 13 / 18 / 12 match the validated fixture numbers before page build
- [ ] Build passes with zero TypeScript errors
- [ ] All five curl checks in Task 5 pass
- [ ] Cron entry verified with `crontab -l`
- [ ] Implementation log written with verbatim outputs
- [ ] No changes to api.py, pipeline.py, DB, or env vars (git diff scope check)
- [ ] PRD acceptance criteria 1-6 all green (Section 12)
