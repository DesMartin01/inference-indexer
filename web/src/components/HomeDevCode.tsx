"use client";

// API & MCP section code tabs (homepage block 7). Snippets mirror the live
// API contract: POST /v1/recommend accepted fields, the hosted MCP server
// config, and the real /v1/recommend response shape (endpoint_config +
// freshness receipts). Static strings, no data claims.

import { useState } from "react";

const SNIPPETS: Record<string, string> = {
  rest: `# Deterministic recommendation with pricing receipts
curl -X POST https://api.inferenceindexer.ai/v1/recommend \\
  -H "Content-Type: application/json" \\
  -d '{
    "use_case": "coding",
    "zdr": true,
    "eu_sovereign": true,
    "budget_max_usd_per_m": 2,
    "limit": 5
  }'`,
  mcp: `// Add to Claude Code, Cursor, Hermes, or any MCP client
{
  "mcpServers": {
    "inferenceindexer": {
      "url": "https://api.inferenceindexer.ai/mcp"
    }
  }
}
// Tools: recommend_models, explain_model, get_compliance, compare_providers`,
  resp: `{
  "rank": 1,
  "model_id": "deepseek/deepseek-v4.1-flash",
  "name": "DeepSeek: DeepSeek V4.1 Flash",
  "blended_price_per_m": 0.61,
  "cost_per_iq": 0.51,
  "endpoint_config": {
    "provider": "Fireworks",
    "base_url": "https://api.fireworks.ai/inference/v1",
    "model_id_on_provider": "deepseek-v4.1-flash",
    "zdr_at_this_host": true
  },
  "freshness": {
    "price_age_hours": 0.6,
    "stale": false,
    "sla": { "price_hours": 6, "aa_days": 7 }
  }
}`,
};

const TAB_LABELS: { key: string; label: string }[] = [
  { key: "rest", label: "REST API" },
  { key: "mcp", label: "MCP Config" },
  { key: "resp", label: "Response JSON" },
];

export default function HomeDevCode() {
  const [tab, setTab] = useState("rest");
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard?.writeText(SNIPPETS[tab]).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="code-frame">
      <div className="code-head">
        <div className="c-tabs" role="tablist" aria-label="API examples">
          {TAB_LABELS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`c-tab${tab === t.key ? " active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button className="code-copy" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="code-body mono">{SNIPPETS[tab]}</pre>
    </div>
  );
}
