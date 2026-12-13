"use client";

// Recommender Workbench v5 (design locked by Des, 9 Dec 2026).
// Port of mockups/homepage-workbench-v5-final.html.
//
// Structure (top to bottom):
//   1. Preset strip: 4 intent presets (Best Value default / Speed / Privacy / Security)
//   2. Single toolbar: model search (host-compare mode), use-case select,
//      quick toggles (ZDR / EU / Direct), collapsible Filters tray
//   3. Status strip + quick host-compare links
//   4. Gate-transparency callout (amber: gates hid higher-AA models)
//   5. Results table with sortable columns + inline accordion drawer
//      (Row 1 expanded by default; model/host are real next/link navigations)
//   6. Footer provenance note
//
// Honesty rules (handoff section 1.10): NO sample/placeholder telemetry.
// ttft_p50_ms / uptime_7d_pct null => render "pending". Prompt-injection
// evals are "roadmap", never a number.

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
  pass_rate?: number | null;
  ttft_p50_ms?: number | null;
  uptime_7d_pct?: number | null;
  host_count?: number | null;
  effective_cost_per_1k_tasks_usd?: number | null;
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

// Toolbar search: lightweight model catalogue passed from the server page.
export interface WorkbenchModel {
  model_id: string;
  name: string;
  tier: string | null;
  aa_index_score: number | null;
  context_length: number | null;
  host_count?: number | null;
}

type SortMode = "production" | "capability" | "ttft" | "uptime" | "price";
type ZdrMode = "any" | "all_zdr" | "default_only";
type GeoMode = "any" | "eu" | "eu_entity" | "us";
type UseCase = "coding" | "tooluse" | "rag" | "research" | "support";
type SwitchTab = "direct" | "openrouter" | "litellm";

// Workbench use-case label -> live api.py USE_CASE_PROFILES key
const USE_CASE_API: Record<UseCase, string> = {
  coding: "coding",
  tooluse: "coding", // tool-use runs on the coding profile (reasoning-friendly)
  rag: "extraction", // RAG on extraction (schema precision)
  research: "research",
  support: "support",
};

const USE_CASE_LABEL: Record<UseCase, string> = {
  coding: "Coding Agent",
  tooluse: "Tool-Use & JSON",
  rag: "RAG & Extraction",
  research: "Research & Synthesis",
  support: "High-Volume Support",
};

// Default AA floor per use case (mockup USE_CASES). The coding floor 30 keeps
// DeepSeek V4.1 Flash (AA 32) eligible; do not raise above 30 (capability-floor
// warning in ii-workbench-frontend skill).
const USE_CASE_DEFAULT_AA: Record<UseCase, number> = {
  coding: 30,
  tooluse: 30,
  rag: 25,
  research: 45,
  support: 25,
};

// Prefer-reasoning flag per use case (mirrors USE_CASE_PROFILES)
const USE_CASE_PREFER_REASONING: Record<UseCase, boolean> = {
  coding: true,
  tooluse: false,
  rag: false,
  research: true,
  support: false,
};

const PRESET_EXPLAIN: Record<string, string> = {
  value: "Wide posture (no ZDR lock) · AA 30+ floor · ranked by capability, speed & price",
  speed: "Sorted by lowest measured EU TTFT + uptime · priced for 1B tokens/mo scale",
  privacy: "Default ZDR only + EU processing · audited DPA quotes, zero retention",
  security: "Direct to GPU (0 router hops) + SOC 2 Type II / ISO 27001 / HIPAA certified hosts",
};

const SORT_DESC: Record<SortMode, string> = {
  production: "capability, speed & price",
  capability: "AA Intelligence score",
  ttft: "lowest EU TTFT",
  uptime: "highest 7d uptime",
  price: "lowest blended price",
};

const ZDR_MODE_LABEL: Record<string, string> = {
  default: "Default ZDR",
  self_serve: "Self-serve ZDR",
  opt_in: "Opt-in ZDR",
  approval_gated: "Approval ZDR",
  none: "No default ZDR",
  unclear: "ZDR unclear",
};

function envVarFor(provider: string): string {
  return provider.replace(/[^A-Za-z0-9]/g, "_").toUpperCase() + "_API_KEY";
}

function fmtMoney(n: number, digits = 2): string {
  return "$" + n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function certList(d: ProviderCompliance): string[] {
  const c = d.certifications;
  const parts: string[] = [];
  if (c.soc2_type2) parts.push("SOC 2 Type II");
  if (c.iso27001) parts.push("ISO 27001");
  if (c.hipaa_baa) parts.push("HIPAA BAA");
  if (c.hds) parts.push("HDS");
  return parts;
}

function regionTagLabel(d: ProviderCompliance | null): string {
  if (!d) return "Region unverified";
  const r = d.regions;
  const hasEu = r.includes("eu");
  const hasUs = r.includes("us");
  const label = hasEu && hasUs ? "EU & US regions" : hasEu ? "EU" : hasUs ? "US" : r[0] ? r[0].toUpperCase() : "?";
  return `${label} · ${d.entity_country}`;
}

// Live hop count for a row: the dossier's intermediary_chain ('direct' = 0
// hops; 'router'/'hyperscaler'/anything else = at least one intermediary).
function hopCount(d: ProviderCompliance | null, r: Rec): number | null {
  const chain = d?.intermediary_chain ?? (r.receipt?.intermediary_chain || "").toLowerCase();
  if (!chain) return null;
  return chain === "direct" ? 0 : 1;
}

export default function WorkbenchPanel({
  dossiers,
  modelCatalog,
  initialRows,
}: {
  dossiers: Record<string, ProviderCompliance>;
  modelCatalog: WorkbenchModel[];
  initialRows?: RecBatchItem[] | null;
}) {
  // ---------- state (mirrors mockup `state`) ----------
  const [presetKey, setPresetKey] = useState<string>("value");
  const [compareModel, setCompareModel] = useState<WorkbenchModel | null>(null);
  const [useCase, setUseCase] = useState<UseCase>("coding");
  const [zdr, setZdr] = useState<ZdrMode>("any");
  const [geo, setGeo] = useState<GeoMode>("any");
  const [directOnly, setDirectOnly] = useState(true);
  const [certified, setCertified] = useState(false);
  const [uptime90, setUptime90] = useState(false);
  // Max measured TTFT p50 (ms): null = any. Filters only rows with a live
  // measurement; hosts still probing are excluded while this filter is active.
  const [maxTtft, setMaxTtft] = useState<number | null>(null);
  const [aaMin, setAaMin] = useState<number>(30);
  const [volumeM, setVolumeM] = useState<number>(250);
  const [sort, setSort] = useState<SortMode>("production");
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const [rows, setRows] = useState<Rec[] | null>((initialRows as unknown as Rec[] | null) ?? null);
  const [status, setStatus] = useState<"loading" | "done" | "error">(
    initialRows && initialRows.length ? "done" : "loading"
  );
  const [errMsg, setErrMsg] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  // ---------- query ----------
  const runQuery = useCallback(
    async (bodyOverride?: Record<string, unknown>) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setStatus("loading");
      setErrMsg("");
      // Live contract (api.py RecommendRequest). Wide posture: NO zdr lock.
      // Must stay in sync with getRecommendBatch's SSR prefetch body.
      const body: Record<string, unknown> = {
        limit: 10,
        use_case: USE_CASE_API[useCase],
        aa_min: aaMin,
        sort: sort === "production" ? "production" : sort,
      };
      if (zdr !== "any") body.zdr = true;
      if (geo === "eu" || geo === "eu_entity") body.eu_sovereign = true;
      if (bodyOverride) Object.assign(body, bodyOverride);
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
    },
    [useCase, aaMin, sort, zdr, geo]
  );

  // Pre-loaded on first paint (SSR batch); re-query when a server-side filter
  // changes. Skip the initial fetch entirely if the server already delivered
  // a batch — the first query is answered from SSR cache.
  const serverSeeded = useRef<boolean>(Boolean(initialRows && initialRows.length));
  useEffect(() => {
    if (serverSeeded.current) {
      serverSeeded.current = false;
      return;
    }
    runQuery();
    return () => abortRef.current?.abort();
  }, [runQuery]);

  // Close the search menu on outside click
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);

  // ---------- client-side gates (dossier-driven) ----------
  // Server-side the API answers zdr/eu_sovereign/aa_min/sort. The remaining
  // v5 gates run client-side against the audited dossiers:
  //   - zdr strictness (default_only vs all_zdr vs any)
  //   - geo mode (eu region / eu entity / us)
  //   - direct-only (0 hops from intermediary_chain)
  //   - certified (SOC 2 / ISO / HIPAA / HDS)
  //   - uptime 90%+ (live uptime_7d_pct when present)
  const filtered = useMemo(() => {
    let list = rows ?? [];
    // quick ZDR chip downgrades default_only -> all_zdr for rows where the
    // host has any ZDR posture; strict default_only needs the dossier.
    if (zdr === "default_only") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        const mode = d?.zdr_mode ?? (r.receipt?.zdr_mode || undefined);
        return mode === "default";
      });
    } else if (zdr === "all_zdr") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        const mode = d?.zdr_mode ?? (r.receipt?.zdr_mode || undefined);
        return mode !== undefined ? mode !== "none" : r.endpoint_config?.zdr_at_this_host === true;
      });
    }
    if (geo === "eu") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        return !!d && d.regions.includes("eu");
      });
    } else if (geo === "eu_entity") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        return !!d && d.eu_entity;
      });
    } else if (geo === "us") {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        return !!d && d.regions.includes("us");
      });
    }
    if (directOnly) {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        const hops = hopCount(d ?? null, r);
        return hops === null ? true : hops === 0; // unverified chain stays visible
      });
    }
    if (maxTtft !== null) {
      list = list.filter(
        (r) => typeof r.ttft_p50_ms === "number" && r.ttft_p50_ms <= maxTtft
      );
    }
    if (certified) {
      list = list.filter((r) => {
        const d = r.endpoint_config?.provider ? dossiers[r.endpoint_config.provider] : undefined;
        return !!d && certList(d).length > 0;
      });
    }
    if (uptime90) {
      list = list.filter((r) => typeof r.uptime_7d_pct === "number" && r.uptime_7d_pct >= 90);
    }
    return list.slice(0, 10);
  }, [rows, zdr, geo, directOnly, maxTtft, certified, uptime90, dossiers]);

  // Host-compare list (all recommend rows for the selected model, gate-filtered)
  const compareList = useMemo(() => {
    if (!compareModel) return [];
    return (rows ?? []).filter((r) => r.model_id === compareModel.model_id);
  }, [rows, compareModel]);

  // ---------- shareable state (wb_model URL param, Dec 12 2026) ----------
  // Deep link contract: /?wb_model=<canonical model id> opens the workbench
  // straight into host-compare mode for that model. "Copy link" writes the
  // same param so any good answer is shareable. Read client-side only (the
  // component is "use client" but prerendered: window access stays inside
  // effects/handlers).
  const urlSync = useCallback(
    (modelId: string | null) => {
      try {
        const u = new URL(window.location.href);
        if (modelId) u.searchParams.set("wb_model", modelId);
        else u.searchParams.delete("wb_model");
        window.history.replaceState(null, "", u.toString());
      } catch {
        // no window/history (SSR or privacy mode): skip silently
      }
    },
    []
  );

  // Enter compare mode from a deep link once on mount (and only if the model
  // exists in the catalog; unknown ids fall back to the normal view).
  // Dec 13 2026: with NO wb_model param, the DEFAULT view is host-compare for
  // DeepSeek V4.1 Flash 1017 — must match getRecommendBatch's SSR prefetch
  // body (web/src/lib/api.ts) so first paint shows these rows without a fetch.
  const DEFAULT_MODEL_ID = "deepseek/deepseek-v4.1-flash-1017";
  const deepLinkApplied = useRef(false);
  useEffect(() => {
    if (deepLinkApplied.current) return;
    deepLinkApplied.current = true;
    try {
      const wbModel = new URLSearchParams(window.location.search).get("wb_model") || DEFAULT_MODEL_ID;
      if (!wbModel) return;
      const m = modelCatalog.find((x) => x.model_id === wbModel);
      if (m) {
        // selectModelCompare logic, inlined (function declared below via const
        // arrow: not hoisted into this effect safely)
        setCompareModel(m);
        setPresetKey("");
        setExpandedId(null);
        setSearchTerm(m.name);
        setDirectOnly(false);
        setMaxTtft(null);
        // Rows for the default model arrive via the SSR prefetch batch (server
        // seeded), so no extra fetch here for the default path. Deep links to
        // OTHER models still need their own query below.
        if (wbModel !== DEFAULT_MODEL_ID) {
          // fetch the model's own host rows (server prefetch batch is the default
          // model's top-20 and won't contain the deep-linked model's hosts).
          // aa_min: 0 — compare mode must not apply the preset capability floor,
          // or a model below the floor (e.g. GLM 5.3 Flash AA 28 vs floor 30)
          // returns zero rows and the compare view shows nothing.
          runQuery({ model_id: wbModel, limit: 20, aa_min: 0, use_case: null });
        }
      }
    } catch {
      // no window (prerender): skip
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list: Rec[] = compareModel ? compareList : filtered;

  // Row 1 expanded by default; keep a valid selection as the list changes
  useEffect(() => {
    if (!list.length) {
      setExpandedId(null);
      return;
    }
    if (!expandedId || !list.some((r) => rowKey(r) === expandedId)) {
      setExpandedId(rowKey(list[0]));
    }
  }, [list, expandedId]);

  const selected = list.find((r) => rowKey(r) === expandedId) ?? null;

  // ---------- gate-transparency callout ----------
  const callout = useMemo(() => {
    if (compareModel) return null;
    const active = zdr !== "any" || geo !== "any" || uptime90 || certified;
    if (!active || !list.length) return null;
    const topVisibleAa = Math.max(...list.map((r) => r.aa_index_score ?? 0), 0);
    const hiddenStronger = (rows ?? []).filter(
      (r) => (r.aa_index_score ?? 0) > topVisibleAa && !list.some((v) => v.model_id === r.model_id)
    );
    if (!hiddenStronger.length) return null;
    const maxHidden = Math.max(...hiddenStronger.map((r) => r.aa_index_score ?? 0));
    return { count: hiddenStronger.length, maxHidden };
  }, [list, rows, zdr, geo, uptime90, certified, compareModel]);

  // ---------- preset application ----------
  const applyPreset = (key: string) => {
    setPresetKey(key);
    setCompareModel(null);
    setSearchTerm("");
    setExpandedId(null);
    if (key === "value") {
      setZdr("any"); setGeo("any"); setDirectOnly(true); setCertified(false); setUptime90(false); setMaxTtft(null);
      setSort("production"); setAaMin(USE_CASE_DEFAULT_AA[useCase]); setVolumeM(250);
    } else if (key === "speed") {
      setZdr("any"); setGeo("any"); setDirectOnly(true); setCertified(false); setUptime90(false); setMaxTtft(null);
      setSort("ttft"); setAaMin(25); setVolumeM(1000);
    } else if (key === "privacy") {
      setZdr("default_only"); setGeo("eu"); setDirectOnly(true); setCertified(false); setUptime90(false); setMaxTtft(null);
      setSort("production"); setAaMin(25); setVolumeM(250);
    } else if (key === "security") {
      setZdr("any"); setGeo("any"); setDirectOnly(true); setCertified(true); setUptime90(false); setMaxTtft(null);
      setSort("capability"); setAaMin(25); setVolumeM(250);
    }
  };

  const manualFilter = (fn: () => void) => {
    setPresetKey("");
    fn();
  };

  // ---------- search menu ----------
  const searchMatches = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return modelCatalog
      .filter((m) => !term || m.name.toLowerCase().includes(term) || m.model_id.toLowerCase().includes(term))
      .sort((a, b) => (b.host_count ?? 0) - (a.host_count ?? 0) || (b.aa_index_score ?? 0) - (a.aa_index_score ?? 0))
      .slice(0, 7);
  }, [searchTerm, modelCatalog]);

  const selectModelCompare = (m: WorkbenchModel) => {
    setCompareModel(m);
    setPresetKey("");
    setExpandedId(null);
    setSearchTerm(m.name);
    setSearchOpen(false);
    // compare mode widens gates: show every host for this model
    setDirectOnly(false);
    setMaxTtft(null);
    // compare mode widens gates: show every host for this model.
    // aa_min: 0 + no use_case: the preset capability floor (e.g. AA 30+ for
    // coding) must not hide the model being compared (GLM 5.3 Flash is AA 28).
    runQuery({ model_id: m.model_id, limit: 20, aa_min: 0, use_case: null });
    urlSync(m.model_id);
  };

  const clearModelCompare = () => {
    setCompareModel(null);
    setSearchTerm("");
    setSearchOpen(false);
    setExpandedId(null);
    applyPreset("value");
    urlSync(null);
    // Force a clean re-query: if the preset didn't change any runQuery dep,
    // the effect won't refire and rows would stay on the model's host rows.
    runQuery();
  };

  // ---------- advanced-filter badge count ----------
  let advCount = 0;
  if (zdr === "default_only") advCount++;
  if (geo === "eu_entity" || geo === "us") advCount++;
  if (certified) advCount++;
  if (uptime90) advCount++;
  if (maxTtft !== null) advCount++;

  const presetExplain = compareModel
    ? "Host comparison mode: every audited host for this model side by side"
    : presetKey
      ? PRESET_EXPLAIN[presetKey]
      : "Custom filter mix";

  const isCompare = Boolean(compareModel);
  const volLabel = volumeM >= 1000 ? "1B" : `${volumeM}M`;

  return (
    <div className="workbench" id="wb-frame">
      {/* Compact overline strip: names the tool for first-time visitors */}
      <div className="wb-overline">
        <span className="wb-overline-label">Recommendation Workbench</span>
      </div>
      {/* 1. FOUR INTENT PRESETS */}
      <div className="wb-presets">
        <div className="preset-group" role="group" aria-label="Presets">
          <span className="preset-label">Presets</span>
          <button className={`preset-pill${presetKey === "value" ? " active" : ""}`} onClick={() => applyPreset("value")}>
            Best Value <span className="preset-sub">AA &rarr; Speed &rarr; Price</span>
          </button>
          <button className={`preset-pill${presetKey === "speed" ? " active" : ""}`} onClick={() => applyPreset("speed")}>
            Speed &amp; High Volume <span className="preset-sub">TTFT + Uptime</span>
          </button>
          <button className={`preset-pill${presetKey === "privacy" ? " active" : ""}`} onClick={() => applyPreset("privacy")}>
            Privacy &amp; EU Residency <span className="preset-sub">ZDR + Location</span>
          </button>
          <button className={`preset-pill${presetKey === "security" ? " active" : ""}`} onClick={() => applyPreset("security")}>
            Security &amp; 0-Hop Direct <span className="preset-sub">Certs + Direct GPU</span>
          </button>
        </div>
        <span className="preset-explain">{presetExplain}</span>
      </div>

      {/* 2. SINGLE ACTION TOOLBAR */}
      <div className="wb-toolbar">
        <div className="search-wrap" ref={searchWrapRef}>
          <svg className="search-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="7" cy="7" r="4.8" />
            <path d="M10.8 10.8L14 14" strokeLinecap="round" />
          </svg>
          <input
            className="search-input"
            type="text"
            autoComplete="off"
            placeholder="Compare hosts for a model (e.g. DeepSeek V4.1, Claude Sonnet 5.5, GLM 5.3)..."
            value={searchTerm}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setSearchOpen(true);
              if (!e.target.value.trim() && compareModel) {
                setCompareModel(null);
                setExpandedId(null);
              }
            }}
          />
          {(searchTerm || compareModel) && (
            <button className="search-clear show" title="Clear model comparison" onClick={clearModelCompare}>
              &times;
            </button>
          )}
          {searchOpen && (
            <div className="search-menu open">
              <div className="search-menu-head">
                {searchMatches.length
                  ? searchTerm.trim()
                    ? `Matching models (${searchMatches.length})`
                    : "Pick a model to compare every audited host side by side"
                  : "No matching models"}
              </div>
              {searchMatches.map((m) => (
                <button key={m.model_id} className="search-item" onClick={() => selectModelCompare(m)}>
                  <div>
                    <div className="si-name">{m.name}</div>
                    <div className="si-meta num">
                      AA {m.aa_index_score ?? "n/a"} · {m.tier ?? "?"} ·{" "}
                      {m.context_length && m.context_length >= 1_000_000
                        ? "1M"
                        : m.context_length
                          ? `${Math.round(m.context_length / 1000)}k`
                          : "?"}{" "}
                      ctx
                    </div>
                  </div>
                  <span className="si-hosts num">
                    {m.host_count ?? "?"} host{(m.host_count ?? 0) === 1 ? "" : "s"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="tb-divider" />

        <button
          className={`tb-chip${zdr !== "any" ? " active" : ""}`}
          onClick={() => manualFilter(() => setZdr(zdr === "any" ? "all_zdr" : "any"))}
        >
          <span className="chip-dot" />
          {zdr === "default_only" ? "Default ZDR" : "ZDR"}
        </button>
        <button
          className={`tb-chip${geo === "eu" || geo === "eu_entity" ? " active" : ""}`}
          onClick={() => manualFilter(() => setGeo(geo === "any" ? "eu" : "any"))}
        >
          <span className="chip-dot" />
          {geo === "eu_entity" ? "EU Entity" : "EU"}
        </button>
        <button className={`tb-chip${directOnly ? " active" : ""}`} onClick={() => manualFilter(() => setDirectOnly(!directOnly))}>
          <span className="chip-dot" />
          Direct (0 hops)
        </button>

        <button className={`more-btn${advCount > 0 ? " has-active" : ""}`} onClick={() => setMoreOpen(!moreOpen)}>
          Filters {advCount > 0 && <span className="more-count">{advCount}</span>} &#9662;
        </button>
      </div>

      {/* 3. COLLAPSIBLE ADVANCED FILTERS (closed by default) */}
      {moreOpen && (
        <div className="more-tray open">
          <div className="tray-group">
            <div className="ctrl-block">
              <span className="ctrl-label">ZDR strictness</span>
              <div className="seg">
                {(["any", "all_zdr", "default_only"] as ZdrMode[]).map((m) => (
                  <button key={m} className={`seg-btn${zdr === m ? " active" : ""}`} onClick={() => manualFilter(() => setZdr(m))}>
                    {m === "any" ? "Any" : m === "all_zdr" ? "All ZDR" : "Default ZDR only"}
                  </button>
                ))}
              </div>
            </div>
            <div className="ctrl-block">
              <span className="ctrl-label">Geography</span>
              <div className="seg">
                {(["any", "eu", "eu_entity", "us"] as GeoMode[]).map((g) => (
                  <button key={g} className={`seg-btn${geo === g ? " active" : ""}`} onClick={() => manualFilter(() => setGeo(g))}>
                    {g === "any" ? "Any" : g === "eu" ? "EU Region" : g === "eu_entity" ? "EU Entity" : "US"}
                  </button>
                ))}
              </div>
            </div>
            <div className="ctrl-block">
              <span className="ctrl-label">Compliance &amp; SLA</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className={`tb-chip${certified ? " active" : ""}`} style={{ height: 32 }} onClick={() => manualFilter(() => setCertified(!certified))}>
                  <span className="chip-dot" />
                  SOC 2 / ISO
                </button>
                <button className={`tb-chip${uptime90 ? " active" : ""}`} style={{ height: 32 }} onClick={() => manualFilter(() => setUptime90(!uptime90))}>
                  <span className="chip-dot" />
                  90%+ Uptime
                </button>
              </div>
            </div>
            <div className="ctrl-block">
              <span className="ctrl-label">TTFT &amp; Hops</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <select
                  aria-label="Max measured latency"
                  className="small-select num"
                  style={{ height: 32 }}
                  value={maxTtft === null ? "" : String(maxTtft)}
                  onChange={(e) => manualFilter(() => setMaxTtft(e.target.value === "" ? null : Number(e.target.value)))}
                >
                  <option value="">Any latency</option>
                  <option value={500}>TTFT &le; 500ms</option>
                  <option value={1000}>TTFT &le; 1s</option>
                  <option value={2000}>TTFT &le; 2s</option>
                </select>
                <button
                  className={`tb-chip${directOnly ? " active" : ""}`}
                  style={{ height: 32 }}
                  onClick={() => manualFilter(() => setDirectOnly(!directOnly))}
                >
                  <span className="chip-dot" />
                  0 hops direct
                </button>
              </div>
              <div className="ctrl-hint">
                {maxTtft !== null
                  ? "Measured hosts only; still-probing endpoints are hidden while active."
                  : "Measured TTFT p50 (7d probe). Chain per audited dossier."}
              </div>
            </div>
            <div className="ctrl-block">
              <label className="ctrl-label" htmlFor="wb-usecase">
                Use case
              </label>
              <select
                id="wb-usecase"
                className="small-select"
                value={useCase}
                onChange={(e) => {
                  const uc = e.target.value as UseCase;
                  setUseCase(uc);
                  if (presetKey === "value" || presetKey === "") setAaMin(USE_CASE_DEFAULT_AA[uc]);
                  setExpandedId(null);
                  // Choosing a use case is an all-models ranking intent: leave
                  // host-compare mode (default DeepSeek view or a deep link)
                  // and show the ranked list for this use case.
                  if (compareModel) {
                    setCompareModel(null);
                    setSearchTerm("");
                    urlSync(null);
                    runQuery();
                  }
                }}
              >
                <option value="coding">Coding Agent</option>
                <option value="tooluse">Tool-Use &amp; JSON</option>
                <option value="rag">RAG &amp; Extraction</option>
                <option value="research">Research &amp; Synthesis</option>
                <option value="support">High-Volume Support</option>
              </select>
            </div>
            <div className="ctrl-block">
              <label className="ctrl-label" htmlFor="wb-aa">
                Min capability
              </label>
              <select
                id="wb-aa"
                className="small-select"
                value={aaMin}
                onChange={(e) => manualFilter(() => setAaMin(Number(e.target.value)))}
              >
                <option value={0}>Any AA</option>
                <option value={25}>AA 25+</option>
                <option value={30}>AA 30+ (incl. DeepSeek V4.1)</option>
                <option value={40}>AA 40+ (Strong)</option>
                <option value={50}>AA 50+ (Frontier)</option>
              </select>
            </div>
            <div className="ctrl-block">
              <label className="ctrl-label" htmlFor="wb-vol">
                Monthly volume
              </label>
              <select id="wb-vol" className="small-select num" value={volumeM} onChange={(e) => setVolumeM(Number(e.target.value))}>
                <option value={50}>50M / mo</option>
                <option value={250}>250M / mo</option>
                <option value={1000}>1B / mo</option>
              </select>
            </div>
          </div>
          <button className="reset-link" onClick={() => applyPreset("value")}>
            Reset all
          </button>
        </div>
      )}

      {/* 4. STATUS + QUICK HOST-COMPARE STRIP */}
      <div className="wb-status">
        {isCompare ? (
          <>
            <div className="status-left">
              <span className="status-strong">
                Comparing {list.length} audited host{list.length === 1 ? "" : "s"} for {compareModel?.name}
              </span>
              <span>·</span>
              <span className="num">
                AA {compareModel?.aa_index_score ?? "?"} ({compareModel?.tier ?? "?"}) ·{" "}
                {compareModel?.context_length && compareModel.context_length >= 1_000_000
                  ? "1M"
                  : compareModel?.context_length
                    ? `${Math.round(compareModel.context_length / 1000)}k`
                    : "?"}{" "}
                context
              </span>
            </div>
            <CopyCompareLink compareModel={compareModel} />
            <button className="back-btn" onClick={clearModelCompare}>
              &larr; Back to all models
            </button>
          </>
        ) : (
          <>
            <div className="status-left">
              <span className="status-strong">
                {status === "loading"
                  ? "Ranking verified endpoints"
                  : `Showing ${list.length} verified endpoint${list.length === 1 ? "" : "s"}`}
              </span>
              {status === "done" && (
                <span>
                  for {USE_CASE_LABEL[useCase]} · sorted by {SORT_DESC[sort]}
                </span>
              )}
            </div>
            {status === "done" && (
              <div className="quick-compare">
                <span>Compare hosts:</span>
                {modelCatalog
                  .filter((m) =>
                    ["deepseek/deepseek-v4.1-flash-1017", "deepseek/deepseek-v4.1-flash", "anthropic/claude-sonnet-5.5", "z-ai/glm-5.3-flash"].includes(
                      m.model_id
                    )
                  )
                  .slice(0, 3)
                  .map((m, i) => (
                    <span key={m.model_id} style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                      {i > 0 && <span>·</span>}
                      <button className="qc-link" onClick={() => selectModelCompare(m)}>
                        {m.name.replace(/^[^:]+:\s*/, "")}
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* 5. GATE TRANSPARENCY CALLOUT */}
      {callout && (
        <div className="gate-callout show">
          <span>
            <strong>
              {callout.count} higher-capability model{callout.count === 1 ? "" : "s"}
            </strong>{" "}
            (up to AA {callout.maxHidden}) hidden by your active gates.
          </span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {zdr === "default_only" && (
              <button className="callout-btn" onClick={() => manualFilter(() => setZdr("all_zdr"))}>
                Include approval-gated ZDR
              </button>
            )}
            {zdr !== "any" && (
              <button className="callout-btn" onClick={() => manualFilter(() => setZdr("any"))}>
                Show all privacy tiers
              </button>
            )}
            {geo !== "any" && (
              <button className="callout-btn" onClick={() => manualFilter(() => setGeo("any"))}>
                All regions
              </button>
            )}
          </div>
        </div>
      )}

      {/* 6. RESULTS TABLE + INLINE ACCORDION */}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            {isCompare ? (
              <tr>
                <th>#</th>
                <th>Host Provider &amp; Path</th>
                <th className="right sortable" onClick={() => setSort("ttft")}>
                  TTFT p50 <span style={{ fontWeight: 400 }}>(EU)</span>
                  <span className="sort-ind">{sort === "ttft" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th className="right sortable" onClick={() => setSort("uptime")}>
                  7d Uptime<span className="sort-ind">{sort === "uptime" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th>Privacy, Residency &amp; Hops</th>
                <th className="right sortable" onClick={() => setSort("price")}>
                  Blended Price<span className="sort-ind">{sort === "price" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th className="right">Receipt &amp; SDK</th>
              </tr>
            ) : (
              <tr>
                <th>#</th>
                <th>Model &amp; Host</th>
                <th className="right sortable" onClick={() => setSort("capability")}>
                  AA Score<span className="sort-ind">{sort === "capability" || sort === "production" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th className="right sortable" onClick={() => setSort("ttft")}>
                  TTFT p50 <span style={{ fontWeight: 400 }}>(EU)</span>
                  <span className="sort-ind">{sort === "ttft" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th className="right sortable" onClick={() => setSort("uptime")}>
                  7d Uptime<span className="sort-ind">{sort === "uptime" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th>Privacy, Residency &amp; Hops</th>
                <th className="right sortable" onClick={() => setSort("price")}>
                  Blended Price<span className="sort-ind">{sort === "price" ? "\u25BC" : "\u25B2"}</span>
                </th>
                <th className="right">Receipt &amp; SDK</th>
              </tr>
            )}
          </thead>
          <tbody>
            {status === "loading" && (
              <tr>
                <td colSpan={isCompare ? 7 : 8} style={{ textAlign: "center", padding: "32px", color: "var(--ink-3)", cursor: "default" }}>
                  Ranking verified endpoints against your constraints
                </td>
              </tr>
            )}
            {status === "error" && (
              <tr>
                <td colSpan={isCompare ? 7 : 8} style={{ textAlign: "center", padding: "32px", color: "var(--warn)", cursor: "default" }}>
                  {errMsg}
                </td>
              </tr>
            )}
            {status === "done" && !list.length && (
              <tr>
                <td colSpan={isCompare ? 7 : 8} style={{ textAlign: "center", padding: "32px", color: "var(--ink-3)", cursor: "default" }}>
                  No audited endpoints match your active filters.{" "}
                  <button className="qc-link" onClick={() => applyPreset("value")}>
                    Reset filters
                  </button>
                </td>
              </tr>
            )}
            {status === "done" &&
              list.map((r, idx) => {
                const key = rowKey(r);
                const provider = r.endpoint_config?.provider;
                const dossier = provider ? dossiers[provider] ?? null : null;
                const isExp = expandedId === key;
                const aa = typeof r.aa_index_score === "number" ? r.aa_index_score : null;
                const aaPct = aa != null ? Math.min(100, Math.round((aa / 65) * 100)) : 0;
                const zdrMode = dossier?.zdr_mode ?? r.receipt?.zdr_mode ?? undefined;
                const zdrLabel = zdrMode ? ZDR_MODE_LABEL[zdrMode] ?? zdrMode : r.endpoint_config?.zdr_at_this_host ? "ZDR (provider-stated)" : "ZDR unverified";
                const zdrClass = zdrMode === "default" || zdrMode === "self_serve" || zdrMode === "opt_in" ? "tag-ok" : "tag-warn";
                const hops = hopCount(dossier, r);
                const hopsClass = hops === 0 ? "tag-accent" : "tag-warn";
                const certs = dossier ? certList(dossier) : [];
                const monthly = r.blended_price_per_m * volumeM;
                const uptime = typeof r.uptime_7d_pct === "number" ? r.uptime_7d_pct : null;
                const uptimeClass = uptime == null ? "" : uptime >= 90 ? "metric-ok" : "metric-warn";

                const nameCell = isCompare ? (
                  <>
                    <Link
                      className="ep-model-link"
                      href={`/providers/${encodeURIComponent(provider ?? "")}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {provider ?? "Host pending"} <span className="link-ext">&#8599;</span>
                    </Link>
                    <div className="ep-sub">
                      <span>{dossier ? hostPathLabel(dossier) : "Path unverified"}</span>
                      <span>·</span>
                      <span>{dossier?.onboarding_friction || "Onboarding unverified"}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <Link
                      className="ep-model-link"
                      href={`/models/${encodeURIComponent(r.model_id)}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {r.name} <span className="link-ext">&#8599;</span>
                    </Link>
                    <div className="ep-sub">
                      <Link
                        className="ep-host-link"
                        href={`/providers/${encodeURIComponent(provider ?? "")}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {provider ?? "Host pending"} <span className="link-ext">&#8599;</span>
                      </Link>
                      {(r.host_count ?? 0) > 1 && (
                        <>
                          <span>·</span>
                          <button
                            className="compare-hosts-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              const m = modelCatalog.find((x) => x.model_id === r.model_id);
                              if (m) selectModelCompare(m);
                            }}
                          >
                            Compare {r.host_count} hosts
                          </button>
                        </>
                      )}
                    </div>
                  </>
                );

                return (
                  <RowWithDrawer
                    key={key}
                    r={r}
                    idx={idx}
                    isCompare={isCompare}
                    isExp={isExp}
                    onToggle={() => setExpandedId(isExp ? null : key)}
                    nameCell={nameCell}
                    aa={aa}
                    aaPct={aaPct}
                    zdrLabel={zdrLabel}
                    zdrClass={zdrClass}
                    hops={hops}
                    hopsClass={hopsClass}
                    certs={certs}
                    dossier={dossier}
                    monthly={monthly}
                    volLabel={volLabel}
                    uptime={uptime}
                    uptimeClass={uptimeClass}
                  />
                );
              })}
          </tbody>
        </table>
      </div>

      {/* 7. FOOTER PROVENANCE */}
      <div className="wb-footer-note">
        <span>Click any column header to re-sort. Click any model or host name for its full page.</span>
        <span>Latency &amp; uptime: hourly Dublin (EU) probes · Prompt-injection evals: roadmap (not yet measured)</span>
      </div>
    </div>
  );
}

// ---------- helpers ----------

// Shareable compare-mode link (item 3, Dec 12 2026). Writes the wb_model param
// and copies the current URL; the workbench deep-link effect on mount reads it.
function CopyCompareLink({ compareModel }: { compareModel: WorkbenchModel | null }) {
  const [copied, setCopied] = useState(false);
  if (!compareModel) return null;
  const copy = () => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("wb_model", compareModel.model_id);
      u.searchParams.delete("wb_model");
      // set again AFTER delete is a no-op guard; keep param exactly once
      u.searchParams.set("wb_model", compareModel.model_id);
      navigator.clipboard?.writeText(u.toString()).catch(() => {});
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // no clipboard/window: skip
    }
  };
  return (
    <button className="back-btn" onClick={copy} title="Copy a link that opens the workbench on this host comparison">
      {copied ? "Link copied" : "Copy link"}
    </button>
  );
}

function rowKey(r: Rec): string {
  // Unique per model+host pair; recommend rows are one-per-model by default,
  // so fall back on the endpoint provider when present.
  return `${r.model_id}::${r.endpoint_config?.provider ?? "x"}`;
}

function hostPathLabel(d: ProviderCompliance): string {
  switch (d.intermediary_chain) {
    case "direct":
      return d.provider_name === "DeepInfra" || d.provider_name === "Fireworks" || d.provider_name === "TensorX"
        ? "Self-hosted open weights"
        : "1st-party direct";
    case "hyperscaler":
      return "Hyperscaler";
    case "router":
      return "Router (+1 hop)";
    default:
      return d.intermediary_chain || "Path unverified";
  }
}

// One table row + its inline accordion drawer (rendered directly beneath the
// clicked row). Kept as a component so the parent map stays readable.
function RowWithDrawer(props: {
  r: Rec;
  idx: number;
  isCompare: boolean;
  isExp: boolean;
  onToggle: () => void;
  nameCell: React.ReactNode;
  aa: number | null;
  aaPct: number;
  zdrLabel: string;
  zdrClass: string;
  hops: number | null;
  hopsClass: string;
  certs: string[];
  dossier: ProviderCompliance | null;
  monthly: number;
  volLabel: string;
  uptime: number | null;
  uptimeClass: string;
}) {
  const {
    r, idx, isCompare, isExp, onToggle, nameCell, aa, aaPct, zdrLabel, zdrClass,
    hops, hopsClass, certs, dossier, monthly, volLabel, uptime, uptimeClass,
  } = props;
  const provider = r.endpoint_config?.provider;
  const [copied, setCopied] = useState(false);

  const receipt = dossier?.receipt ?? r.receipt ?? null;
  const verifiedAt = receipt?.verified_at ?? dossier?.receipt?.verified_at ?? null;
  const auditDate = verifiedAt ? new Date(verifiedAt).toISOString().slice(0, 10) : null;
  const clause = receipt?.exact_clause_quote ?? null;
  const exceptions = receipt?.zdr_exceptions ?? null;
  const sourceUrl = receipt?.source_urls?.[0] ?? null;
  const friction = r.switch_recipe?.onboarding_friction || dossier?.onboarding_friction || null;

  return (
    <>
      <tr className={`data-row${isExp ? " expanded" : ""}`} onClick={onToggle}>
        <td className="rank-cell num">{idx + 1}</td>
        <td>{nameCell}</td>
        {!isCompare && (
          <td className="right">
            {aa != null ? (
              <div className="aa-wrap">
                <div className="aa-top">
                  <span className="aa-score num">{Math.round(aa)}</span>
                  <span className="aa-tier">{r.tier ? r.tier.charAt(0).toUpperCase() + r.tier.slice(1) : ""}</span>
                </div>
                <div className="aa-bar">
                  <div className="aa-bar-fill" style={{ width: `${aaPct}%` }} />
                </div>
              </div>
            ) : (
              <span className="pending-cell">AA pending</span>
            )}
          </td>
        )}
        <td className="right">
          {typeof r.ttft_p50_ms === "number" ? (
            <div className="metric-val num">{Math.round(r.ttft_p50_ms)}ms</div>
          ) : (
            <span className="pending-cell">pending</span>
          )}
        </td>
        <td className="right">
          {uptime != null ? (
            <div className={`metric-val num ${uptimeClass}`}>{uptime.toFixed(1)}%</div>
          ) : (
            <span className="pending-cell">pending</span>
          )}
        </td>
        <td>
          <div className="tag-row">
            <span className={`tag ${zdrClass}`}>{zdrLabel}</span>
            <span className="tag">{regionTagLabel(dossier)}</span>
            <span className={`tag ${hopsClass}`}>{hops === 0 ? "0 hops" : hops === null ? "Hops unverified" : "+1 hop"}</span>
            {certs.length > 0 && <span className="tag">{certs[0]}</span>}
          </div>
        </td>
        <td className="right">
          <div className="cost-main num">{fmtMoney(r.blended_price_per_m)}/M</div>
          <div className="cost-sub num">
            ~{fmtMoney(monthly, 0)}/mo @ {volLabel}
          </div>
        </td>
        <td className="right">
          <button
            className="expand-btn"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            {isExp ? "Hide" : "Inspect"} <span className="chev">&#9662;</span>
          </button>
        </td>
      </tr>

      {isExp && (
        <tr className="detail-row" onClick={(e) => e.stopPropagation()}>
          <td colSpan={isCompare ? 7 : 8}>
            <div className="inline-drawer">
              <div className="drawer-col">
                <div className="drawer-head">
                  <span className="drawer-title">Audited DPA Receipt: {provider}</span>
                  <span className="drawer-meta num">{auditDate ? `Audited ${auditDate}` : "Audit date pending"}</span>
                </div>
                {clause ? (
                  <>
                    <p className="clause-text">&ldquo;{clause}&rdquo;</p>
                    {exceptions && (
                      <p className="clause-exc">
                        <strong>Carve-outs / exceptions:</strong> {exceptions}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="clause-text">
                    No audited compliance dossier for {provider ?? "this host"} yet. This row is ranked on verified
                    pricing{aa != null ? " and the AA intelligence reference" : ""}.
                  </p>
                )}
                <div className="receipt-kv">
                  <div className="kv-item">
                    <span className="kv-k">Primary Source</span>
                    {sourceUrl ? (
                      <a
                        className="kv-link mono"
                        href={sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {sourceUrl.replace(/^https?:\/\//, "")}
                      </a>
                    ) : (
                      <span className="kv-v">Source pending</span>
                    )}
                  </div>
                  <div className="kv-item">
                    <span className="kv-k">Router Hops / Path</span>
                    <span className="kv-v">
                      {dossier ? hostPathLabel(dossier) : "Path unverified"} ({hops === 0 ? "0 hops" : hops === null ? "unverified" : "+1 intermediary hop"})
                    </span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-k">Certifications</span>
                    <span className="kv-v">{certs.length ? certs.join(", ") : "None audited yet"}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-k">Onboarding</span>
                    <span className="kv-v">{friction ?? "See provider page"}</span>
                  </div>
                </div>
                <div className="drawer-deep-links">
                  {!isCompare && (r.host_count ?? 0) > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const el = document.querySelector<HTMLElement>(".search-input");
                        el?.focus();
                      }}
                    >
                      Compare all {r.host_count} hosts for {r.name} &rarr;
                    </button>
                  )}
                  <Link href={`/providers/${encodeURIComponent(provider ?? "")}`} onClick={(e) => e.stopPropagation()}>
                    Full {provider} dossier &rarr;
                  </Link>
                </div>
              </div>

              <div className="drawer-col">
                <SwitchColumn rec={r} idx={idx} />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// The right drawer column: switch tabs + snippet. Lives in a component so it
// can hold its own tab state per row.
function SwitchColumn({ rec, idx }: { rec: Rec; idx: number }) {
  const [tab, setTab] = useState<SwitchTab>("direct");
  const [copied, setCopied] = useState(false);

  const ep = rec.endpoint_config;
  const provider = ep?.provider ?? "this host";
  const baseUrl = rec.switch_recipe?.direct_base_url || ep?.base_url || "";
  const nativeModel = rec.switch_recipe?.native_model_id || ep?.model_id_on_provider || rec.model_id;
  const envName = rec.switch_recipe?.env_var || envVarFor(provider);
  const friction = rec.switch_recipe?.onboarding_friction || "";
  const consoleUrl = rec.switch_recipe?.console_keys_url || "";

  const build = () => {
    if (tab === "direct") {
      const code = baseUrl
        ? `// OpenAI-compatible drop-in (0 router hops, ${provider})\nconst client = new OpenAI({\n  baseURL: "${baseUrl}",\n  apiKey: process.env.${envName},\n});\n// model: "${nativeModel}"`
        : `// Direct endpoint for ${provider}\n// model: "${nativeModel}"`;
      return {
        code,
        note: friction ? `Direct onboarding: ${friction}.` : `Direct connection to ${provider}.`,
        linkLabel: consoleUrl ? "Open API keys console" : "Provider details",
        linkHref: consoleUrl || `/providers/${encodeURIComponent(provider)}`,
      };
    }
    if (tab === "openrouter") {
      const pin = rec.switch_recipe?.openrouter_pin as { provider?: { only?: string[] } } | null | undefined;
      const slug = pin?.provider?.only?.[0];
      if (slug) {
        return {
          code: `// Pin this exact host via OpenRouter (+1 router hop)\n{\n  "model": "${rec.model_id}",\n  "provider": {\n    "only": ["${slug}"],\n    "allow_fallbacks": false,\n    "data_collection": "deny"\n  }\n}`,
          note: "Zero new signup. Traffic passes through OpenRouter proxy (+1 hop).",
          linkLabel: "Compare direct vs proxy",
          linkHref: `/models/${encodeURIComponent(rec.model_id)}`,
        };
      }
      return {
        code: `// ${provider} is not pinned through OpenRouter in the audited dossier.\n// Use Direct SDK or LiteLLM Config to keep 0 intermediary hops.`,
        note: "No verified OpenRouter pin for this host.",
        linkLabel: "View host dossier",
        linkHref: `/providers/${encodeURIComponent(provider)}`,
      };
    }
    return {
      code: rec.switch_recipe?.litellm_yaml || `# litellm_config.yaml\nmodel_list:\n  - model_name: ${rec.model_id.replace("/", "-")}\n    litellm_params:\n      model: openai/${nativeModel}\n      api_base: ${baseUrl}\n      api_key: os.environ/${envName}`,
      note: "Drop into an existing LiteLLM router or agent harness.",
      linkLabel: consoleUrl ? "Open API keys console" : "Provider details",
      linkHref: consoleUrl || `/providers/${encodeURIComponent(provider)}`,
    };
  };

  const snip = build();

  return (
    <>
      <div className="switch-tabs">
        <div className="s-tab-group">
          <button className={`s-tab${tab === "direct" ? " active" : ""}`} onClick={(e) => { e.stopPropagation(); setTab("direct"); }}>
            Direct SDK
          </button>
          <button className={`s-tab${tab === "openrouter" ? " active" : ""}`} onClick={(e) => { e.stopPropagation(); setTab("openrouter"); }}>
            Pin via OpenRouter
          </button>
          <button className={`s-tab${tab === "litellm" ? " active" : ""}`} onClick={(e) => { e.stopPropagation(); setTab("litellm"); }}>
            LiteLLM Config
          </button>
        </div>
        <button
          className="copy-btn"
          onClick={(e) => {
            e.stopPropagation();
            navigator.clipboard?.writeText(snip.code).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}
        >
          {copied ? "Copied" : "Copy snippet"}
        </button>
      </div>
      <pre className="code-box mono">{snip.code || `Select a snippet type (${idx + 1}).`}</pre>
      <div className="switch-note">
        <span>{snip.note}</span>
        <a href={snip.linkHref} target={snip.linkHref.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
          {snip.linkLabel} &rarr;
        </a>
      </div>
    </>
  );
}
