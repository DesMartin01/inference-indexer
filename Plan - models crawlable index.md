# /models Crawlable Index — Implementation Plan

> **For Hermes:** Use subagent-driven-development to implement this plan task-by-task, or execute directly. Estimated 3–4 hours including verification.

**Goal:** Make all ~583 model pages reachable by crawlers that don't execute JavaScript, via server-rendered links on `/models` (and a by-creator directory), so the 116 "Discovered - currently not indexed" pages convert to indexed.

**Architecture:** Keep the existing client-side `ModelTable` exactly as-is for human users (sort, filter, tier groups). Add a server-rendered "model directory" section to the same page: a plain HTML list of `<a href="/models/{model_id}">` links, grouped by creator namespace, always present in the served HTML. It sits below the interactive table, visually quiet, semantically a sitemap-in-the-page. No new routes, no pagination needed (583 links is fine on one page), no dependency changes.

**Tech Stack:** Next.js 16.3 App Router (existing), existing `getModels` API helper, plain React server components. No new packages.

**Non-goals (YAGNI):**
- No pagination of model links (583 links on one page is acceptable and simplest).
- No changes to `ModelTable` behavior.
- No homepage query-UI changes in this plan (the homepage prompt box is a JS app feature; the query pages it targets 404 today, which is handled by the soft-404 fixes already deployed. If Des wants crawlable landing pages for the example queries, that is a separate plan).
- No new API endpoints; reuse `getModels`.

**Key constraints:**
- The page uses `export const revalidate = 60` — the directory rebuilds hourly with the catalogue, which is correct.
- `getModels(undefined, undefined, 500)` is already called in `ModelsPage` but the API caps a page at 500 and the catalogue is ~673 total (~583 after exclusions... actually ~640 live right now). **The current page fetch is incomplete** — it silently drops models beyond the first 500. This plan fixes that as Task 2.
- The `SITEMAP_EXCLUDED_MODEL_IDS` set (49 dead/legacy IDs) must be applied to the directory too, so no dead links are server-rendered.

**Verification commands** assume a working directory of `/home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/web`.

---

## Task 1: Add a paginated "fetch all models" helper

**Objective:** Replace the single capped `getModels` call with a complete catalogue fetch the page can rely on.

**Files:**
- Modify: `src/lib/api.ts` (after the existing `getModels` function, around line 159)

**Step 1: Write the helper**

```typescript
/**
 * Fetch the COMPLETE model catalogue by paginating /v1/models (API caps a
 * page at 500). Used by server-rendered link indexes where a silently
 * truncated list would drop real models from the crawl graph.
 */
export async function getAllModels(): Promise<ModelSummary[]> {
  const PAGE = 500;
  const out: ModelSummary[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await fetchWithCache<ModelList>(`/v1/models?limit=${PAGE}&offset=${offset}`);
    const models = page?.models ?? [];
    out.push(...models);
    if (models.length < PAGE) break;
    if (offset > 5_000) break; // hard stop: catalogue can't be this big
  }
  return out;
}
```

**Step 2: Verify types compile**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

**Step 3: Commit**

```bash
git add src/lib/api.ts
git commit -m "feat(api): getAllModels paginates the full catalogue"
```

## Task 2: Server-render the model directory on /models

**Objective:** All live model links present as real `<a>` elements in the HTML Vercel serves, below the interactive table.

**Files:**
- Modify: `src/app/models/page.tsx`
- Create: `src/components/ModelDirectory.tsx`

**Step 1: Create the directory component**

```tsx
// src/components/ModelDirectory.tsx
// Server component: plain crawlable <a> index of every live model, grouped
// by creator namespace. Renders inside the served HTML (no "use client"),
// so crawlers that never execute JS still discover every model page.
import Link from "next/link";
import type { ModelSummary } from "@/lib/api";
import { SITEMAP_EXCLUDED_MODEL_IDS } from "@/lib/sitemap-exclusions";

export default function ModelDirectory({ models }: { models: ModelSummary[] }) {
  const live = models.filter((m) => !SITEMAP_EXCLUDED_MODEL_IDS.has(m.model_id));
  const byCreator = new Map<string, ModelSummary[]>();
  for (const m of live) {
    const ns = m.model_id.split("/")[0] ?? "other";
    const bucket = byCreator.get(ns);
    if (bucket) bucket.push(m);
    else byCreator.set(ns, [m]);
  }
  const creators = [...byCreator.keys()].sort();

  return (
    <section
      id="model-directory"
      style={{
        maxWidth: "1320px",
        margin: "0 auto",
        padding: "36px 28px 44px",
        borderTop: "1px solid #1c1c1c",
        marginTop: 24,
      }}
    >
      <h2 style={{ fontSize: "18px", fontWeight: 600, color: "#f2f2f2", margin: 0 }}>
        All models by creator
      </h2>
      <p style={{ margin: "6px 0 20px", fontSize: "13px", color: "#8a8a8a" }}>
        {live.length} models across {creators.length} creators. Every model&apos;s
        pricing page, grouped alphabetically.
      </p>
      {creators.map((ns) => (
        <div key={ns} style={{ marginBottom: 22 }}>
          <h3 style={{ fontSize: "14px", color: "#C4A038", margin: "0 0 8px" }}>{ns}</h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, columns: "3 220px", columnGap: 28 }}>
            {byCreator.get(ns)!.map((m) => (
              <li key={m.model_id} style={{ breakInside: "avoid", padding: "2px 0" }}>
                <Link
                  href={`/models/${m.model_id}`}
                  style={{ fontSize: "13px", color: "#9a9a9a", textDecoration: "none" }}
                >
                  {m.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
```

**Step 2: Wire it into the page**

In `src/app/models/page.tsx`:

```tsx
import ModelDirectory from "@/components/ModelDirectory";
import { SITEMAP_EXCLUDED_MODEL_IDS } from "@/lib/sitemap-exclusions";
// replace the getModels import usage:
//   const models = modelsData?.models ?? [];
// becomes (getAllModels from Task 1):
//   const all = await getAllModels().catch(() => []);
//   const models = all.filter((m) => !SITEMAP_EXCLUDED_MODEL_IDS.has(m.model_id));
```

Full diff intent for `page.tsx`:
- `import { getModels, getModelCount } from "@/lib/api"` → add `getAllModels`.
- In `ModelsPage`, replace `getModels(undefined, undefined, 500)` with `getAllModels()`, filter by the exclusion set, keep `totalCount` from `getModelCount()` (the true count) for the h1.
- Render `<ModelDirectory models={models} />` between the closing `</section>` of the table area and the "Quality scores" footer paragraph. Keep `<ModelTable>` unchanged above it.

**Step 3: Verify the build**

Run: `npm run build`
Expected: compiles, `/models` listed as static/dynamic route with no errors.

**Step 4: Verify SSR output locally**

```bash
npm run start &   # or the project's usual serve command
curl -s http://localhost:3000/models | grep -c 'href="/models/'
```
Expected: **hundreds** of matches (one per live model), not single digits.

```bash
curl -s http://localhost:3000/models | grep -c 'z-ai/glm-5.3'
```
Expected: 1 (a live model appears).

```bash
curl -s http://localhost:3000/models | grep -c 'sambanova/gpt-oss-120b'
```
Expected: 0 (excluded dead IDs do not render links).

**Step 5: Kill the dev server and commit**

```bash
git add src/components/ModelDirectory.tsx src/app/models/page.tsx
git commit -m "feat(models): server-rendered crawlable model directory (583 links)"
```

## Task 3: Same treatment for the homepage — SSR the top-30 table rows' links

**Objective:** The homepage already server-renders ~10 model links (the medal table). Keep that, and add nothing. This task is only a verification gate.

**Files:** none modified.

**Step 1: Verify homepage links are server-rendered**

```bash
curl -s https://www.inferenceindexer.ai/ | grep -oE 'href="/models/[^"]*"' | sort -u | wc -l
```
Expected: ≥10 (the medal table links). If fewer after the /models deploy, investigate before proceeding.

**Step 2: Record the number in the PR description** (no code change).

## Task 4: Deploy and verify live

**Objective:** Ship and confirm crawlers see the directory in production.

**Step 1: Deploy**

```bash
cd /home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange
git -c credential.helper='!gh auth git-credential' push origin main
```
(Vercel Git integration deploys ~9 min.)

**Step 2: Verify production**

```bash
curl -s https://www.inferenceindexer.ai/models | grep -oE 'href="/models/[^"]*"' | sort -u | wc -l
```
Expected: ≥500 unique model hrefs in raw served HTML.

```bash
curl -s https://www.inferenceindexer.ai/models | grep -c 'sambanova/gpt-oss-120b'
```
Expected: 0.

```bash
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' https://www.inferenceindexer.ai/models
```
Expected: 200, and TTFB not meaningfully worse than today (~0.3–0.6s; the page is cached, revalidate 60).

**Step 3: Human check**

Open `https://www.inferenceindexer.ai/models`, scroll below the ranked table: "All models by creator" section should look clean and not clash with the table. Des approves the look — he drafts/owns visual identity.

**Step 4: GSC follow-up (Des, manual)**

1. URL Inspection → `https://www.inferenceindexer.ai/models` → Request indexing.
2. Leave the "Discovered - currently not indexed" (116) bucket alone; it converts as Google recrawls. Re-check in 7 days.

**Acceptance criteria (whole plan):**
- Raw HTML of `/models` contains one `<a>` per live model (≈583+, matching the sitemap count ±catalogue drift).
- No link to any ID in `SITEMAP_EXCLUDED_MODEL_IDS`.
- Interactive table behavior unchanged for humans.
- Sitemap count and directory count agree within ±10 (catalogue drift tolerance).

**Rollback:** revert the single commit(s) touching `page.tsx`/`ModelDirectory.tsx`/`api.ts`; the interactive table is untouched, so rollback is zero-risk for users.
