# II Site-Wide Repositioning Plan: Price Index → Recommendation Engine

**Date:** 2026-09-23 (evening)
**Author:** Frank
**Status:** PLAN — awaiting Des approval. No changes made.
**Context:** Homepage v6 is live (engine-first, deployed Sep 23). Every other page still speaks the old "Inference Price Index" language. This plan brings the whole site in line with: **Inference Recommendation for price, quality, security and privacy.**

---

## 1. The positioning shift, stated once

| | Old (current site) | New (homepage v6 already there) |
|---|---|---|
| Category | Independent price index / "price reporting agency" | Independent inference recommendation engine |
| Lead verb | Compare prices | Recommend, on verified data |
| Promise | "Independent price index for AI inference" | "II verifies what providers only claim: price, quality, security, privacy" |
| Hero data | SIT price index | Recommendation engine (SIT as proof, not as identity) |
| For agents | Pricing API | Pricing API **+ /v1/recommend + /v1/explain** (the core answer endpoints) |

**Naming rule (per Des):** never "SIT-Composite" in user-facing copy. "Standard Inference Token price", "SIT" as shorthand after first use. Nothing is renamed in the API fields.

**Truth rules carried over:** no claim of privacy/security verification anywhere (in development, badged as provider-stated); every number live or honestly labelled; no AI-slop copy; Des drafts final copy, Frank drafts placeholders marked [COPY].

---

## 2. Page-by-page changes

### 2.1 Site-wide chrome (Header/Footer) — small, do first

| Element | Current | Change |
|---|---|---|
| Footer tagline | "Independent price index for AI inference" | "Independent inference recommendation engine" |
| Footer "Model Type" link | legacy nav | Keep (page useful) but note for a later cull |
| Nav order | API · For agents · Providers · Methodology · About | Keep as-is (approved Sep 22) |
| Metadata (layout.tsx) | "Independent Price Index for AI Inference" | "Inference Recommendation Engine — price, quality, security, privacy" |

### 2.2 `/` homepage — DONE (Sep 23)

Reference implementation for tone + tokens. Only open item: Des's browser check of chips/counter.

### 2.3 `/methodology` — retitle + new section (medium)

- Retitle from "SIT methodology" framing to "How we verify" with the Standard Inference Token price as section 1.
- **New section: Recommendation ranking.** Documents exactly what the engine does: constraint filters (budget, context, ZDR, EU, reasoning, aa_min, use_case), Cost/IQ ranking formula, use_case adjustments, callability demotion, freshness SLA, what is NOT ranked (latency/uptime/security). This must exist before any external criticism lands.
- Existing SIT/TPI sections stay (the index is still the proof block). Cross-check any "SIT-Composite" headings → full name.
- Effort: 0.5-1 day incl. copy review.

### 2.4 `/for-agents` — elevate recommend to the headline (medium)

- H1: "The complete source for AI inference pricing" → "The complete source for AI inference decisions" (or Des's line).
- New lead section: **Recommend & explain** — POST /v1/recommend with the agent loop recipe (recommend → explain → check host flags → skip null endpoints → cache on as_of), response shape, use_case enum, aa_min. The pricing endpoints move under it.
- Endpoint table: already updated Sep 23 (recommend rows added). Add `GET /v1/recommend/stats`? No — internal receipts, not an agent feature. Leave out.
- MCP tools list: add `recommend_models`, `explain_model` (page currently lists only the 8 pricing tools; MCP already serves 10).
- Effort: 0.5 day.

### 2.5 `/api-docs` — recommend as first-class endpoint (medium)

- Add full endpoint cards for POST/GET /v1/recommend (params, response, examples) and GET /v1/explain if not already present from Sep 3 deploy — **verify what shipped before rewriting** (impl log says api-docs was updated; likely cards exist; task is repositioning order: recommend first, pricing second).
- Title: "Pricing API" → "Inference API".
- Effort: 0.25-0.5 day.

### 2.6 `/about` — mission update (copy-heavy, Des's voice)

- Mission paragraph: current approved line ("Every claim in the inference market is self-attested...") already matches the new positioning — extend with the recommendation engine as what we *do* with verified data.
- "Independent price reporting agency" phrase if present → "Independent verification and recommendation".
- Effort: 0.25 day + Des copy review.

### 2.7 `/providers` + provider detail — light touch (small)

- Page intro: "price comparison" framing → add one line tying to the engine: provider-stated privacy/security flags feed recommendations.
- No structural change.

### 2.8 `/models` (rankings) + model detail — light touch (small)

- `/models` intro copy already v6-consistent. Add 24h column note: green = down (already in legend).
- Model detail pages: any "price index" breadcrumbs/labels → neutral. Meta descriptions say "price index" in places → adjust.
- Effort: 0.25 day.

### 2.9 `/data-quality`, `/privacy`, `/terms`, `/model-type`, `/embeddings` — audit only (small)

- Sweep for "price index"/"price reporting agency" phrases; update to new category naming. No structural work.
- `/embeddings` stays embeddings-specific (pricing applies there too; leave positioning line only).

### 2.10 SEO / metadata / structured data (small but important)

- `layout.tsx` + per-page `generateMetadata`: swap "price index" titles for "recommendation engine" phrasing (homepage already done).
- JSON-LD Dataset block on homepage already updated. Check `sitemap.ts` entries' priorities: `/models` should rank high now.
- `robots.ts` fine as-is.
- `llms.txt`: positioning line ("Independent AI inference price reporting agency") → recommendation framing + recommend/explain already listed. One-line edit.
- OG images: currently price-themed (`/og-image.png`). A regenerated OG image with the engine as hero is a nice-to-have, Phase 2.

---

## 3. Sequencing (proposed)

| Phase | Content | Effort |
|---|---|---|
| 1 | Site chrome + metadata + llms.txt + /api-docs order check | 0.5d |
| 2 | /methodology ranking section + /for-agents rework | 1.5d |
| 3 | /about + providers/models light touches + phrase sweep | 0.5-1d |
| 4 | OG image + any copy Des redrafts | 0.5d |

Each phase deploys independently. Total: ~3 days elapsed, mostly copy work plus the methodology section (the only genuinely new writing).

## 4. What this plan deliberately does NOT do

- No renames of API fields/endpoints (contract stability).
- No redesign of inner pages (they already share the design system; only copy/order change).
- No new features (thumb-votes, saved briefs: Phase 2 after demand data).
- No claim inflation: security/privacy stay "in development" everywhere.

## 5. Open questions for Des

1. Category phrase: "Inference Recommendation Engine" vs "Inference Recommendation for price, quality, security and privacy" — which is the canonical descriptor line for footer/meta? (The latter is the tagline; the former the category noun. Suggest: footer uses the short one, meta descriptions the long one.)
2. /methodology section 0 rewrite: confirm Cost/IQ formula wording stays as live (blended × 40/AA).
3. /about mission: Des drafts, or Frank drafts with [COPY] slots for Des to edit?
4. Any page to kill? `/model-type` looks legacy; candidates for cull rather than rewrite.
