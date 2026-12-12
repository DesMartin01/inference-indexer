export const maxDuration = 60;
export const revalidate = 300;
export const dynamicParams = true;
export const fetchCache = 'force-cache';

import { notFound } from "next/navigation";
import Link from "next/link";
import { getModel, getModelHistory, getModelEndpoints, providerFaviconUrl, getModels, ModelNotFoundError } from "@/lib/api";
import { Sparkline } from "@/components/Sparkline";
import { Header } from "@/components/Header";
import { ProviderComparisonTable } from "@/components/ProviderComparisonTable";
import AlertsSignupInline from "@/components/AlertsSignupInline";
import type { Metadata } from "next";

// Pre-render model pages at build time, ISR handles updates.
// Build-time params are best-effort: the build environment shares the public
// API rate limit with everyone, so a 429 mid-enumeration must not kill the
// build. dynamicParams=true means any model not pre-rendered renders on
// first request instead; missing pre-render is a slow first hit, not a
// missing page.
export async function generateStaticParams() {
  try {
    const data = await getModels(undefined, undefined, 500, 3600);
    return data.models.map((m) => ({
      modelId: m.model_id.split("/"),
    }));
  } catch (err) {
    console.error("generateStaticParams: API unavailable, rendering model pages on demand:", err);
    return [];
  }
}

const GREEN = "var(--green)";
const RED = "var(--red)";
const FLAT = "var(--ink-3)";
const ACCENT = "var(--accent)";

const TIER_COLOR: Record<string, string> = {
  frontier: ACCENT,
  standard: "var(--blue)",
  budget: GREEN,
  micro: "var(--ink-3)",
};

function pctColor(n: number) {
  return n < 0 ? GREEN : n > 0 ? RED : FLAT;
}

function pct(n: number) {
  if (n === 0) return "0%";
  const a = Math.abs(n);
  return (n < 0 ? "\u2193 " : "\u2191 ") + a.toFixed(1) + "%";
}

function money(n: number) {
  return "$" + n.toFixed(2);
}

// Relative age of a data timestamp, computed at RENDER time from fetched_at.
// Never hardcode "2 min ago" - during ISR reuse the label was misleading
// (Oct 2026: outage shells claimed data was 2 minutes old).
function fetchedAgoLabel(fetchedAt: string | null | undefined): string {
  if (!fetchedAt) return "N/A";
  const then = new Date(fetchedAt).getTime();
  if (Number.isNaN(then)) return "N/A";
  const mins = Math.max(1, Math.round((Date.now() - then) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// Clean model name: "OpenAI: GPT-5.6 Luna" -> "GPT-5.6 Luna"
function cleanModelName(raw: string): string {
  return raw.replace(/^[^:]+:\s*/, "");
}

// Generate SEO-optimized metadata per model page
export async function generateMetadata({ params }: { params: Promise<{ modelId: string[] }> }): Promise<Metadata> {
  const { modelId: modelIdParts } = await params;
  const modelId = modelIdParts.join("/");

  let model;
  try {
    model = await getModel(modelId);
  } catch (err) {
    // Only a real API 404 is a not-found. An upstream failure (network,
    // timeout, 5xx) must THROW so Next.js keeps the last-good cached page
    // instead of rendering a soft-404/empty shell during an API outage.
    if (err instanceof ModelNotFoundError) notFound();
    throw err;
  }

  const name = cleanModelName(model.name);
  const provider = model.provider;
  const blended = money(model.blended_price_per_m);
  const tier = model.tier.charAt(0).toUpperCase() + model.tier.slice(1);

  // Title: "GPT-5.6 Luna Price - $0.40/M | InferenceIndexer"
  const title = `${name} Price - ${blended}/M | InferenceIndexer`;

  // Description: prefer the real model description (OpenRouter-sourced);
  // fall back to the pricing-derived boilerplate for models without one.
  const description = model.description
    ? `${model.description.slice(0, 155).trimEnd()}${model.description.length > 155 ? "..." : ""} Pricing from ${money(model.input_price_per_m)}/M input, ${money(model.output_price_per_m)}/M output.`
    : `${name} by ${provider} inference pricing: input ${money(model.input_price_per_m)}/M, output ${money(model.output_price_per_m)}/M, blended ${blended}/M. Cost / IQ ${model.sit_adjusted_price != null ? `$${model.sit_adjusted_price.toFixed(4)}/M` : "N/A"} (${tier} tier). Compare AI inference costs across providers.`;

  const url = `https://www.inferenceindexer.ai/models/${modelId}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "InferenceIndexer.ai",
      type: "website",
      images: [{ url: "/og-image.png", width: 1200, height: 630, alt: `${name} - ${blended}/M | InferenceIndexer.ai` }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${name} - ${blended}/M`,
      description: `${provider} ${tier} tier model. Input ${money(model.input_price_per_m)}/M, output ${money(model.output_price_per_m)}/M.`,
      images: ["/og-image.png"],
    },
    keywords: [
      `${name} price`,
      `${name} API cost`,
      `${name} inference`,
      `${provider} ${name} pricing`,
      `${name} per million tokens`,
      `${name} input output price`,
      `AI inference pricing ${name}`,
      `${provider} API pricing`,
      `${provider} model prices`,
      "inference cost comparison",
      "AI model pricing",
    ],
  };
}

// Generate JSON-LD structured data for a model
function modelJsonLd(model: Awaited<ReturnType<typeof getModel>>) {
  const name = cleanModelName(model.name);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${name} - AI Inference API`,
    description: model.description || `${name} by ${model.provider}. Input ${money(model.input_price_per_m)}/M tokens, output ${money(model.output_price_per_m)}/M tokens. ${model.tier} tier model.`,
    brand: { "@type": "Brand", name: model.provider },
    category: "AI Inference API",
    offers: {
      "@type": "Offer",
      price: model.blended_price_per_m,
      priceCurrency: "USD",
      priceSpecification: [
        {
          "@type": "UnitPriceSpecification",
          name: "Input price per million tokens",
          price: model.input_price_per_m,
          priceCurrency: "USD",
          unitText: "per million tokens",
        },
        {
          "@type": "UnitPriceSpecification",
          name: "Output price per million tokens",
          price: model.output_price_per_m,
          priceCurrency: "USD",
          unitText: "per million tokens",
        },
      ],
    },
    additionalProperty: [
      { "@type": "PropertyValue", name: "Cost / IQ", value: model.sit_adjusted_price },
      { "@type": "PropertyValue", name: "Quality Tier", value: model.tier },
      { "@type": "PropertyValue", name: "Context Length", value: model.context_length },
      ...(model.aa_index_score
        ? [{ "@type": "PropertyValue" as const, name: "AA Intelligence Index", value: model.aa_index_score }]
        : []),
      { "@type": "PropertyValue", name: "Model ID", value: model.model_id },
    ],
  };
}

export default async function ModelDetailPage({
  params,
}: {
  params: Promise<{ modelId: string[] }>;
}) {
  const { modelId: modelIdParts } = await params;
  const modelId = modelIdParts.join("/");

  let model;
  try {
    model = await getModel(modelId);
  } catch (err) {
    // 404 = genuinely unknown model -> real 404 page. Any other failure =
    // API outage -> throw, so ISR keeps serving the last good page.
    if (err instanceof ModelNotFoundError) notFound();
    throw err;
  }

  // Fetch history and endpoints in parallel (not sequential)
  let history;
  let endpoints;
  try {
    [history, endpoints] = await Promise.all([
      getModelHistory(modelId, 30).catch(() => ({ model_id: model.model_id, name: model.name, history: [], days: 0 })),
      getModelEndpoints(modelId).catch(() => ({ model_id: model.model_id, name: model.name, endpoints: [], count: 0 })),
    ]);
  } catch {
    history = { model_id: model.model_id, name: model.name, history: [], days: 0 };
    endpoints = { model_id: model.model_id, name: model.name, endpoints: [], count: 0 };
  }

  const sitAdjusted = model.sit_adjusted_price;
  const hasSitAdjusted = sitAdjusted != null;
  const tierColor = TIER_COLOR[model.tier] || FLAT;

  const providerFav = providerFaviconUrl(model.provider);

  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", paddingBottom: 40 }}>
      {/* JSON-LD structured data for SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(modelJsonLd(model)) }}
      />
      {/* Header */}
      <Header activePage="" />

      <div style={{ maxWidth: 1320, margin: "0 auto", padding: "28px 28px" }}>
        {/* Breadcrumb */}
        <div style={{ marginBottom: 24 }}>
          <Link href="/" style={{ fontSize: 13, color: "var(--ink-3)", textDecoration: "none" }}>{"\u2190 All Models"}</Link>
          <span style={{ fontSize: 13, color: "var(--ink-3)", margin: "0 8px" }}>/</span>
          <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{model.name}</span>
        </div>

        {/* Model Header */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 48, alignItems: "start", marginBottom: 36 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
              <span style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--bg-card)", border: "1px solid var(--border-strong)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                {providerFav ? (
                  <img src={providerFav} alt={model.provider} width={28} height={28} loading="lazy" style={{ width: "28px", height: "28px", objectFit: "contain" }} />
                ) : (
                  <span style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 16, fontWeight: 600, color: "var(--ink-3)" }}>
                    {model.provider.charAt(0)}
                  </span>
                )}
              </span>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <h1 style={{ fontSize: 28, fontWeight: 600, color: "var(--ink)", margin: 0, letterSpacing: "-0.02em" }}>{model.name}</h1>
                  <span style={{ fontSize: 11, letterSpacing: "0.04em", textTransform: "uppercase", padding: "3px 8px", borderRadius: 3, border: `1px solid ${tierColor}`, color: tierColor, background: "transparent" }}>
                    {model.tier}
                  </span>
                </div>
                <div style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 12, color: "var(--ink-3)", marginTop: 4 }}>
                  {model.model_id}
                </div>
              </div>
            </div>
            {model.description && (
              <p style={{ fontSize: 14, lineHeight: 1.55, color: "var(--ink-3)", margin: "0 0 8px", maxWidth: 640 }}>
                {model.description}
              </p>
            )}
          </div>

          {/* Stats Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, auto)", gap: "8px 32px", padding: "12px 0" }}>
            <StatRow label="AA INDEX" value={model.aa_index_score ? model.aa_index_score.toFixed(1) : "N/A"} />
            <StatRow label="CONTEXT" value={model.context_length ? `${(model.context_length / 1000).toFixed(0)}K` : "N/A"} />
            <StatRow label="MODALITY" value={model.modality || "N/A"} />
            <StatRow label="OPENNESS" value={model.tokenizer ? "Proprietary" : "N/A"} />
            <StatRow label="ADDED" value={model.date_added ? new Date(model.date_added).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "N/A"} />
            <StatRow label="LAST PRICED" value={fetchedAgoLabel(model.fetched_at)} />
          </div>
        </div>

        {/* Price Card */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "24px 28px", marginBottom: 28 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 32, marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)", marginBottom: 8 }}>Input</div>
              <div style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 22, fontWeight: 500, color: "var(--ink-2)" }}>
                {money(model.input_price_per_m)}<span style={{ fontSize: 13, color: "var(--ink-3)" }}> /M</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)", marginBottom: 8 }}>Output</div>
              <div style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 22, fontWeight: 500, color: "var(--ink-2)" }}>
                {money(model.output_price_per_m)}<span style={{ fontSize: 13, color: "var(--ink-3)" }}> /M</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)", marginBottom: 8 }}>Blended (40/60)</div>
              <div style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 28, fontWeight: 500, color: ACCENT }}>
                {money(model.blended_price_per_m)}<span style={{ fontSize: 14, color: "var(--ink-3)" }}> /M</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--green)", marginBottom: 8 }}>
                Cost / IQ
              </div>
              <div style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 28, fontWeight: 500, color: "var(--green)" }}>
                {model.sit_adjusted_price != null ? `$${model.sit_adjusted_price.toFixed(4)}` : "N/A"}<span style={{ fontSize: 14, color: "var(--ink-3)" }}> /M</span>
              </div>
            </div>
          </div>
          <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 4 }}>
            Cost / IQ = Blended Price ÷ (AA Intelligence Score ÷ 40). Normalises price by model intelligence so you can compare value across tiers. Lower = better value per unit of intelligence. Not a transactional price.
            {model.sit_adjusted_price == null && " No AA score available for this model."}
          </div>
          <div style={{ display: "flex", gap: 26, flexWrap: "wrap", borderTop: "1px solid var(--ink-3)", paddingTop: 16 }}>
            <PeriodChange label="24h" value={model.change_24h} />
            <PeriodChange label="7d" value={model.change_7d} />
          </div>
        </div>

        {/* Price History Chart */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)" }}>Price History</div>
            <div style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 11, color: "var(--ink-3)" }}>
              30-day view, daily close
            </div>
          </div>
          {history.history.length > 0 ? (
            <>
              <Sparkline
                data={history.history.map((h) => h.blended_price_per_m)}
                width={640}
                height={180}
                color={ACCENT}
              />
              <div style={{ display: "flex", gap: 32, marginTop: 12, fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 12 }}>
                <ChartStat label="Low" value={money(Math.min(...history.history.map((h) => h.blended_price_per_m)))} />
                <ChartStat label="High" value={money(Math.max(...history.history.map((h) => h.blended_price_per_m)))} />
                <ChartStat label="Average" value={money(history.history.reduce((s, h) => s + h.blended_price_per_m, 0) / history.history.length)} />
              </div>
            </>
          ) : (
            <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ink-3)", fontSize: 13 }}>
              Price history available after 24h of data collection
            </div>
          )}
        </div>

        {/* Cached & Batch Pricing */}
        {(model.cached_pricing || model.batch_pricing) && (
          <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
            <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)", marginBottom: 16 }}>
              Pricing Variants
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              {model.cached_pricing && (
                <div style={{ flex: "1 1 200px", border: "1px solid var(--ink-3)", borderRadius: 6, padding: "14px 16px" }}>
                  <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)" }}>Cached Input</div>
                  <div style={{ fontSize: 18, fontWeight: 600, color: "var(--green)", marginTop: 4 }}>
                    {money(model.cached_pricing.cache_read_per_m)}/M
                  </div>
                  {model.cached_pricing.cache_discount_pct !== null && (
                    <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                      {model.cached_pricing.cache_discount_pct}% cheaper than standard
                    </div>
                  )}
                  {model.cached_pricing.cache_write_per_m !== null && (
                    <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 4 }}>
                      Cache write: {money(model.cached_pricing.cache_write_per_m)}/M
                    </div>
                  )}
                </div>
              )}
              {model.batch_pricing && (
                <div style={{ flex: "1 1 200px", border: "1px solid var(--ink-3)", borderRadius: 6, padding: "14px 16px" }}>
                  <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)" }}>Batch (async)</div>
                  <div style={{ fontSize: 18, fontWeight: 600, color: "var(--green)", marginTop: 4 }}>
                    {money(model.batch_pricing.blended_price_per_m)}/M
                  </div>
                  {model.batch_pricing.discount_pct !== null && (
                    <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                      {model.batch_pricing.discount_pct}% cheaper than standard
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 4 }}>
                    In: {money(model.batch_pricing.input_price_per_m)}/M · Out: {money(model.batch_pricing.output_price_per_m)}/M
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Provider Comparison Table */}
        {endpoints.count >= 1 ? (
          <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
            <ProviderComparisonTable
              endpoints={endpoints.endpoints}
              referenceBlended={model.blended_price_per_m}
              count={endpoints.count}
            />
          </div>
        ) : (
          <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
            <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)", marginBottom: 12 }}>
              Provider
            </div>
            <p style={{ fontSize: 13, color: "var(--ink-2)", margin: 0, lineHeight: 1.5 }}>
              Model by <strong>{model.provider}</strong>. Priced at blended{" "}
              <strong>{model.blended_price_per_m != null && money(model.blended_price_per_m)}/M</strong>. Provider endpoint records are not available yet, so no serving providers are
              listed for this model.
            </p>
          </div>
        )}

        {/* Workbench hand-off: compare this model's audited hosts with the
            full workbench gates. Deep link carries the model so the workbench
            opens straight into host-compare mode for it. */}
        {endpoints.count > 1 && (
          <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "16px 20px", marginBottom: 28, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: "var(--ink-2)" }}>
              Comparing hosts side by side, with ZDR / EU / direct-only gates and switch recipes.
            </span>
            <Link
              href={`/?wb_model=${encodeURIComponent(model.model_id)}`}
              style={{ fontSize: 13, fontWeight: 550, color: "var(--accent)", textDecoration: "none", whiteSpace: "nowrap" }}
            >
              Open in the Workbench {"\u2192"}
            </Link>
          </div>
        )}

        {/* Price-change alerts signup: source_page attributed to this model
            page so the admin alert list shows where each subscriber came from. */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "16px 20px", marginBottom: 28 }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)", marginBottom: 8 }}>
            Price alerts for {model.name}
          </div>
          <AlertsSignupInline sourcePage={`/models/${model.model_id}`} />
        </div>

        {/* SIT Comparison Panel */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)", marginBottom: 16 }}>Cost / IQ Comparison</div>

          {/* Cost / IQ value */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Cost / IQ (quality-adjusted $/M)</span>
              <span style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 14, fontWeight: 600, color: hasSitAdjusted ? GREEN : "var(--ink-3)" }}>
                {hasSitAdjusted ? `$${sitAdjusted!.toFixed(4)}/M` : "N/A (no AA score)"}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 4 }}>
              Cost per GPT-4-equivalent token. Lower = better value. Comparable across all models.
            </div>
          </div>

          {/* Comparison Statements */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {model.comparisons.above_composite_pct !== undefined && model.comparisons.above_composite_pct > 0 && (
              <div style={{ fontSize: 13, color: ACCENT }}>
                {model.comparisons.above_composite_pct}% above SIT TPI
              </div>
            )}
            {model.comparisons.above_composite_pct === 0 && (
              <div style={{ fontSize: 13, color: GREEN }}>
                At or below SIT TPI
              </div>
            )}
          </div>

          {/* Value Ranking */}
          <div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginBottom: 8 }}>Value Ranking (by Cost / IQ)</div>
            <div style={{ fontSize: 13, color: "var(--ink-2)" }}>
              Rank #{model.tier_rank} of {model.tier_total_models} {model.tier} models
            </div>
            <div style={{ marginTop: 8, padding: "8px 12px", background: "var(--bg-card-alt)", borderRadius: 4, border: "1px solid var(--ink-3)", fontSize: 12, color: ACCENT }}>
              {"\u2190 YOU ARE HERE"} | {model.name}
            </div>
          </div>
        </div>

        {/* Data Sources */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)", marginBottom: 12 }}>Data Sources</div>
          <div style={{ display: "flex", gap: 16, marginBottom: 16 }}>
            <div style={{ flex: 1, border: "1px solid var(--ink-3)", borderRadius: 4, padding: "10px 14px" }}>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)" }}>Source</div>
              <div style={{ fontSize: 13, color: "var(--ink-2)", marginTop: 4 }}>
                {model.source === "direct" ? "Direct provider data" : model.source === "blended" ? "Aggregator & direct provider data" : model.source_count > 1 ? "Aggregator & direct provider data" : "Aggregator"}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>{model.source_count} source{model.source_count !== 1 ? "s" : ""} · updated {model.fetched_at ? "recently" : "N/A"}</div>
            </div>
          </div>
        </div>

        {/* API Access */}
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "20px 24px", marginBottom: 28 }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink-2)", marginBottom: 12 }}>API Access</div>
          <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 4, padding: "12px 16px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: "var(--ink-2)", overflowX: "auto" }}>
            <div style={{ color: "var(--ink-3)" }}># Get this model&apos;s current price</div>
            <div style={{ marginTop: 4 }}>
              <span style={{ color: GREEN }}>curl</span> https://api.inferenceindexer.ai/v1/models/{model.model_id}
            </div>
            <div style={{ color: "var(--ink-3)", marginTop: 12 }}># Response (truncated)</div>
            <div style={{ marginTop: 4, color: "var(--ink-3)" }}>
              {`{ "model_id": "${model.model_id}", "name": "${model.name}", "blended_price_per_m": ${model.blended_price_per_m}, "sit_adjusted_price": ${model.sit_adjusted_price} }`}
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <Link href="/#signup" style={{ fontSize: 13, color: "var(--accent)" }}>Sign up for a free API key {"\u2192"}</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)" }}>{label}</span>
      <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{value}</span>
    </div>
  );
}

function PeriodChange({ label, value }: { label: string; value: number }) {
  const color = pctColor(value);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)" }}>{label}</span>
      <span style={{ fontFamily: "var(--font-plex-sans), sans-serif", fontSize: 14, color, fontWeight: 500 }}>{pct(value)}</span>
    </div>
  );
}

function ChartStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span style={{ color: "var(--ink-3)" }}>{label}: </span>
      <span style={{ color: "var(--ink-2)" }}>{value}/M</span>
    </div>
  );
}
