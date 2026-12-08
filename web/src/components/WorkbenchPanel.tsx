"use client";

// Recommender Workbench (PRD-II-v2 section 9, homepage block 2).
//
// Pre-loaded on first paint: fires one POST /api/recommend (same-origin SSR
// proxy) with the default preset constraints, then re-queries on control
// changes. Every rendered number comes from the API or the server-fetched
// compliance dossiers; columns whose Phase 2 data does not exist yet (task
// pass rates, ECT, per-host TTFT) render an honest "pending" state instead of
// placeholder numbers.
//
// Geography (US/APAC) and security-cert filtering run client-side against the
// audited compliance dossiers (the live /v1/recommend contract supports
// eu_sovereign + zdr server-side; region/cert dossiers are human-verified).
// Hosts without an audited dossier are excluded from those specific filters
// rather than guessed about.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ProviderCompliance, RecBatchItem } from "@/lib/api";

// ---------- types (live /v1/recommend response shape) ----------

interface EndpointConfig {
  provider?: string;
  base_url?: string;
  model_id_on_provider?: string;
  auth_scheme?: string;
  input_price_per_m?: number;
  output_price_per_m?: number;
  zdr_at_this_host?: boolean;
  eu_sovereign_at_this_host?: boolean;
}

interface Rec {
  rank: number;
  model_id: string;
  name: string;
  creator?: string;
  tier?: string;
  aa_index_score?: number | null;
  blended_price_per_m: number;
  cost_per_iq?: number | null;
  context_length?: number;
  is_reasoning?: boolean;
  why?: string;
  caveats?: string[];
  // Phase 2 fields: rendered when present, "pending" when absent
  pass_rate?: number | null;
  ttft_p50_ms?: number | null;
  uptime_7d_pct?: number | null;
  canary_7d_pct?: number | null;
  effective_cost_per_1k_tasks_usd?: number | null;
  est_monthly_savings_usd?: number | null;
  receipt?: {
    zdr_mode?: string;
    eu_entity?: boolean;
    entity_country?: string;
    exact_clause_quote?: string;
    zdr_exceptions?: string | null;
    source_urls?: string[];
    intermediary_chain?: string;
    human_verified?: boolean;
    verified_by?: string | null;
    verified_at?: string | null;
  } | null;
  switch_recipe?: {
    direct_base_url?: string;
    native_model_id?: string;
    env_var?: string;
    onboarding_friction?: string;
    console_keys_url?: string | null;
    openrouter_pin?: unknown;
    litellm_yaml?: string;
  } | null;
  endpoint_config?: EndpointConfig;
}

type Geo = "any" | "eu" | "us" | "apac";
type Privacy = "any" | "zdr";
type Workload = "coding" | "tooluse" | "rag" | "chat";
type Sec = "any" | "soc2" | "hipaa";

const WORKLOAD_USE_CASE: Record<Workload, string> = {
  // Maps the workbench workload profiles onto the live /v1/recommend
  // use_case profiles (api.py USE_CASE_PROFILES). Tool-use runs on the
  // coding profile (reasoning-friendly); RAG on extraction (schema
  // precision); general chat on support (cost-sensitive, no reasoning).
  coding: "coding",
  tooluse: "coding",
  rag: "extraction",
  chat: "support",
};

const GEO_LABEL: Record<Geo, string> = {
  any: "All regions",
  eu: "EU processing",
  us: "US processing",
  apac: "APAC processing",
};

// Corporate entity (who operates the host) is a separate, verified dimension
// (dossier eu_entity / entity_country). EU processing does not imply EU entity:
// a US company can serve from an EU region (CLOUD Act exposure differs).
type Entity = "any" | "eu";

const ZDR_MODE_LABEL: Record<string, string> = {
  default: "Default ZDR",
  self_serve: "Self-serve ZDR",
  opt_in: "Opt-in ZDR",
  approval_gated: "Approval-gated ZDR",
  none: "No ZDR",
  unclear: "ZDR unclear",
};

function certLabel(d: ProviderCompliance | null): string | null {
  if (!d) return null;
  const c = d.certifications;
  const parts: string[] = [];
  if (c.soc2_type2) parts.push("SOC 2 Type II");
  if (c.iso27001) parts.push("ISO 27001");
  if (c.hipaa_baa) parts.push("HIPAA BAA");
  if (c.hds) parts.push("HDS");
  return parts.length ? parts.join(" · ") : null;
}

function envVarFor(provider: string): string {
  return provider.replace(/[^A-Za-z0-9]/g, "_").toUpperCase() + "_API_KEY";
}

function fmtMoney(n: number, digits = 2): string {
  return "$" + n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export default function WorkbenchPanel({
  dossiers,
  frontierPricePerM,
  initialRows,
}: {
  dossiers: Record<string, ProviderCompliance>;
  frontierPricePerM: number | null;
  initialRows?: RecBatchItem[] | null;
}) {
  const [presetKey, setPresetKey] = useState<string>("coding");
  const [geo, setGeo] = useState<Geo>("any");
  const [entity, setEntity] = useState<Entity>("any");
  const [privacy, setPrivacy] = useState<Privacy>("zdr");
  const [workload, setWorkload] = useState<Workload>("coding");
  const [sec, setSec] = useState<Sec>("any");
  const [volumeM, setVolumeM] = useState<number>(250);

  const [rows, setRows] = useState<Rec[] | null>((initialRows as unknown as Rec[] | null) ?? null);
  const [status, setStatus] = useState<"loading" | "done" | "error">(
    initialRows && initialRows.length ? "done" : "loading"
  );
  const [errMsg, setErrMsg] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [switchTab, setSwitchTab] = useState<"direct" | "openrouter" | "litellm">("direct");
  const [copied, setCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const runQuery = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("loading");
    setErrMsg("");
    // Live contract (api.py RecommendRequest): eu_sovereign + zdr + use_case
    // (+ budget). region/cert constraints arrive with Phase 2.
    const body: Record<string, unknown> = { limit: 10, use_case: WORKLOAD_USE_CASE[workload] };
    if (privacy === "zdr") body.zdr = true;
    if (geo === "eu") body.eu_sovereign = true;
    if (presetKey === "budget") body.budget_max_usd_per_m = 1;
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          data?.error?.message ||
          data?.detail?.error?.message ||
          (typeof data?.detail === "string" ? data.detail : "") ||
          "The recommendation service could not answer that query. Please try again.";
        setErrMsg(msg);
        setRows(null);
        setStatus("error");
        return;
      }
      setRows(data?.recommendations ?? []);
      setStatus("done");
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setErrMsg("Could not reach the recommendation service. Please try again.");
      setRows(null);
      setStatus("error");
    }
  }, [geo, privacy, workload, presetKey]);

  // Pre-loaded on first paint; re-query when a server-side filter changes.
  // Skip the initial fetch entirely if the server already delivered a batch —
  // the first query is answered from SSR cache, no client round-trip needed.
  const serverSeeded = useRef<boolean>(Boolean(initialRows && initialRows.length));
  useEffect(() => {
    if (serverSeeded.current) {
      serverSeeded.current = false;
      return;
    }
    runQuery();
    return () => abortRef.current?.abort();
  }, [runQuery]);

  // Client-side dossier filters (cert always; US/APAC geography). Rows whose
  // host has no audited dossier are excluded from those views instead of
  // being judged on unverified data.
  const filtered = useMemo(() => {
    let list = rows ?? [];
    if (entity === "eu") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        return !!d && d.eu_entity;
      });
    }
    if (geo === "us" || geo === "apac") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        return !!d && d.regions.includes(geo);
      });
    }
    if (sec !== "any") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        if (!d) return false;
        const c = d.certifications;
        return sec === "soc2" ? c.soc2_type2 || c.iso27001 : c.hipaa_baa || c.hds;
      });
    }
    return list.slice(0, 10);
  }, [rows, geo, entity, sec, dossiers]);

  // Keep a valid selection as the filtered set changes
  useEffect(() => {
    if (!filtered.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filtered.some((r) => r.model_id === selectedId)) {
      setSelectedId(filtered[0].model_id);
    }
  }, [filtered, selectedId]);

  const selected = filtered.find((r) => r.model_id === selectedId) ?? filtered[0] ?? null;
  const selectedDossier = selected?.endpoint_config?.provider
    ? dossiers[selected.endpoint_config.provider] ?? null
    : null;
  // Receipt fallback: if the SSR dossier map lacks this host, fall back to the
  // receipt the recommend endpoint attached (human-verified dossiers only).
  const selectedReceipt = selectedDossier?.receipt ?? selected?.receipt ?? null;

  const applyPreset = (key: string) => {
    setPresetKey(key);
    if (key === "eu-zdr") {
      setGeo("eu"); setEntity("any"); setPrivacy("zdr"); setWorkload("coding"); setSec("any");
    } else if (key === "coding") {
      setGeo("any"); setPrivacy("zdr"); setWorkload("coding"); setSec("any");
    } else if (key === "tool-cert") {
      setGeo("any"); setPrivacy("zdr"); setWorkload("tooluse"); setSec("soc2");
    } else if (key === "budget") {
      setGeo("any"); setPrivacy("any"); setWorkload("rag"); setSec("any");
    }
  };

  const manualFilter = (fn: () => void) => {
    setPresetKey("");
    fn();
  };

  const copySnippet = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const parts: string[] = [];
  if (geo !== "any") parts.push(GEO_LABEL[geo]);
  if (privacy === "zdr") parts.push("Verified ZDR");
  if (entity === "eu") parts.push("EU operator entity");
  if (sec !== "any") parts.push("certified hosts");
  const geoSummary = parts.join(", ");

  // ---------- switch recipe snippets (all values from API / dossier data) ----------

  const snippet = useMemo(() => {
    if (!selected) return { code: "", note: "", linkLabel: "", linkHref: "" };
    const ep = selected.endpoint_config;
    const provider = ep?.provider ?? "this host";
    const baseUrl = selected.switch_recipe?.direct_base_url || ep?.base_url || "";
    const nativeModel = selected.switch_recipe?.native_model_id || ep?.model_id_on_provider || selected.model_id;
    const envName = selected.switch_recipe?.env_var || envVarFor(provider);
    const friction = selected.switch_recipe?.onboarding_friction || selectedDossier?.onboarding_friction || "";
    const consoleUrl = selected.switch_recipe?.console_keys_url || selectedDossier?.console_keys_url || "";

    if (switchTab === "direct") {
      const code = baseUrl
        ? `// OpenAI-compatible drop-in (no proxy intermediary)\nconst client = new OpenAI({\n  baseURL: "${baseUrl}",\n  apiKey: process.env.${envName},\n});\n// model: "${nativeModel}"`
        : `// Direct endpoint for ${provider}\n// model: "${nativeModel}"\n// Base URL and key setup: see the provider page.`;
      return {
        code,
        note: friction ? `Direct onboarding: ${friction}.` : `Direct connection to ${provider}.`,
        linkLabel: consoleUrl ? "Open API keys console" : "Provider details",
        linkHref: consoleUrl || `/providers/${encodeURIComponent(provider)}`,
      };
    }
    if (switchTab === "openrouter") {
      const slug = selectedDossier?.openrouter_provider_slug;
      if (slug) {
        const code = `// Zero new signup: pin this exact host via OpenRouter\n{\n  "model": "${selected.model_id}",\n  "provider": {\n    "only": ["${slug}"],\n    "allow_fallbacks": false,\n    "data_collection": "deny"\n  }\n}`;
        return {
          code,
          note: "Zero new account needed. Traffic passes through the OpenRouter proxy.",
          linkLabel: "Compare direct vs proxy",
          linkHref: `/models/${encodeURIComponent(selected.model_id)}`,
        };
      }
      const code = `// ${provider} is not pinned through OpenRouter in the audited dossier.\n// Use the Direct SDK tab or a LiteLLM config to keep this exact host.`;
      return {
        code,
        note: "No verified OpenRouter pin for this host.",
        linkLabel: "Provider details",
        linkHref: `/providers/${encodeURIComponent(provider)}`,
      };
    }
    const code = baseUrl
      ? `# litellm_config.yaml\nmodel_list:\n  - model_name: ${workload}-verified\n    litellm_params:\n      model: openai/${nativeModel}\n      api_base: ${baseUrl}\n      api_key: os.environ/${envName}`
      : `# litellm_config.yaml\nmodel_list:\n  - model_name: ${workload}-verified\n    litellm_params:\n      model: openai/${nativeModel}`;
    return {
      code,
      note: "Drop straight into an existing LiteLLM router or agent harness.",
      linkLabel: consoleUrl ? "Open API keys console" : "Provider details",
      linkHref: consoleUrl || `/providers/${encodeURIComponent(provider)}`,
    };
  }, [selected, selectedDossier, switchTab, workload]);

  // ---------- render ----------

  return (
    <div className="workbench" id="wb-frame">
      {/* Bar 1: presets + monthly volume */}
      <div className="wb-presets">
        <div className="preset-group">
          <span className="preset-caption">Presets</span>
          <button className={`preset-btn${presetKey === "eu-zdr" ? " active" : ""}`} onClick={() => applyPreset("eu-zdr")}>
            Best value coding · EU · ZDR
          </button>
          <button className={`preset-btn${presetKey === "coding" ? " active" : ""}`} onClick={() => applyPreset("coding")}>
            Best Coding Value
          </button>
          <button className={`preset-btn${presetKey === "tool-cert" ? " active" : ""}`} onClick={() => applyPreset("tool-cert")}>
            Tool-Use on Certified Hosts
          </button>
          <button className={`preset-btn${presetKey === "budget" ? " active" : ""}`} onClick={() => applyPreset("budget")}>
            High-Volume under $1/M
          </button>
        </div>
        <div className="spend-wrap">
          <label htmlFor="wb-volume">Monthly token volume</label>
          <select
            id="wb-volume"
            className="spend-select num"
            value={volumeM}
            onChange={(e) => setVolumeM(Number(e.target.value))}
          >
            <option value={50}>50M tokens / mo</option>
            <option value={250}>250M tokens / mo</option>
            <option value={1000}>1B tokens / mo</option>
          </select>
        </div>
      </div>

      {/* Bar 2: the four controls */}
      <div className="wb-controls">
        <div className="ctrl-block">
          <span className="ctrl-label">Processing geography</span>
          <div className="seg" role="group" aria-label="Processing geography">
            {(["any", "eu", "us", "apac"] as Geo[]).map((g) => (
              <button
                key={g}
                className={`seg-btn${geo === g ? " active" : ""}`}
                onClick={() => manualFilter(() => setGeo(g))}
              >
                {g === "any" ? "Any" : g.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="ctrl-block">
          <span className="ctrl-label">Privacy posture</span>
          <div className="seg" role="group" aria-label="Privacy posture">
            <button
              className={`seg-btn${privacy === "any" ? " active" : ""}`}
              onClick={() => manualFilter(() => setPrivacy("any"))}
            >
              Any
            </button>
            <button
              className={`seg-btn${privacy === "zdr" ? " active" : ""}`}
              onClick={() => manualFilter(() => setPrivacy("zdr"))}
            >
              Verified ZDR
            </button>
          </div>
        </div>
        <div className="ctrl-block">
          <label className="ctrl-label" htmlFor="wb-workload">Workload profile</label>
          <select
            id="wb-workload"
            className="ctrl-select"
            value={workload}
            onChange={(e) => manualFilter(() => setWorkload(e.target.value as Workload))}
          >
            <option value="coding">Coding agent</option>
            <option value="tooluse">Tool-use & JSON schema</option>
            <option value="rag">RAG extraction</option>
            <option value="chat">General chat</option>
          </select>
        </div>
        <div className="ctrl-block">
          <span className="ctrl-label">Operator entity</span>
          <div className="seg" role="group" aria-label="Operator entity">
            <button
              className={`seg-btn${entity === "any" ? " active" : ""}`}
              onClick={() => manualFilter(() => setEntity("any"))}
            >
              Any
            </button>
            <button
              className={`seg-btn${entity === "eu" ? " active" : ""}`}
              onClick={() => manualFilter(() => setEntity("eu"))}
            >
              EU entity
            </button>
          </div>
        </div>
        <div className="ctrl-block">
          <label className="ctrl-label" htmlFor="wb-sec">Security requirement</label>
          <select
            id="wb-sec"
            className="ctrl-select"
            value={sec}
            onChange={(e) => setSec(e.target.value as Sec)}
          >
            <option value="any">Any audited host</option>
            <option value="soc2">SOC 2 Type II or ISO 27001</option>
            <option value="hipaa">HIPAA BAA / HDS</option>
          </select>
        </div>
      </div>

      {/* Status line */}
      <div className="wb-status">
        <span>
          {status === "loading"
            ? "Ranking verified endpoints"
            : status === "error"
              ? "Recommendation service unavailable"
              : filtered.length
                ? `Showing ${filtered.length} verified endpoints (${geoSummary}) ranked by task-adjusted cost`
                : entity === "eu"
                  ? "No audited host with an EU operator entity matches. Widen the entity or region filter."
                  : "No verified endpoints match that constraint mix"}
        </span>
        <span>Select any row for the audited DPA receipt and switch snippets</span>
      </div>
      {/* Probe provenance: honest about where measurements originate. */}
      <div className="wb-probe-note">Latency measured by hourly probes from our Dublin (EU) probe host. Your latency varies by region.</div>

      {/* Results table */}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Model &amp; Host</th>
              <th>Privacy, Region &amp; Setup Friction</th>
              <th className="right">Task Pass</th>
              <th className="right" title="Time to first token, measured from our probe host in Dublin (EU). Your latency will differ by region.">TTFT p50<span className="th-note"> (EU)</span></th>
              <th className="right">Effective Cost / 1k Tasks</th>
            </tr>
          </thead>
          <tbody>
            {status === "loading" && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "28px", color: "var(--ink-2)", cursor: "default" }}>
                  Ranking verified endpoints against your constraints
                </td>
              </tr>
            )}
            {status === "error" && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "28px", color: "var(--warn)", cursor: "default" }}>
                  {errMsg}
                </td>
              </tr>
            )}
            {status === "done" && !filtered.length && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "28px", color: "var(--ink-2)", cursor: "default" }}>
                  No audited endpoints match that exact constraint mix. Loosen the region or certification filter.
                </td>
              </tr>
            )}
            {status === "done" &&
              filtered.map((r, idx) => {
                const provider = r.endpoint_config?.provider;
                const dossier = provider ? dossiers[provider] ?? null : null;
                const isSel = selected?.model_id === r.model_id;
                const zdrLabel = dossier
                  ? ZDR_MODE_LABEL[dossier.zdr_mode] ?? dossier.zdr_mode
                  : r.endpoint_config?.zdr_at_this_host
                    ? "ZDR (provider-stated)"
                    : "No ZDR";
                const regionLabel = dossier
                  ? dossier.regions.includes("eu")
                    ? dossier.eu_entity
                      ? "EU processing · EU entity"
                      : `EU processing · ${dossier.entity_country} entity`
                    : dossier.eu_entity
                      ? `EU entity · ${dossier.regions[0]?.toUpperCase() ?? "?"} processing`
                      : `${dossier.regions[0]?.toUpperCase() ?? "?"} processing · ${dossier.entity_country} entity`
                  : "Region unverified";
                const friction = dossier?.onboarding_friction || null;
                const cert = certLabel(dossier);
                const monthly = r.blended_price_per_m * volumeM;
                const savings =
                  frontierPricePerM != null && frontierPricePerM > r.blended_price_per_m
                    ? (frontierPricePerM - r.blended_price_per_m) * volumeM
                    : null;
                return (
                  <tr
                    key={r.model_id}
                    className={isSel ? "selected" : ""}
                    onClick={() => setSelectedId(r.model_id)}
                  >
                    <td className="rank-cell num">{idx + 1}</td>
                    <td>
                      <span className="ep-model">{r.name}</span>
                      <span className="ep-host">
                        {provider ?? "Host pending"}{cert ? ` · ${cert}` : ""}
                      </span>
                    </td>
                    <td>
                      <div className="tag-row">
                        <span className={`tag ${dossier ? (dossier.zdr_mode === "none" || dossier.zdr_mode === "unclear" ? "tag-warn" : "tag-ok") : "tag-warn"}`}>
                          {zdrLabel}
                        </span>
                        <span className="tag">{regionLabel}</span>
                        {friction && <span className="tag">{friction}</span>}
                      </div>
                    </td>
                    <td className="right">
                      {typeof r.pass_rate === "number" ? (
                        <span className="num" style={{ fontWeight: 600, color: "var(--ink)" }}>
                          {r.pass_rate.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="pending-cell">evals pending</span>
                      )}
                    </td>
                    <td className="right">
                      {typeof r.ttft_p50_ms === "number" ? (
                        <span className="num" style={{ color: "var(--ink-2)" }}>{Math.round(r.ttft_p50_ms)}ms</span>
                      ) : dossier?.telemetry_7d?.avg_ttft_ms != null ? (
                        <span className="num" style={{ color: "var(--ink-2)" }}>
                          {Math.round(dossier.telemetry_7d.avg_ttft_ms)}ms
                        </span>
                      ) : (
                        <span className="pending-cell">probe pending</span>
                      )}
                    </td>
                    <td className="right">
                      {typeof r.effective_cost_per_1k_tasks_usd === "number" ? (
                        <div className="cost-main num">{fmtMoney(r.effective_cost_per_1k_tasks_usd)}</div>
                      ) : (
                        <div className="pending-cell">ECT pending</div>
                      )}
                      <div className="cost-sub num">
                        {fmtMoney(r.blended_price_per_m)}/M blended · ≈ {fmtMoney(monthly, 0)}/mo at {volumeM}M tokens
                      </div>
                      {savings != null && savings > 150 && (
                        <div className="savings-line num">Saves ~{fmtMoney(savings, 0)}/mo vs frontier median</div>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      {/* Drawer: audited DPA receipt + zero-friction switch recipe */}
      <div className="wb-drawer">
        <div className="drawer-col">
          <div className="drawer-head">
            <span className="drawer-title">
              {selected ? `${selected.name} on ${selected.endpoint_config?.provider ?? "verified host"}` : "Audited DPA Receipt"}
            </span>
            <span className="drawer-meta num">
              {selectedReceipt?.verified_at
                ? `DPA audited ${new Date(selectedReceipt.verified_at).toISOString().slice(0, 10)}`
                : "Audit date pending"}
            </span>
          </div>
          {selected && selectedDossier ? (
            <>
              <p className="clause-text">&ldquo;{selectedDossier.receipt.exact_clause_quote}&rdquo;</p>
              {selectedDossier.receipt.zdr_exceptions && (
                <p className="clause-text" style={{ fontSize: "12.5px" }}>
                  Exceptions: {selectedDossier.receipt.zdr_exceptions}
                </p>
              )}
              <div className="receipt-kv">
                <div className="kv-item">
                  <span className="kv-k">Primary Source</span>
                  {selectedDossier.receipt.source_urls[0] ? (
                    <a
                      className="kv-v mono"
                      style={{ fontSize: "12px", color: "var(--accent)", overflowWrap: "anywhere" }}
                      href={selectedDossier.receipt.source_urls[0]}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {selectedDossier.receipt.source_urls[0].replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    <span className="kv-v">Source pending</span>
                  )}
                </div>
                <div className="kv-item">
                  <span className="kv-k">Intermediary Chain</span>
                  <span className="kv-v">{selectedDossier.intermediary_chain}</span>
                </div>
                <div className="kv-item">
                  <span className="kv-k">7-Day Fidelity Canary</span>
                  {selectedDossier.telemetry_7d?.success_rate != null ? (
                    <span className="kv-v num">{selectedDossier.telemetry_7d.success_rate.toFixed(1)}% probe success</span>
                  ) : (
                    <span className="kv-v">canary pending</span>
                  )}
                </div>
                <div className="kv-item">
                  <span className="kv-k">Onboarding Friction</span>
                  <span className="kv-v">{selectedDossier.onboarding_friction}</span>
                </div>
              </div>
            </>
          ) : selected && selectedReceipt ? (
            <>
              <p className="clause-text">&ldquo;{selectedReceipt.exact_clause_quote}&rdquo;</p>
              {selectedReceipt.zdr_exceptions && (
                <p className="clause-text" style={{ fontSize: "12.5px" }}>
                  Exceptions: {selectedReceipt.zdr_exceptions}
                </p>
              )}
              <div className="receipt-kv">
                <div className="kv-item">
                  <span className="kv-k">Primary Source</span>
                  {selectedReceipt.source_urls?.[0] ? (
                    <a
                      className="kv-v mono"
                      style={{ fontSize: "12px", color: "var(--accent)", overflowWrap: "anywhere" }}
                      href={selectedReceipt.source_urls[0]}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {selectedReceipt.source_urls[0].replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    <span className="kv-v">Source pending</span>
                  )}
                </div>
                <div className="kv-item">
                  <span className="kv-k">Intermediary Chain</span>
                  <span className="kv-v">{selected.receipt?.intermediary_chain ?? "direct"}</span>
                </div>
                <div className="kv-item">
                  <span className="kv-k">Onboarding Friction</span>
                  <span className="kv-v">{selected.switch_recipe?.onboarding_friction || "See provider page"}</span>
                </div>
              </div>
            </>
          ) : selected ? (
            <p className="clause-text">
              No audited compliance dossier for {selected.endpoint_config?.provider ?? "this host"} yet. Audited dossiers with
              exact clause quotes cover Tier 1 hosts; this row is ranked on verified pricing
              {typeof selected.aa_index_score === "number" ? " and the AA intelligence reference" : ""}.
            </p>
          ) : (
            <p className="clause-text">Select a ranked row to open its DPA receipt.</p>
          )}
          {selected?.why && (
            <p className="clause-text" style={{ fontSize: "12.5px", borderTop: "1px solid var(--border)", paddingTop: "10px" }}>
              Why this rank: {selected.why}
            </p>
          )}
        </div>

        <div className="drawer-col">
          <div className="switch-tabs">
            <div className="s-tab-group">
              <button className={`s-tab${switchTab === "direct" ? " active" : ""}`} onClick={() => setSwitchTab("direct")}>
                Direct SDK (2 lines)
              </button>
              <button className={`s-tab${switchTab === "openrouter" ? " active" : ""}`} onClick={() => setSwitchTab("openrouter")}>
                Pin via OpenRouter
              </button>
              <button className={`s-tab${switchTab === "litellm" ? " active" : ""}`} onClick={() => setSwitchTab("litellm")}>
                LiteLLM Config
              </button>
            </div>
            <button
              className="btn btn-secondary"
              style={{ height: "30px", padding: "0 10px", fontSize: "12.5px" }}
              onClick={() => copySnippet(snippet.code)}
              disabled={!selected}
            >
              {copied ? "Copied" : "Copy snippet"}
            </button>
          </div>
          <pre className="code-box mono">{snippet.code || "Select a ranked row to generate its switch snippet."}</pre>
          <div className="switch-note">
            <span>{snippet.note}</span>
            {snippet.linkLabel && (
              <Link href={snippet.linkHref} className="setup-link">
                {snippet.linkLabel} -&gt;
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
