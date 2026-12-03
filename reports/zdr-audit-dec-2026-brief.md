# Research Brief & Draft Outline: ZDR Audit of 15 AI Inference Providers (Dec 2026)

**Status:** Verified evidence dossier + structured draft outline for Des to write in his own voice.
**Date:** 2 December 2026
**Scope:** 15 providers checked directly against live primary DPA, privacy policy, and data-retention docs today (combining `Privacy-Provider-Research-2026-09-25.md` + fresh 2 Dec 2026 verification).
**Rule check:** Every quote and exception below was verified against the live primary document on 2 Dec 2026. Zero fabricated claims, zero em-dashes.

---

## 1. The Timely Hook (Verified)

On **19 November 2026**, security researchers at Dragos published canary-token testing across AI inference supply chains (seeding ~2 million prompts with canary credentials and watching them get accessed/used).
On **22 November 2026**, OpenRouter published *"Data Processing Incidents on Inference Providers"*:
- Off-boarded **3 inference providers**
- Removed **125 endpoints** from Zero Data Retention (ZDR) eligibility
- Listed public security notices from 8 providers (Atlas Cloud, GMI Cloud, MiniMax, Novita on MiniMax-forwarded requests, Phala, Prime Intellect on `deepseek-v4.1-flash` substitution, StreamLake, Together on June-July 2026 prompt leakage)

**The takeaway for engineers:** A router's `zdr: true` checkbox relies largely on provider self-attestation and collapses four completely different legal realities into one boolean.

---

## 2. The Verified 15-Provider ZDR Audit Table (Primary Docs Checked 2 Dec 2026)

| Provider | Entity / Region | ZDR Posture | Default Prompt Logging / Retention | Key Hidden Trap / Exception (Exact Doc Finding) | Primary Source |
|---|---|---|---|---|---|
| **Scaleway** | France (EU entity, no US CLOUD Act) | **Default ZDR** | None (prompts excluded) | Serverless HTTP 500 misuse/bug debugging can temporarily store full HTTP request up to **2 weeks** (~1 in 1M reqs). Dedicated Deployments have no such storage. Automatic per-project KV cache cannot be disabled. | `scaleway.com/en/docs/generative-apis/reference-content/data-privacy/` |
| **OVHcloud** | France (EU entity; ISO 27001, SOC 2 II, HDS) | **Default ZDR** | None (billing metadata only) | Base API carries 99.5% SLA; Batch mode is beta with no SLA and processes up to 200MB/50k rows (24h SLO). Verify SecNumCloud scope separately; it is offer-specific. | `ovhcloud.com/en/public-cloud/ai-endpoints/` |
| **Fireworks AI** | US | **Default ZDR** (open models) | None in persistent storage (volatile RAM only) | **Responses API defaults to `store=True` (30-day retention)** unless you explicitly pass `store=False`. Batch API also requires dataset storage and is excluded from ZDR. | `docs.fireworks.ai/guides/security_compliance/data_handling` |
| **DeepInfra** | US | **Default ZDR** (open models) | None on disk (memory only) | **Model-dependent trap:** calling Google or Anthropic models through DeepInfra forwards data under Google/Anthropic retention policies. Bulk inference APIs may temporarily encrypt/store on disk. Image-gen outputs stored briefly. | `deepinfra.com/docs/data` |
| **Baseten** | US (SOC 2 II, HIPAA) | **Default ZDR** (Model APIs & sync Dedicated) | None on sync inference | Async inference retains inputs until processed; Sandboxes retain files until expiry/deletion; Training cache persists until project deletion. | `docs.baseten.co/security` |
| **Novita AI** | US / APAC (AWS-hosted) | **Default ZDR** (Novita-hosted models) | Transient only (6-month metadata retention) | **Third-party forwarding trap:** ZDR applies *solely* to Novita-hosted models, NOT third-party APIs routed through Novita (Novita posted a Nov 2026 notice specifically regarding MiniMax forwarded requests). | `trust.novita.ai/faq` |
| **Venice** | US | **Default ZDR** | Prompts/outputs not stored or accessible | Generated videos are temporarily stored until downloaded. Hosted in US (GDPR transfer relies on SCCs/adequacy). | `venice.ai/legal/privacy-policy` |
| **AWS Bedrock** | US / EU / APAC (per-Region) | **Self-serve ZDR mode** (`data_retention_mode: none`) | Model-dependent under `default` (up to 30d for some newer models) | **Per-Region config trap:** ZDR (`none`) must be set *per Region* and does not propagate. Unconfigured regions fall back to `inherit` -> model default. Newer models requiring retention are blocked when `none` is set. | `docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html` |
| **Together AI** | US | **Opt-in ZDR** (Dashboard setting) | Retained unless disabled in Settings > Profile | Not zero-retention by default; you must manually toggle privacy settings in Account > Profile so prompts/responses are not retained. Also disclosed a June-July 2026 prompt leakage event in Nov 2026. | `together.ai/privacy` |
| **OpenAI (Direct)** | US (US/EU residency options) | **Approval-gated ZDR** | **30-day abuse monitoring logs** by default | "No training on API data" is NOT ZDR. Prompts and classifier outputs sit in 30-day abuse logs unless approved by OpenAI for ZDR or Modified Abuse Monitoring. Session storage (`store: true`) also retains 30d; `/v1/realtime` tracing is not EU residency compliant. | `developers.openai.com/api/docs/guides/your-data` |
| **Anthropic (Direct)** | US | **Sales-gated ZDR** (Legacy ZDR / EFS ZDR beta) | **Up to 30 days** backend retention on Covered Models / standard commercial | ZDR requires contacting sales and is enabled **per organization** (creating a new org under the same account does NOT inherit ZDR). CORS browser calls are blocked under ZDR; features like code execution are excluded. | `platform.claude.com/docs/en/manage-claude/api-and-data-retention` |
| **Mistral AI** | France (EU entity) | **Approval/contract ZDR** | **30-day abuse monitoring** unless ZDR is activated | DPA Section 2.3 explicitly authorizes automated moderation & abuse monitoring on APIs *unless ZDR has been activated*. Also: clicking in-app thumbs up/down feedback grants Mistral training rights on that input/output. | `legal.mistral.ai/terms/data-processing-addendum/` |
| **Google Gemini API (AI Studio)** | US (global facilities) | **No default ZDR** (Paid = limited abuse logs; Free = trains) | Limited-period abuse logs on Paid; **human review + training on Free** | Unpaid quota/AI Studio trains on your prompts and uses human reviewers (EEA/UK/CH users legally restricted to Paid Services when serving users there). Even Paid API may cache/store transiently in *any* Google facility globally (use Vertex AI for EU region pinning). | `ai.google.dev/gemini-api/terms` |
| **Microsoft Azure AI Foundry** | US / EU DataZones | **Approval-gated** (and changing) | 30-day abuse monitoring default | Historically offered Modified Abuse Monitoring (5-10 business days approval). **Major Nov 2026 policy shift:** Microsoft docs state Modified Abuse Monitoring continues for pre-Nov 1, 2026 models, but will no longer be available for models released on/after Nov 1, 2026 once the updated approach takes effect. | `learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy` |
| **Z.AI (Direct)** | Singapore entity | **Contradictory / Unclear** | DPA s.4(b) claims "not saved on our servers" | **Internal policy conflict:** DPA Section 4(b) says API content is processed in real time and not saved, while the companion Privacy Policy includes broad log/error capture (including content present at time of error) and account-duration retention clauses. Treat as unverified/unclear until resolved. | `docs.z.ai/legal-agreement/privacy-policy.md` |

*(Bonus contrast if you want #16: **DeepSeek Direct** publishes no ZDR tier and historically disclosed China storage/training with email opt-out, whereas hosting DeepSeek weights on Scaleway, Fireworks, or DeepInfra gives you documented default ZDR.)*

---

## 3. Five Non-Obvious Findings That Make This Post Shareable

These are the exact "wait, really?" receipts that earn HN/Reddit/X engagement because most devs assume the opposite:

1. **"We don't train on your data" is not ZDR.** OpenAI, Anthropic, Mistral, Google Paid API, and Azure all default to non-zero retention (typically up to 30 days for abuse/safety monitoring) unless you pass an approval gate or enable a specific tier.
2. **Feature-level ZDR traps break compliance silently.** Fireworks has default ZDR on Chat Completions, yet their OpenAI-compatible **Responses API defaults to `store=True` (30-day retention)** unless you explicitly pass `store=False`. OpenAI's `/v1/realtime` tracing is not EU residency compliant.
3. **Sub-provider forwarding breaks ZDR inside "ZDR" hosts.** DeepInfra and Novita both offer default ZDR on models *they* host, but their own docs explicitly carve out third-party forwarded models (Google/Anthropic on DeepInfra; third-party APIs like MiniMax on Novita). That exact forwarding pattern is what blew up in the Nov 22 OpenRouter/Dragos incident.
4. **Org-level and Region-level config drift.** On Anthropic, creating a second org under your account does *not* inherit ZDR. On AWS Bedrock, setting `data_retention_mode: none` in one Region does *not* propagate to other Regions.
5. **The "EU-hosted" vs. "EU-entity" split.** Google Gemini Paid API explicitly notes transient storage/caching in *any* country where Google maintains facilities; AWS Bedrock and Vertex let you pin EU regions under a US parent; Scaleway and OVHcloud operate as French entities explicitly outside US CLOUD Act reach (though even Scaleway notes a rare 2-week Serverless HTTP 500 debugging window unless you use Dedicated).

---

## 4. Suggested Post Structure (Des Drafts the Voice; Data Drops Right In)

### Option A: Long-Form Technical Audit (HN / Blog / LinkedIn Article / `inferenceindexer.ai/reports/zdr-audit-dec-2026`)
- **Working Headline Ideas (for Des to pick/rewrite):**
  - *"ZDR is not a checkbox: We read the DPAs of 15 AI inference providers after OpenRouter stripped 125 endpoints"*
  - *"15 AI inference providers, 15 DPAs: Where 'Zero Data Retention' actually holds up (and where it silently breaks)"*
- **Section 1: The Trigger (3-4 sentences)**
  - Nov 19 Dragos canary test -> Nov 22 OpenRouter strips 125 ZDR endpoints and off-boards 3 providers.
  - Why this broke: treating ZDR as a binary boolean hides four totally different postures (Default ZDR, Self-Serve/Opt-in ZDR, Approval/Sales-Gated ZDR, and "No-Training != ZDR").
- **Section 2: The 5 Silent Traps We Found Reading the Actual Docs**
  - Pull the 5 verified findings above (Fireworks `store=True`, DeepInfra/Novita third-party forwarding carve-outs, Anthropic per-org / Bedrock per-region non-inheritance, Azure Nov 1 Modified Abuse Monitoring change, Scaleway's 500-error Serverless vs Dedicated nuance).
- **Section 3: The Full 15-Provider Table with Primary Source Links**
  - Drop the verified table from Section 2 above.
  - Include clear caveat: *"Informational audit sourced directly from provider legal docs on 2 Dec 2026, not legal advice. Providers can submit updated DPA evidence or corrections at inferenceindexer.ai."*
- **Section 4: The Validation Hook (Low-Friction CTA)**
  - *"We're turning this into a live, continuously diff-checked database paired with effective task cost, latency, and host quantization checks at inferenceindexer.ai. If a provider edits its DPA or drops ZDR, we want to flag it the same day. Sign up here for the weekly diff feed, or tell us which provider we got wrong."*

### Option B: Short X / LinkedIn Thread (6-7 tight posts)
1. **Hook:** OpenRouter stripped 125 ZDR endpoints last week after Dragos canary tests. So we read the actual DPAs and data-handling docs for 15 major inference providers. Almost none of them are a clean yes/no.
2. **Trap 1 (No-training != ZDR):** OpenAI, Anthropic, Mistral, Google Paid API all default to abuse/safety retention (often 30 days) unless you get ZDR approved or activated.
3. **Trap 2 (API flag traps):** Fireworks has default ZDR on open models, except their Responses API defaults to `store=True` (30-day retention) unless you set `store=False`.
4. **Trap 3 (Forwarding carve-outs):** DeepInfra and Novita default to ZDR only on self-hosted models. Call a forwarded model and the upstream provider's retention terms take over.
5. **Trap 4 (Config drift):** Anthropic ZDR doesn't carry over when you create a new org. AWS Bedrock `data_retention_mode: none` doesn't propagate across regions. Azure is changing Modified Abuse Monitoring for post-Nov 1 models.
6. **Trap 5 (EU sovereignty):** Scaleway and OVHcloud give EU-entity default ZDR (outside US CLOUD Act), though Scaleway's Serverless tier has a rare 2-week HTTP 500 debug carve-out unless you run Dedicated.
7. **Link + Ask:** Full 15-provider table with primary clause links -> `inferenceindexer.ai`. Providers: if we misread your DPA, send the clause link and we'll update it with receipts.
