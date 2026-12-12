"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ModelSummary } from "@/lib/api";
import {
  formatPrice,
  formatPct,
  pctColor,
  sitColor,
  tierColor,
  capitalizeTier,
  providerInitials,
  providerFaviconUrl,
} from "@/lib/api";

// ISO 3166-1 alpha-2 -> flag emoji and full name
const COUNTRY_FLAG_EMOJI: Record<string, string> = {
  us: "🇺🇸", cn: "🇨🇳", gb: "🇬🇧", uk: "🇬🇧", fr: "🇫🇷", de: "🇩🇪",
  ca: "🇨🇦", jp: "🇯🇵", kr: "🇰🇷", in: "🇮🇳", sg: "🇸🇬", ae: "🇦🇪",
  il: "🇮🇱", ch: "🇨🇭", nl: "🇳🇱", se: "🇸🇪", ie: "🇮🇪", au: "🇦🇺",
  tw: "🇹🇼", hk: "🇭🇰", ru: "🇷🇺", br: "🇧🇷", za: "🇿🇦", it: "🇮🇹",
  es: "🇪🇸", fi: "🇫🇮", no: "🇳🇴", dk: "🇩🇰", pl: "🇵🇱", tr: "🇹🇷",
};
const COUNTRY_NAMES: Record<string, string> = {
  us: "United States", cn: "China", gb: "United Kingdom", uk: "United Kingdom",
  fr: "France", de: "Germany", ca: "Canada", jp: "Japan", kr: "South Korea",
  in: "India", sg: "Singapore", ae: "UAE", il: "Israel", ch: "Switzerland",
  nl: "Netherlands", se: "Sweden", ie: "Ireland", au: "Australia",
  tw: "Taiwan", hk: "Hong Kong", ru: "Russia", br: "Brazil", za: "South Africa",
  it: "Italy", es: "Spain", fi: "Finland", no: "Norway", dk: "Denmark",
  pl: "Poland", tr: "Turkey",
};

type SortKey = "name" | "provider" | "tier" | "input" | "output" | "blended" | "sitadj" | "sit" | "aa" | "sources" | "c24";
type SortDir = "asc" | "desc";

type ColKey = SortKey | "rank" | "medal";

const COLS_ALL: { key: ColKey; label: string; align: "left" | "right" | "center" }[] = [
  { key: "rank", label: "#", align: "right" },
  { key: "name", label: "Model", align: "left" },
  { key: "provider", label: "Creator", align: "left" },
  { key: "tier", label: "Tier", align: "left" },
  { key: "input", label: "Input $/M", align: "right" },
  { key: "output", label: "Output $/M", align: "right" },
  { key: "blended", label: "Blended $/M", align: "right" },
  { key: "c24", label: "24h", align: "right" },
  { key: "sitadj", label: "Cost / IQ", align: "right" },
  { key: "aa", label: "AA Score", align: "right" },
  { key: "sources", label: "Sources", align: "right" },
  { key: "medal", label: "Medal", align: "center" },
];

const COLS_TIER: { key: ColKey; label: string; align: "left" | "right" | "center" }[] = [
  { key: "rank", label: "#", align: "right" },
  { key: "name", label: "Model", align: "left" },
  { key: "provider", label: "Creator", align: "left" },
  { key: "tier", label: "Tier", align: "left" },
  { key: "input", label: "Input $/M", align: "right" },
  { key: "output", label: "Output $/M", align: "right" },
  { key: "blended", label: "Blended $/M", align: "right" },
  { key: "c24", label: "24h", align: "right" },
  { key: "sitadj", label: "Cost / IQ", align: "right" },
  { key: "aa", label: "AA Score", align: "right" },
  { key: "sources", label: "Sources", align: "right" },
  { key: "medal", label: "Medal", align: "center" },
];

const GRID_ALL = "30px minmax(150px, 330px) 110px 76px 82px 82px 96px 64px 100px 100px 76px 56px";
const GRID_TIER = "30px minmax(150px, 330px) 110px 76px 82px 82px 96px 64px 100px 100px 100px 76px 56px";

interface Props {
  models: ModelSummary[];
  totalCount: number;
}

export default function ModelTable({ models, totalCount }: Props) {
  const [sort, setSort] = useState<SortKey>("sitadj");
  const [dir, setDir] = useState<SortDir>("asc");
  const [variant, setVariant] = useState("frontier");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [provider, setProvider] = useState<string | null>(null);
  const [zdrOnly, setZdrOnly] = useState(false);
  const [euOnly, setEuOnly] = useState(false);
  const searchParams = useSearchParams();

  // Cost / IQ is now the primary ranking metric for all views (not just tier-filtered)
  const COLS = COLS_ALL;
  const GRID = GRID_ALL;

  // When tier filter changes, switch default sort to Cost / IQ (absolute, comparable across all models)
  useEffect(() => {
    setSort("sitadj");
    setDir("asc");
  }, [variant]);

  // Pick up search query from URL (set by nav search bar)
  useEffect(() => {
    const urlQ = searchParams.get("q");
    if (urlQ !== null) setQuery(urlQ);
  }, [searchParams]);

  const pills: [string, string][] = [
    ["all", "All"],
    ["frontier", "Frontier"],
    ["standard", "Standard"],
    ["budget", "Budget"],
    ["micro", "Micro"],
  ];

  // ZDR and EU Infra flags come from the providers table via the API
  const matchVariant = (m: ModelSummary): boolean => {
    if (variant === "all") return true;
    return m.tier.toLowerCase() === variant;
  };

  const matchZdr = (m: ModelSummary): boolean => {
    if (!zdrOnly) return true;
    return m.is_zdr === true;
  };

  const matchEu = (m: ModelSummary): boolean => {
    if (!euOnly) return true;
    return m.is_eu_sovereign === true;
  };

  // All models are provided server-side now (API is 82ms, no need for client fetch)
  const allModels = models;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = allModels.filter(matchVariant).filter(matchZdr).filter(matchEu);
    if (provider) list = list.filter((m) => m.provider === provider);
    if (q) {
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.provider.toLowerCase().includes(q) ||
          m.model_id.toLowerCase().includes(q),
      );
    }

    list = list.slice().sort((a, b) => {
      // Option A (Sep 2026): "All" view groups by tier (Frontier first,
      // value-ordered within tier) so the taxonomy order matches what the
      // tier names promise. Individual tiers sort purely by Cost / IQ.
      if (variant === "all" && sort === "sitadj") {
        const tierOrder: Record<string, number> = { frontier: 0, standard: 1, budget: 2, micro: 3 };
        const ta = tierOrder[a.tier.toLowerCase()] ?? 9;
        const tb = tierOrder[b.tier.toLowerCase()] ?? 9;
        if (ta !== tb) return ta - tb;
        const av = a.sit_adjusted_price ?? Infinity;
        const bv = b.sit_adjusted_price ?? Infinity;
        return av - bv;
      }
      const k = sort;
      const sign = dir === "asc" ? 1 : -1;
      // Map sort keys to actual model field names
      const fieldMap: Record<string, string> = {
        input: "input_price_per_m",
        output: "output_price_per_m",
        blended: "blended_price_per_m",
        sitadj: "sit_adjusted_price",
        c24: "change_24h",
        aa: "aa_index_score",
      };
      if (k === "sit") {
        // Null scores sort last regardless of direction
        if (a.sit_score == null && b.sit_score == null) return 0;
        if (a.sit_score == null) return 1;
        if (b.sit_score == null) return -1;
        return (a.sit_score - b.sit_score) * sign;
      }
      if (k === "sitadj") {
        // Null adjusted prices sort last regardless of direction
        const av = a.sit_adjusted_price;
        const bv = b.sit_adjusted_price;
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        return (av - bv) * sign;
      }
      if (k === "sources") return ((a.source_count ?? 1) - (b.source_count ?? 1)) * sign;
      const fieldName = fieldMap[k];
      if (fieldName) {
        const av = (a[fieldName as keyof ModelSummary] as number) ?? 0;
        const bv = (b[fieldName as keyof ModelSummary] as number) ?? 0;
        return (av - bv) * sign;
      }
      return String(a[k as keyof ModelSummary] ?? "").localeCompare(String(b[k as keyof ModelSummary] ?? "")) * sign;
    });

    return list;
  }, [allModels, sort, dir, variant, query, provider, zdrOnly, euOnly]);

  // Compute ranking by Cost / IQ (sit_adjusted_price, nulls last).
  // Tier-scoped (option A, Sep 2026): the # column shows the model's rank
  // WITHIN its own tier, not a global position. A global Cost/IQ rank puts
  // every 8B model above every frontier model and made the first Frontier
  // row read "#99" - reads like the taxonomy is broken when it's just two
  // different axes (value vs quality) colliding in one number.
  const ranked = useMemo(() => {
    return allModels.slice().sort((a, b) => {
      if (a.sit_adjusted_price == null && b.sit_adjusted_price == null) return 0;
      if (a.sit_adjusted_price == null) return 1;
      if (b.sit_adjusted_price == null) return -1;
      return a.sit_adjusted_price - b.sit_adjusted_price;
    });
  }, [allModels]);

  const tierRanked = useMemo(() => {
    const byTier: Record<string, number> = {};
    const tiers = ["frontier", "standard", "budget", "micro"];
    for (const tier of tiers) {
      allModels
        .filter((m) => m.tier.toLowerCase() === tier)
        .sort((a, b) => {
          if (a.sit_adjusted_price == null && b.sit_adjusted_price == null) return 0;
          if (a.sit_adjusted_price == null) return 1;
          if (b.sit_adjusted_price == null) return -1;
          return a.sit_adjusted_price - b.sit_adjusted_price;
        })
        .forEach((m, i) => {
          byTier[m.model_id] = i + 1;
        });
    }
    return byTier;
  }, [allModels]);

  const rankOf = (m: ModelSummary) => {
    return tierRanked[m.model_id] ?? 0;
  };

  // Per-tier Cost / IQ rankings for medals (gold/silver/bronze = top 3 in each tier by sit_adjusted_price)
  const tierMedals = useMemo(() => {
    const medals: Record<string, number> = {}; // model_id -> 1|2|3
    const tiers = ["frontier", "standard", "budget", "micro"];
    for (const tier of tiers) {
      const tierModels = allModels
        .filter((m) => m.tier.toLowerCase() === tier && m.sit_adjusted_price != null)
        .sort((a, b) => (a.sit_adjusted_price! - b.sit_adjusted_price!));
      tierModels.slice(0, 3).forEach((m, i) => {
        medals[m.model_id] = i + 1;
      });
    }
    return medals;
  }, [allModels]);

  const medalOf = (m: ModelSummary): number | null => {
    return tierMedals[m.model_id] ?? null;
  };

  const sortBy = (key: ColKey) => {
    if (key === "rank" || key === "medal") return;
    if (sort === key) {
      setDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSort(key);
      setDir("asc");
    }
  };

  const LIMIT = 100;
  const visible = expanded ? filtered : filtered.slice(0, LIMIT);
  const hidden = filtered.length - visible.length;

  // Movers
  const droppers = filtered
    .filter((m) => (m.change_24h ?? 0) < 0)
    .sort((a, b) => (a.change_24h ?? 0) - (b.change_24h ?? 0))
    .slice(0, 5);
  const risers = filtered
    .filter((m) => (m.change_24h ?? 0) > 0)
    .sort((a, b) => (b.change_24h ?? 0) - (a.change_24h ?? 0))
    .slice(0, 5);

  const moversScope = provider || (variant === "all" ? "all models" : `SIT-${capitalizeTier(variant)}`);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: `
        .ii-tip-wrap:hover .ii-tip { display: block !important; }
      `}} />
      {/* Filter pills + legend on same row */}
      <section id="model-table" style={{ maxWidth: "1320px", margin: "0 auto", padding: "30px 28px 0" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            flexWrap: "wrap",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
            <div style={{ position: "relative", display: "inline-flex", alignItems: "center", marginRight: "4px" }}>
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: "9px",
                  width: "13px",
                  height: "13px",
                  color: "var(--ink-3)",
                  pointerEvents: "none",
                }}
              >
                <circle cx="7" cy="7" r="4.8" />
                <path d="M10.8 10.8L14 14" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${totalCount} models (name, creator, id)...`}
                aria-label="Search models by name, creator, or model id"
                style={{
                  fontFamily: "var(--font-plex-sans), sans-serif",
                  fontSize: "13px",
                  padding: "6px 26px 6px 28px",
                  borderRadius: "4px",
                  border: "1px solid var(--border-strong)",
                  background: "transparent",
                  color: "var(--ink)",
                  width: "260px",
                  outline: "none",
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  title="Clear search"
                  aria-label="Clear search"
                  style={{
                    position: "absolute",
                    right: "6px",
                    background: "transparent",
                    border: 0,
                    color: "var(--ink-3)",
                    fontSize: "14px",
                    cursor: "pointer",
                    padding: "0 2px",
                    lineHeight: 1,
                  }}
                >
                  ×
                </button>
              )}
            </div>
            {provider && (
              <button
                type="button"
                onClick={() => setProvider(null)}
                title="Clear provider filter"
                style={{
                  fontFamily: "var(--font-plex-sans), sans-serif",
                  fontSize: "12px",
                  padding: "5px 9px 5px 11px",
                  borderRadius: "4px",
                  cursor: "pointer",
                  background: "var(--bg-hover)",
                  color: "var(--ink-2)",
                  border: "1px solid var(--ink-3)",
                  display: "flex",
                  alignItems: "center",
                  gap: "7px",
                }}
              >
                {provider} <span style={{ color: "var(--ink-3)" }}>×</span>
              </button>
            )}
            {pills.map(([key, label]) => {
              const active = variant === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setVariant(key)}
                  aria-pressed={active}
                  style={{
                    fontFamily: "var(--font-plex-sans), sans-serif",
                    fontSize: "12px",
                    padding: "5px 11px",
                    borderRadius: "4px",
                    cursor: "pointer",
                    background: active ? "var(--accent)" : "transparent",
                    color: active ? "var(--bg)" : "var(--ink-3)",
                    border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                    transition: "border-color 120ms, color 120ms",
                  }}
                >
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setZdrOnly((v) => !v)}
              aria-pressed={zdrOnly}
              title="Filter to providers that guarantee zero data retention (no training on inputs, no logging)"
              style={{
                fontFamily: "var(--font-plex-sans), sans-serif",
                fontSize: "12px",
                padding: "5px 11px",
                borderRadius: "4px",
                cursor: "pointer",
                background: zdrOnly ? "var(--accent)" : "transparent",
                color: zdrOnly ? "var(--bg)" : "var(--ink-3)",
                border: `1px solid ${zdrOnly ? "var(--accent)" : "var(--border-strong)"}`,
                transition: "border-color 120ms, color 120ms",
                marginLeft: "8px",
              }}
            >
              ZDR
            </button>
            <button
              type="button"
              onClick={() => setEuOnly((v) => !v)}
              aria-pressed={euOnly}
              title="Filter to EU-domiciled providers not subject to US CLOUD Act"
              style={{
                fontFamily: "var(--font-plex-sans), sans-serif",
                fontSize: "12px",
                padding: "5px 11px",
                borderRadius: "4px",
                cursor: "pointer",
                background: euOnly ? "var(--accent)" : "transparent",
                color: euOnly ? "var(--bg)" : "var(--ink-3)",
                border: `1px solid ${euOnly ? "var(--accent)" : "var(--border-strong)"}`,
                transition: "border-color 120ms, color 120ms",
                marginLeft: "8px",
              }}
            >
              EU Infra
            </button>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              fontSize: "11.5px",
              color: "var(--ink-3)",
              flexWrap: "wrap",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <span style={{ fontFamily: "var(--font-jetbrains-mono), monospace", color: "var(--green)" }}>↓</span>
              cheaper
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <span style={{ fontFamily: "var(--font-jetbrains-mono), monospace", color: "var(--red)" }}>↑</span>
              price up
            </span>
            <span style={{ color: "var(--ink-3)" }}>|</span>
            <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <span style={{ color: "var(--accent)" }}>●</span> Frontier
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <span style={{ color: "var(--blue)" }}>●</span> Standard
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <span style={{ color: "var(--green)" }}>●</span> Budget
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <span style={{ color: "var(--ink-3)" }}>●</span> Micro
            </span>
          </div>
        </div>
      </section>

      {/* Table */}
      <section style={{ maxWidth: "1320px", margin: "0 auto", padding: "18px 28px 0" }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: "16px",
            flexWrap: "wrap",
            padding: "0 2px 10px",
          }}
        >
          <span style={{ fontSize: "13px", color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>
            Showing {visible.length} of {filtered.length} models{filtered.length !== totalCount ? ` (filtered from ${totalCount})` : ""}
          </span>
          <span style={{ fontSize: "12px", color: "var(--ink-3)" }}>
            Sorted by {COLS.find((c) => c.key === sort)?.label} · click any column to re-sort
          </span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <div role="table" aria-label="AI model inference prices" style={{ minWidth: "980px" }}>
            {/* Header */}
            <div
              role="row"
              style={{
                background: "var(--bg)",
                display: "grid",
                gridTemplateColumns: GRID,
                alignItems: "center",
                height: "34px",
                borderBottom: "1px solid var(--ink-3)",
                overflow: "visible",
                position: "relative",
                zIndex: 10,
              }}
            >
              {COLS.map((c) => {
                const active = sort === c.key;
                const arrow = active ? (dir === "asc" ? " ↑" : " ↓") : "";
                return (
                  <div
                    key={c.key}
                    role="columnheader"
                    aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
                    onClick={() => sortBy(c.key)}
                    style={{
                      fontSize: "11px",
                      fontWeight: 500,
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                      color: active ? "var(--accent)" : "var(--ink-3)",
                      textAlign: c.align,
                      cursor: c.key === "rank" || c.key === "medal" ? "default" : "pointer",
                      userSelect: "none",
                      whiteSpace: "nowrap",
                      padding: "0 8px",
                      height: "34px",
                      lineHeight: "34px",
                      boxShadow: active ? "inset 0 -1px 0 var(--accent)" : "none",
                      overflow: "visible",
                      position: "relative",
                    }}
                  >
                    {c.key === "sitadj" && (
                      <span className="ii-tip-wrap" style={{ position: "relative", display: "inline-flex", cursor: "help", marginLeft: "3px" }}>
                        <span style={{ width: "11px", height: "11px", borderRadius: "50%", border: "1px solid var(--ink-3)", color: "var(--ink-3)", fontSize: "8px", lineHeight: "10px", textAlign: "center", fontFamily: "var(--font-plex-sans), sans-serif" }}>i</span>
                        <span className="ii-tip" style={{
                          display: "none", position: "absolute", top: "140%", left: "50%",
                          transform: "translateX(-50%)", background: "var(--bg-card-alt)", color: "var(--ink-2)",
                          border: "1px solid var(--accent)", padding: "8px 12px", borderRadius: "6px",
                          fontSize: "12px", lineHeight: "1.5", whiteSpace: "normal", width: "260px",
                          zIndex: 9999, pointerEvents: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.5)", textAlign: "left",
                        }}>
                          Cost / IQ = Blended Price × (40 / AA Intelligence Score). Quality-adjusted price per million tokens. Lower = better value. Comparable across ALL models, not just within tiers.
                        </span>
                      </span>
                    )}
                    {c.key === "aa" && (
                      <span className="ii-tip-wrap" style={{ position: "relative", display: "inline-flex", cursor: "help", marginLeft: "3px" }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style={{ flexShrink: 0 }}>
                          <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 0 0 12 18Z"/>
                          <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 0 1 12 18Z"/>
                        </svg>
                        <span className="ii-tip" style={{
                          display: "none", position: "absolute", top: "140%", left: "50%",
                          transform: "translateX(-50%)", background: "var(--bg-card-alt)", color: "var(--ink-2)",
                          border: "1px solid var(--accent)", padding: "8px 12px", borderRadius: "6px",
                          fontSize: "12px", lineHeight: "1.5", whiteSpace: "normal", width: "260px",
                          zIndex: 9999, pointerEvents: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.5)", textAlign: "left",
                        }}>
                          AA Score = Artificial Analysis Intelligence Index. A composite benchmark score from artificialanalysis.ai measuring model capability across reasoning, coding, math, and knowledge tasks. Higher = more capable. Used to quality-adjust our SIT pricing metric.
                        </span>
                      </span>
                    )}
                    {c.label + arrow}
                  </div>
                );
              })}
            </div>
            {/* Rows */}
            {visible.map((m) => {
              const c24 = m.change_24h ?? 0;
              const tColor = tierColor(m.tier);
              return (
                <Link
                  key={m.model_id}
                  href={`/models/${m.model_id}`}
                  role="row"
                  style={{
                    display: "grid",
                    gridTemplateColumns: GRID,
                    alignItems: "center",
                    height: "60px",
                    borderBottom: "1px solid var(--border-row)",
                    transition: "background 90ms",
                    textDecoration: "none",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "var(--bg-code)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "transparent";
                  }}
                >
                  <div
                    role="cell"
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--ink-3)",
                      padding: "0 10px",
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {rankOf(m)}
                  </div>
                  <div role="cell" style={{ padding: "0 6px", display: "flex", alignItems: "center", gap: "7px", minWidth: 0 }}>
                    <span
                        style={{
                          width: "20px",
                          height: "20px",
                          borderRadius: "50%",
                          background: "var(--bg-card)",
                          border: "1px solid var(--ink-3)",
                          flex: "none",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          overflow: "hidden",
                        }}
                      >
                        {(() => {
                          const fav = providerFaviconUrl(m.provider);
                          return fav ? (
                            <img
                              src={fav}
                              alt={m.provider}
                              width={14}
                              height={14}
                              loading="lazy"
                              style={{ width: "14px", height: "14px", objectFit: "contain" }}
                            />
                          ) : (
                            <span style={{ fontFamily: "var(--font-jetbrains-mono), monospace", fontSize: "9.5px", color: "var(--ink-3)" }}>
                              {providerInitials(m.provider)}
                            </span>
                          );
                        })()}
                      </span>
                    <span style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0 }}>
                      <span
                        style={{
                          fontSize: "15px",
                          fontWeight: 550,
                          color: "var(--ink)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {m.name}
                      </span>
                      <span
                        style={{
                          fontFamily: "var(--font-jetbrains-mono), monospace",
                          fontSize: "10.5px",
                          color: "var(--ink-3)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {m.model_id}
                      </span>
                    </span>
                  </div>
                  <div role="cell" style={{ padding: "0 6px", minWidth: 0, display: "flex", alignItems: "center", gap: "4px" }}>
                    {m.creator_country && <span style={{ fontSize: "12px", lineHeight: 1, flexShrink: 0 }} title={COUNTRY_NAMES[m.creator_country] || m.creator_country}>{COUNTRY_FLAG_EMOJI[m.creator_country] || ""}</span>}
                    <span
                      style={{
                        fontFamily: "var(--font-plex-sans), sans-serif",
                        fontSize: "12.5px",
                        color: "var(--ink-3)",
                        display: "inline-block",
                        maxWidth: "100%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.provider}
                    </span>
                  </div>
                  <div role="cell" style={{ padding: "0 10px" }}>
                    <span
                      style={{
                        display: "inline-block",
                        fontSize: "11px",
                        letterSpacing: "0.04em",
                        textTransform: "uppercase",
                        padding: "2px 7px",
                        borderRadius: "3px",
                        border: `1px solid ${tColor}`,
                        color: tColor,
                        background: "transparent",
                      }}
                    >
                      {capitalizeTier(m.tier)}
                    </span>
                  </div>
                  <div
                    role="cell"
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--ink-2)",
                      padding: "0 10px",
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatPrice(m.input_price_per_m)}
                  </div>
                  <div
                    role="cell"
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--ink-2)",
                      padding: "0 10px",
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatPrice(m.output_price_per_m)}
                  </div>
                  <div
                    role="cell"
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--ink-2)",
                      padding: "0 10px",
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatPrice(m.blended_price_per_m)}
                  </div>
                  {/* 24h price change */}
                  <div
                    role="cell"
                    title={`24h change in blended price: ${formatPct(c24)}`}
                    style={{ fontSize: "13px", fontWeight: 500, color: pctColor(c24), padding: "0 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}
                  >
                    {formatPct(c24)}
                  </div>
                  {/* Cost / IQ column: shows sit_adjusted_price for ALL models (not just tier-filtered) */}
                  <div
                    role="cell"
                    title={m.sit_adjusted_price != null ? `${m.name}: Cost / IQ $${m.sit_adjusted_price.toFixed(4)}/M (quality-adjusted price per GPT-4-equivalent token. Lower = better value. Comparable across all models.)` : `${m.name}: no AA Intelligence Index score, Cost / IQ not available`}
                    style={{
                      fontSize: "13.5px",
                      fontWeight: 600,
                      color: m.sit_adjusted_price != null ? "var(--green)" : "var(--ink-3)",
                      padding: "0 10px",
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                      cursor: "help",
                    }}
                  >
                    {m.sit_adjusted_price != null ? `$${m.sit_adjusted_price.toFixed(2)}` : "N/A"}
                  </div>
                  {/* AA Score */}
                  <div
                    role="cell"
                    title={m.aa_index_score != null ? `Artificial Analysis Intelligence Index: ${m.aa_index_score.toFixed(1)}` : "No AA score available"}
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: m.aa_index_score != null ? (m.aa_index_score >= 50 ? "var(--ink-2)" : "var(--ink-3)") : "var(--ink-3)",
                      padding: "0 10px",
                      textAlign: "right",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {m.aa_index_score != null ? m.aa_index_score.toFixed(0) : "-"}
                  </div>
                  <div
                    role="cell"
                    title={`${m.source_count ?? 1} provider${(m.source_count ?? 1) > 1 ? "s" : ""} offer this model`}
                    style={{ fontSize: "13px", fontWeight: 500, color: (m.source_count ?? 1) > 1 ? "var(--ink-2)" : "var(--ink-3)", padding: "0 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}
                  >
                    {m.source_count ?? 1}
                  </div>
                  {/* Medal column: gold/silver/bronze for top 3 per tier */}
                  <div role="cell" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {(() => {
                      const medal = medalOf(m);
                      if (!medal) return null;
                      const colors: Record<number, { fill: string; ring: string; label: string }> = {
                        1: { fill: "#FFD700", ring: "#B8860B", label: "Gold" },
                        2: { fill: "#C0C0C0", ring: "#808080", label: "Silver" },
                        3: { fill: "#CD7F32", ring: "#8B4513", label: "Bronze" },
                      };
                      const c = colors[medal];
                      return (
                        <svg width="20" height="20" viewBox="0 0 20 20" role="img" aria-label={`${c.label} medal - #${medal} in ${capitalizeTier(m.tier)} tier`}>
                          <circle cx="10" cy="10" r="7" fill={c.fill} stroke={c.ring} strokeWidth="1.5" />
                          <text x="10" y="13" textAnchor="middle" fontSize="8" fontWeight="700" fill={c.ring} fontFamily="sans-serif">{medal}</text>
                        </svg>
                      );
                    })()}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
            flexWrap: "wrap",
            padding: "14px 10px 0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "var(--ink-3)" }}>
            <span>
              {visible.length} of {totalCount} models shown · updated recently
            </span>
          </div>
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              style={{
                fontFamily: "var(--font-plex-sans), sans-serif",
                fontSize: "13px",
                color: "var(--accent)",
                background: "transparent",
                border: 0,
                padding: 0,
                cursor: "pointer",
              }}
            >
              {expanded
                ? `← Show top ${LIMIT} only`
                : `Show all ${filtered.length} models →`}
            </button>
          )}
        </div>
      </section>

      {/* Biggest movers */}
      <section style={{ maxWidth: "1320px", margin: "0 auto", padding: "34px 28px 0" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "14px",
          }}
        >
          <div
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--ink-3)",
              borderRadius: "8px",
              padding: "15px 18px 8px",
            }}
          >
            <div
              style={{
                fontSize: "12px",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "var(--ink-3)",
                paddingBottom: "6px",
                borderBottom: "1px solid var(--ink-3)",
              }}
            >
              <span style={{ fontFamily: "var(--font-jetbrains-mono), monospace", color: "var(--green)" }}>↓</span> Biggest price drops (24h){" "}
              <span style={{ textTransform: "none", letterSpacing: 0, color: "var(--ink-3)" }}>· {moversScope}</span>
            </div>
            {droppers.length === 0 ? (
              <div style={{ height: "34px", display: "flex", alignItems: "center", fontSize: "12.5px", color: "var(--ink-3)" }}>
                No price drops in the last 24h
              </div>
            ) : (
              droppers.map((m) => (
                <div
                  key={m.model_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    height: "34px",
                    borderBottom: "1px solid var(--border-row)",
                  }}
                >
                  <Link
                    href={`/models/${m.model_id}`}
                    style={{ fontSize: "13px", color: "var(--ink-2)", textDecoration: "none" }}
                  >
                    {m.name}
                  </Link>
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--green)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatPct(m.change_24h)}
                  </span>
                </div>
              ))
            )}
          </div>
          <div
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--ink-3)",
              borderRadius: "8px",
              padding: "15px 18px 8px",
            }}
          >
            <div
              style={{
                fontSize: "12px",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "var(--ink-3)",
                paddingBottom: "6px",
                borderBottom: "1px solid var(--ink-3)",
              }}
            >
              <span style={{ fontFamily: "var(--font-jetbrains-mono), monospace", color: "var(--red)" }}>↑</span> Biggest price increases (24h){" "}
              <span style={{ textTransform: "none", letterSpacing: 0, color: "var(--ink-3)" }}>· {moversScope}</span>
            </div>
            {risers.length === 0 ? (
              <div style={{ height: "34px", display: "flex", alignItems: "center", fontSize: "12.5px", color: "var(--ink-3)" }}>
                No price increases in the last 24h
              </div>
            ) : (
              risers.map((m) => (
                <div
                  key={m.model_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    height: "34px",
                    borderBottom: "1px solid var(--border-row)",
                  }}
                >
                  <Link
                    href={`/models/${m.model_id}`}
                    style={{ fontSize: "13px", color: "var(--ink-2)", textDecoration: "none" }}
                  >
                    {m.name}
                  </Link>
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--red)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatPct(m.change_24h)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </>
  );
}
