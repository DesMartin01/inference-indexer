import Link from "next/link";
import { Header } from "@/components/Header";
import { getModelCount } from "@/lib/api";
import { CURRENT_MODEL_COUNT } from "@/lib/counts";

export async function generateMetadata() {
  const count = (await getModelCount().catch(() => 0)) || CURRENT_MODEL_COUNT;
  return {
  title: "API Documentation - Free Inference Recommendation & Pricing API | InferenceIndexer.ai",
  description:
    `Free API for AI inference recommendations and pricing. Constraint-aware ranking, verified per-model prices, and price history for ${count}+ models. No credit card required.`,
  alternates: { canonical: "https://www.inferenceindexer.ai/api-docs" },
  openGraph: {
    title: "InferenceIndexer API - Free AI Pricing Data",
    description: `Access live inference pricing for ${count}+ models via free API. SIT scores, price history, tier rankings.`,
    url: "https://www.inferenceindexer.ai/api-docs",
    siteName: "InferenceIndexer.ai",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "InferenceIndexer.ai - API Documentation" }],
  },
  keywords: [
    "inference pricing API",
    "AI model pricing API",
    "LLM cost API",
    "free API for AI pricing",
    "SIT API",
    "inference price data",
  ],
  };
}

const MONO = "'JetBrains Mono', ui-monospace, monospace";
const SANS = "var(--font-plex-sans), -apple-system, BlinkMacSystemFont, sans-serif";

export default function ApiDocsPage() {
  const apiSchema = {
    "@context": "https://schema.org",
    "@type": "WebAPI",
    name: "InferenceIndexer API",
    description:
      "Free API for AI inference recommendations and pricing. Ranked recommendations with receipts, live and historical prices by model, provider comparison, and constraint-aware ranking.",
    url: "https://www.inferenceindexer.ai/api-docs",
    termsOfService: "https://www.inferenceindexer.ai/terms",
    provider: {
      "@type": "Organization",
      name: "InferenceIndexer.ai",
      url: "https://www.inferenceindexer.ai/",
    },
    documentation:
      "https://www.inferenceindexer.ai/api-docs",
  };
  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", fontFamily: SANS }}>
      <Header activePage="api" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(apiSchema) }}
      />

      <div style={{ maxWidth: "1320px", margin: "0 auto", padding: "40px 28px 80px" }}>
        {/* Page title */}
        <div style={{ marginBottom: 40 }}>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: "var(--ink)", margin: "0 0 8px" }}>
            API Documentation
          </h1>
          <p style={{ fontSize: 14, color: "var(--ink-3)", margin: "0 0 20px" }}>
            Recommendations, pricing, and verification data. 1,000 requests/day public, 10,000/day with a free API key.
          </p>
          <Link
            href="/#signup"
            style={{
              display: "inline-block",
              fontSize: 14,
              fontWeight: 600,
              color: "var(--bg)",
              background: "var(--accent)",
              padding: "8px 16px",
              borderRadius: 6,
              textDecoration: "none",
            }}
          >
            Get API Key
          </Link>
        </div>

        {/* Two-column layout */}
        <div style={{ display: "flex", gap: 0, alignItems: "flex-start" }}>
          <Sidebar />
          <main style={{ flex: 1, minWidth: 0, paddingLeft: 40 }}>
            <AuthSection />
            <EndpointsSection />
            <RateLimitsSection />
            <ResponseFormatSection />
            <ErrorsSection />
          </main>
        </div>
      </div>
    </div>
  );
}

/* ---------- Sidebar ---------- */

function Sidebar() {
  return (
    <aside
      style={{
        width: "var(--apitoc-w, 240px)",
        flexShrink: 0,
        position: "sticky",
        top: 56,
        height: "calc(100vh - 56px)",
        overflowY: "auto",
        borderRight: "1px solid var(--ink-3)",
        paddingRight: 16,
      }}
    >
      <SidebarSection title="Authentication">
        <SidebarLink href="#authentication">Getting a key</SidebarLink>
      </SidebarSection>

      <SidebarSection title="Endpoints">
        <SidebarLink href="#ep-recommend">/recommend</SidebarLink>
        <SidebarLink href="#ep-explain">/explain</SidebarLink>
        <SidebarLink href="#ep-sit-tpi-latest">/sit/composite/latest</SidebarLink>
        <SidebarLink href="#ep-sit-tpi-history">/sit/composite/history</SidebarLink>
        <SidebarLink href="#ep-models">/models</SidebarLink>
        <SidebarLink href="#ep-models-id">/models/{`{id}`}</SidebarLink>
        <SidebarLink href="#ep-models-id-history">/models/{`{id}`}/history</SidebarLink>
      </SidebarSection>

      <SidebarSection title="Reference">
        <SidebarLink href="#rate-limits">Rate Limits</SidebarLink>
        <SidebarLink href="#response-format">Response Format</SidebarLink>
        <SidebarLink href="#errors">Errors</SidebarLink>
      </SidebarSection>
    </aside>
  );
}

function SidebarSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "var(--ink-3)",
          padding: "0 0 8px",
        }}
      >
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>{children}</div>
    </div>
  );
}

function SidebarLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      style={{
        display: "block",
        fontSize: 13,
        fontFamily: MONO,
        color: "var(--ink-3)",
        textDecoration: "none",
        padding: "4px 0 4px 12px",
        borderLeft: "2px solid transparent",
        transition: "color 0.15s, border-color 0.15s",
      }}
    >
      {children}
    </a>
  );
}

/* ---------- Section wrapper ---------- */

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} style={{ marginBottom: 56, scrollMarginTop: 72 }}>
      <h2
        style={{
          fontSize: 20,
          fontWeight: 600,
          color: "var(--ink)",
          margin: "0 0 20px",
          paddingBottom: 10,
          borderBottom: "1px solid var(--ink-3)",
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/* ---------- Authentication ---------- */

function AuthSection() {
  return (
    <Section id="authentication" title="Authentication">
      <p style={pStyle}>
        No API key is needed to try the API: unauthenticated requests get the public tier (1,000 requests/day, 7 days of history, 60 requests/minute). For higher limits, get a free key instantly with no email or account:
      </p>

      <CodeBlock>
        <span style={{ color: "var(--green)" }}>$</span>
        {" curl -X POST "}
        <span style={{ color: "var(--green)" }}>https://api.inferenceindexer.ai/v1/auth/anonymous</span>
      </CodeBlock>
      <p style={{ ...pStyle, marginBottom: 8 }}>
        Returns a key valid on the free tier (10,000 requests/day, 30 days of history).
      </p>
      <p style={{ ...pStyle, margin: "20px 0 8px" }}>Or sign up with an email (usage tracking + dashboard):</p>

      <ol style={{ listStyle: "none", padding: 0, margin: "0 0 24px", display: "flex", flexDirection: "column", gap: 12 }}>
        <Step n={1}>Click &quot;Get API Key&quot; or go to the Sign Up page</Step>
        <Step n={2}>Enter your email address</Step>
        <Step n={3}>Click the magic link in the email</Step>
        <Step n={4}>Your API key is displayed on the dashboard</Step>
      </ol>

      <p style={{ ...pStyle, marginBottom: 8 }}>Pass your API key in the Authorization header:</p>
      <CodeBlock>
        <span style={{ color: "var(--accent)" }}>Authorization</span>
        <span style={{ color: "var(--ink-3)" }}>: </span>
        <span style={{ color: "var(--green)" }}>Bearer YOUR_API_KEY</span>
        {"\n"}
      </CodeBlock>

      <p style={{ ...pStyle, marginTop: 20, marginBottom: 8 }}>Example:</p>
      <CodeBlock>
        <span style={{ color: "var(--green)" }}>$</span>
        {" curl -H "}
        <span style={{ color: "var(--green)" }}>{`"Authorization: Bearer YOUR_API_KEY"`}</span>
        {" \\\n     https://api.inferenceindexer.ai/v1/sit/composite/latest"}
      </CodeBlock>
    </Section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 14, color: "var(--ink-2)" }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 20,
          height: 20,
          borderRadius: "50%",
          background: "var(--accent)",
          color: "var(--bg)",
          fontSize: 11,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}

/* ---------- Endpoints ---------- */

function EndpointsSection() {
  return (
    <Section id="endpoints" title="Endpoints">
      <p style={pStyle}>Each endpoint is a card. All paths are prefixed with the API base URL.</p>

      <EndpointCard
        anchor="ep-sit-tpi-latest"
        method="GET"
        path="/v1/sit/composite/latest"
        desc="Returns the current SIT Token Price Index (TPI), including tier breakdowns. This is the market price for GPT-4-equivalent inference (1 SIT)."
        params={[]}
        request={`$ curl -H "Authorization: Bearer YOUR_API_KEY" \\\n     https://api.inferenceindexer.ai/v1/sit/composite/latest`}
        response={`{
  "date": "2026-08-03",
  "composite": {
    "price_per_m": 2.84,
    "index_points": 784.5,
    "change_24h": -1.2,
    "change_7d": -3.1,
    "change_30d": -12.4
  },
  "tiers": {
    "frontier": { "price_per_m": 35.20, "change_24h": -0.8, "models": 8 },
    "standard": { "price_per_m": 1.25, "change_24h": -1.5, "models": 156 },
    "budget": { "price_per_m": 0.42, "change_24h": -2.1, "models": 78 }
  },
  "spread": { "price_per_m": 34.78, "change_24h": -1.9 }
}`}
      />

      <EndpointCard
        anchor="ep-recommend"
        method="POST"
        path="/v1/recommend"
        desc="Constraint-filtered model ranking with receipts. Ranks by Cost/IQ (blended price x 40/AA score, lower is better). Returns ranked models with a plain-English 'why', a hot-swap endpoint_config (provider base_url + native model id), per-field as-of timestamps, and runner-ups with reasons. Requires at least one constraint. Default quality gate AA >= 25 (set aa_min to override); prices older than the 6h SLA are excluded."
        params={[
          { name: "budget_max_usd_per_m", type: "number", required: false, desc: "Max blended price per million tokens, e.g. 2 means under $2/M" },
          { name: "context_min", type: "integer", required: false, desc: "Minimum context window in tokens, e.g. 128000" },
          { name: "modality", type: "string", required: false, desc: "Model modality (default 'text' = text and vision-capable: text->text, text+image->text, ...)" },
          { name: "zdr", type: "boolean", required: false, desc: "true = only zero-data-retention providers" },
          { name: "eu_sovereign", type: "boolean", required: false, desc: "true = only EU-sovereign providers" },
          { name: "reasoning", type: "boolean", required: false, desc: "Filter by reasoning-model flag (unset = either)" },
          { name: "providers", type: "array", required: false, desc: "Restrict to named endpoint providers, e.g. [\"DeepInfra\", \"Groq\"]" },
          { name: "use_case", type: "string", required: false, desc: "Task profile re-ranking: support, volume, extraction, summarization, coding, or research" },
          { name: "model_id", type: "string", required: false, desc: "Exact canonical model id: host-compare mode. Returns one row per verified host for that model, cheapest first (e.g. \"z-ai/glm-5.3-flash\")" },
          { name: "aa_min", type: "number", required: false, desc: "Minimum AA Intelligence score (0-100). Unset defaults to 25" },
          { name: "limit", type: "integer", required: false, desc: "Max recommendations 1-20 (default 5)" },
          { name: "prefer_callable", type: "boolean", required: false, desc: "Demote models without a verified call recipe below callable ones (default true)" },
        ]}
        request={`$ curl -X POST -H "Authorization: Bearer ***" -H "Content-Type: application/json" \\\\\n     -d '{"budget_max_usd_per_m": 1, "context_min": 100000, "limit": 3}' \\\\\n     "https://api.inferenceindexer.ai/v1/recommend"`}
        response={`{
  "query": { "budget_max_usd_per_m": 1, "context_min": 100000, "modality": "text" },
  "methodology_version": "0.2",
  "recommendations": [
    {
      "rank": 1,
      "model_id": "deepseek/deepseek-v4-flash",
      "tier": "frontier",
      "blended_price_per_m": 0.224,
      "cost_per_iq": 0.173,
      "context_length": 1048576,
      "is_reasoning": false,
      "why": "Rank 1 by Cost/IQ ($0.173/GPT-4-equiv M tokens) of models under $1.0/M blended and >= 100,000 token context; cheapest verified endpoint at DeepInfra ($0.224/M blended)",
      "endpoint_config": {
        "provider": "DeepInfra",
        "base_url": "https://api.deepinfra.com/v1/openai",
        "model_id_on_provider": "deepseek-ai/DeepSeek-V4-Flash",
        "model_id_source": "verified",
        "input_price_per_m": 0.07,
        "output_price_per_m": 0.4,
        "auth_scheme": "bearer"
      },
      "as_of": { "price": "2026-09-02T16:00:25Z", "aa_score": "2026-09-01" },
      "caveats": []
    }
  ],
  "alternatives_considered": { "count": 45, "runner_ups": [ ... ] },
  "ranking_basis": {
    "method": "cost_per_iq_ascending",
    "description": "Blended price x (40 / AA Intelligence score). Quality gate AA >= 35.",
    "quality_latency_data": "Not used in v1 ranking: probe coverage too thin."
  },
  "disclaimer": "Estimates based on aggregated public pricing. Verify with the provider before committing spend."
}`}
      />

      <EndpointCard
        anchor="ep-explain"
        method="GET"
        path="/v1/explain?model_id={id}"
        desc="One call answers 'what is this model like right now': current pricing with 24h/7d changes, price history summary with trend, all endpoints across providers, the cheapest hand-verified endpoint (with native model id for hot-swapping), privacy flags (ZDR/EU), and the AA intelligence score. Everything as-of stamped."
        params={[
          { name: "model_id", type: "string", required: true, desc: "Canonical model id, e.g. anthropic/claude-sonnet-5" },
          { name: "history_days", type: "integer", required: false, desc: "History window (default 30; capped by plan: public 7, free 30, paid 365)" },
        ]}
        request={`$ curl -H "Authorization: Bearer ***" \\\\
     "https://api.inferenceindexer.ai/v1/explain?model_id=deepseek/deepseek-v4-flash"`}
        response={`{
  "model_id": "deepseek/deepseek-v4-flash",
  "tier": "frontier",
  "as_of": "2026-09-02T16:00:25Z",
  "pricing": {
    "input_per_m": 0.1, "output_per_m": 0.4,
    "blended_per_m": 0.224, "cost_per_iq": 0.173,
    "change_24h": 0.0, "change_7d": 0.0
  },
  "price_history_summary": {
    "days_observed": 30, "snapshots": 763,
    "min_blended": 0.2202, "max_blended": 0.224,
    "trend": "flat", "trend_note": "estimate: first-3 vs last-3 average in window",
    "series_url": "/v1/models/deepseek/deepseek-v4-flash/history?days=30"
  },
  "endpoints": [ { "provider": "DeepInfra", "blended_per_m": 0.224 }, ... ],
  "cheapest_verified_endpoint": {
    "provider": "DeepInfra",
    "base_url": "https://api.deepinfra.com/v1/openai",
    "model_id_on_provider": "deepseek-ai/DeepSeek-V4-Flash",
    "model_id_source": "verified",
    "blended_per_m": 0.224,
    "auth_scheme": "bearer"
  },
  "privacy": { "zdr_available": true, "eu_sovereign_available": false, "note": "Provider-level claims, aggregated not certified." },
  "quality": { "aa_score": 51.77, "cost_per_iq": 0.173, "probe_data": "insufficient coverage" },
  "methodology_version": "0.2"
}`}
      />

      <EndpointCard
        anchor="ep-sit-tpi-history"
        method="GET"
        path="/v1/sit/composite/history?days=30"
        desc="Returns historical SIT TPI values. Alias endpoint: GET /v1/tpi/history."
        params={[
          { name: "days", type: "integer", required: false, desc: "Number of days to return (default: 30, max: 365)" },
          { name: "tier", type: "string", required: false, desc: "Filter to a specific tier: frontier, standard, budget" },
        ]}
        request={`$ curl -H "Authorization: Bearer YOUR_API_KEY" \\\n     "https://api.inferenceindexer.ai/v1/sit/composite/history?days=30"`}
        response={`{
  "history": [
    { "date": "2026-08-03", "price_per_m": 2.84, "index_points": 784.5 },
    { "date": "2026-08-02", "price_per_m": 2.87, "index_points": 792.8 },
    ...
  ]
}`}
      />

      <EndpointCard
        anchor="ep-models"
        method="GET"
        path="/v1/models?tier=standard&sort=blended"
        desc="Returns all tracked models with current pricing."
        params={[
          { name: "tier", type: "string", required: false, desc: "Filter by tier: frontier, standard, budget, micro" },
          { name: "provider", type: "string", required: false, desc: "Filter by provider name" },
          { name: "sort", type: "string", required: false, desc: "Sort by: blended, input, output, sit_adjusted_price (default: sit_adjusted_price)" },
          { name: "limit", type: "integer", required: false, desc: "Max results (default: 50, max: 500)" },
        ]}
        request={`$ curl -H "Authorization: Bearer YOUR_API_KEY" \\\n     "https://api.inferenceindexer.ai/v1/models?tier=standard&sort=blended"`}
        response={`{
  "count": 727,
  "models": [
    {
      "model_id": "deepseek/deepseek-v4-reasoner",
      "name": "DeepSeek V4 Reasoner",
      "provider": "DeepSeek",
      "tier": "frontier",
      "input_price_per_m": 0.55,
      "output_price_per_m": 2.19,
      "blended_price_per_m": 1.53,
      "sit_adjusted_price": 0.04,
      "context_length": 128000,
      "change_24h": -3.0,
      "change_7d": -8.0
    },
    ...
  ]
}`}
      />

      <EndpointCard
        anchor="ep-models-id"
        method="GET"
        path="/v1/models/{model_id}"
        desc="Returns detailed pricing and metadata for a single model."
        params={[
          { name: "model_id", type: "string", required: true, desc: "The model ID (e.g. openai/gpt-5.6)" },
        ]}
        request={`$ curl -H "Authorization: Bearer YOUR_API_KEY" \\\n     https://api.inferenceindexer.ai/v1/models/openai/gpt-5.6`}
        response={`{
  "model_id": "openai/gpt-5.6",
  "name": "OpenAI: GPT-5.6",
  "provider": "OpenAI",
  "tier": "frontier",
  "input_price_per_m": 2.50,
  "output_price_per_m": 10.00,
  "blended_price_per_m": 4.75,
  "sit_score": 0.12,
  "context_length": 256000,
  "change_24h": 0.0,
  "change_7d": -2.1
}`}
      />

      <EndpointCard
        anchor="ep-models-id-history"
        method="GET"
        path="/v1/models/{model_id}/history?days=90"
        desc="Returns historical price data for a single model."
        params={[
          { name: "model_id", type: "string", required: true, desc: "The model ID" },
          { name: "days", type: "integer", required: false, desc: "Days of history (default: 30; capped by plan: public 7, free 30, paid 365)" },
        ]}
        request={`$ curl -H "Authorization: Bearer YOUR_API_KEY" \\\n     "https://api.inferenceindexer.ai/v1/models/openai/gpt-5.6/history?days=90"`}
        response={`{
  "model_id": "openai/gpt-5.6",
  "history": [
    { "date": "2026-08-03", "blended_price_per_m": 4.75 },
    { "date": "2026-08-02", "blended_price_per_m": 4.80 },
    ...
  ]
}`}
      />
    </Section>
  );
}

type Param = { name: string; type: string; required: boolean; desc: string };

function EndpointCard({
  anchor,
  method,
  path,
  desc,
  params,
  request,
  response,
}: {
  anchor: string;
  method: string;
  path: string;
  desc: string;
  params: Param[];
  request: string;
  response: string;
}) {
  return (
    <div
      id={anchor}
      style={{
        background: "var(--bg-card-alt)",
        border: "1px solid var(--ink-3)",
        borderRadius: 8,
        padding: 24,
        marginBottom: 20,
        scrollMarginTop: 72,
      }}
    >
      {/* Header row: method badge + path */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8, flexWrap: "wrap" }}>
        <MethodBadge method={method} />
        <code
          style={{
            fontFamily: MONO,
            fontSize: 16,
            color: "var(--ink)",
            wordBreak: "break-all",
          }}
        >
          {path}
        </code>
      </div>
      <p style={{ ...pStyle, marginBottom: 20 }}>{desc}</p>

      {/* Parameters */}
      <h3 style={subLabel}>Parameters</h3>
      {params.length === 0 ? (
        <p style={{ ...pStyle, marginBottom: 20 }}>None</p>
      ) : (
        <div style={{ overflowX: "auto", marginBottom: 24 }}>
          <table style={paramTableStyle}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: "25%" }}>Parameter</th>
                <th style={{ ...thStyle, width: "15%" }}>Type</th>
                <th style={{ ...thStyle, width: "12%" }}>Required</th>
                <th style={{ ...thStyle }}>Description</th>
              </tr>
            </thead>
            <tbody>
              {params.map((p) => (
                <tr key={p.name}>
                  <td style={{ ...tdStyle, fontFamily: MONO, color: "var(--ink)" }}>{p.name}</td>
                  <td style={{ ...tdStyle, fontFamily: MONO, color: "var(--ink-3)" }}>{p.type}</td>
                  <td style={{ ...tdStyle }}>
                    <span style={{ color: p.required ? "var(--accent)" : "var(--ink-3)", fontSize: 13 }}>
                      {p.required ? "Yes" : "No"}
                    </span>
                  </td>
                  <td style={tdStyle}>{p.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Example request */}
      <h3 style={subLabel}>Example Request</h3>
      <CodeBlock>{request}</CodeBlock>

      {/* Example response */}
      <h3 style={{ ...subLabel, marginTop: 20 }}>Example Response (200 OK)</h3>
      <CodeBlock>{response}</CodeBlock>
    </div>
  );
}

function MethodBadge({ method }: { method: string }) {
  const bg = method === "GET" ? "var(--green)" : "var(--ink-3)";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        fontSize: 11,
        fontWeight: 700,
        padding: "2px 8px",
        borderRadius: 4,
        background: bg,
        color: "var(--ink)",
        fontFamily: MONO,
        flexShrink: 0,
      }}
    >
      {method}
    </span>
  );
}

/* ---------- Rate Limits ---------- */

function RateLimitsSection() {
  return (
    <Section id="rate-limits" title="Rate Limits">
      <div style={{ overflowX: "auto" }}>
        <table style={paramTableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Plan</th>
              <th style={thStyle}>Requests/day</th>
              <th style={thStyle}>Requests/minute</th>
              <th style={thStyle}>History access</th>
            </tr>
          </thead>
          <tbody>
            <RateRow plan="Public (no key)" day="1,000" min="60" history="7 days" />
            <RateRow plan="Free (API key)" day="10,000" min="100" history="30 days" />
            <RateRow plan="Paid (future)" day="50,000" min="100" history="365 days" />
          </tbody>
        </table>
      </div>

      <p style={{ ...pStyle, marginTop: 20, marginBottom: 8 }}>
        Rate limit headers are included in every response:
      </p>
      <CodeBlock>
        <span style={{ color: "var(--accent)" }}>X-RateLimit-Limit</span>
        <span style={{ color: "var(--ink-3)" }}>: </span>
        <span style={{ color: "var(--ink)" }}>1000</span>
        {"\n"}
        <span style={{ color: "var(--accent)" }}>X-RateLimit-Remaining</span>
        <span style={{ color: "var(--ink-3)" }}>: </span>
        <span style={{ color: "var(--ink)" }}>987</span>
        {"\n"}
        <span style={{ color: "var(--accent)" }}>X-RateLimit-Reset</span>
        <span style={{ color: "var(--ink-3)" }}>: </span>
        <span style={{ color: "var(--ink)" }}>1691078400</span>
      </CodeBlock>
    </Section>
  );
}

function RateRow({ plan, day, min, history }: { plan: string; day: string; min: string; history: string }) {
  return (
    <tr>
      <td style={{ ...tdStyle, fontFamily: MONO, color: "var(--ink)" }}>{plan}</td>
      <td style={{ ...tdStyle, fontFamily: MONO }}>{day}</td>
      <td style={{ ...tdStyle, fontFamily: MONO }}>{min}</td>
      <td style={{ ...tdStyle, fontFamily: MONO }}>{history}</td>
    </tr>
  );
}

/* ---------- Response Format ---------- */

function ResponseFormatSection() {
  return (
    <Section id="response-format" title="Response Format">
      <p style={pStyle}>
        All responses are JSON. Timestamps are ISO 8601 UTC. Prices are in USD per million tokens.
      </p>

      <h3 style={subLabel}>Successful response (200 OK)</h3>
      <CodeBlock>{`{
  "data": { ... },
  "meta": {
    "request_id": "req_abc123",
    "timestamp": "2026-08-03T15:00:00Z"
  }
}`}</CodeBlock>

      <h3 style={{ ...subLabel, marginTop: 20 }}>Pagination (for list endpoints)</h3>
      <CodeBlock>{`{
  "count": 727,
  "page": 1,
  "per_page": 50,
  "total_pages": 7,
  "next": "/v1/models?page=2"
}`}</CodeBlock>
    </Section>
  );
}

/* ---------- Errors ---------- */

function ErrorsSection() {
  return (
    <Section id="errors" title="Errors">
      <div style={{ overflowX: "auto" }}>
        <table style={paramTableStyle}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: "30%" }}>Status Code</th>
              <th style={thStyle}>Meaning</th>
            </tr>
          </thead>
          <tbody>
            <ErrorRow code="200 OK" meaning="Success" tone="green" />
            <ErrorRow code="400 Bad Request" meaning="Invalid parameter (check the error message)" tone="amber" />
            <ErrorRow code="401 Unauthorized" meaning="Missing or invalid API key" tone="amber" />
            <ErrorRow code="404 Not Found" meaning="Model or endpoint doesn't exist" tone="amber" />
            <ErrorRow code="429 Too Many" meaning="Rate limit exceeded. Check X-RateLimit-Reset header" tone="red" />
            <ErrorRow code="500 Server Error" meaning="Something went wrong on our end. Retry after a few seconds" tone="red" />
          </tbody>
        </table>
      </div>

      <h3 style={{ ...subLabel, marginTop: 24 }}>Error response format</h3>
      <CodeBlock>{`{
  "error": {
    "code": "rate_limit_exceeded",
    "message": "Rate limit of 1000 requests/day exceeded. Resets at 2026-08-04T00:00:00Z.",
    "documentation_url": "https://www.inferenceindexer.ai/api-docs#rate-limits"
  }
}`}</CodeBlock>
    </Section>
  );
}

function ErrorRow({ code, meaning, tone }: { code: string; meaning: string; tone: "green" | "amber" | "red" }) {
  const color = tone === "green" ? "var(--green)" : tone === "amber" ? "var(--warn)" : "var(--red)";
  return (
    <tr>
      <td style={{ ...tdStyle, fontFamily: MONO, color }}>{code}</td>
      <td style={tdStyle}>{meaning}</td>
    </tr>
  );
}

/* ---------- Shared styles ---------- */

const pStyle: React.CSSProperties = { fontSize: 14, color: "var(--ink-3)", lineHeight: 1.6, marginBottom: 12 };
const subLabel: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.08em",
  color: "var(--ink-3)",
  margin: "0 0 10px",
};

const paramTableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 13,
  background: "var(--bg-code)",
  border: "1px solid var(--ink-3)",
  borderRadius: 6,
  overflow: "hidden",
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 12px",
  background: "var(--bg-elev)",
  color: "var(--ink)",
  fontSize: 12,
  textTransform: "uppercase",
  letterSpacing: "0.08em",
  fontWeight: 500,
  borderBottom: "1px solid var(--ink-3)",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 12px",
  borderBottom: "1px solid var(--ink-3)",
  color: "var(--ink-2)",
  fontSize: 13,
  verticalAlign: "top",
};

/* ---------- CodeBlock ---------- */

function CodeBlock({ children }: { children: React.ReactNode }) {
  return (
    <pre
      style={{
        background: "var(--bg-code)",
        border: "1px solid var(--ink-3)",
        borderRadius: 6,
        padding: "12px 16px",
        fontFamily: MONO,
        fontSize: 12,
        color: "var(--ink-2)",
        overflowX: "auto",
        lineHeight: 1.6,
        margin: 0,
      }}
    >
      <code>{children}</code>
    </pre>
  );
}
