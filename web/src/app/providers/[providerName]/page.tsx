export const maxDuration = 60;
export const revalidate = 300;
export const dynamicParams = true;
export const fetchCache = 'force-cache';

import { notFound } from "next/navigation";
import Link from "next/link";
import { getProviderDetail, providerFaviconUrl, providerInitials, getProviders } from "@/lib/api";
import { Header, Footer } from "@/components/Header";
import ProviderModelTable from "@/components/ProviderModelTable";

// Pre-render all provider pages at build time, ISR handles updates
export async function generateStaticParams() {
  try {
    const data = await getProviders();
    return data.providers.map((p) => ({
      providerName: encodeURIComponent(p.name),
    }));
  } catch {
    return [];
  }
}
import type { Metadata } from "next";

const ACCENT = "var(--accent)";
const GREEN = "var(--green)";

const TIER_COLOR: Record<string, string> = {
  frontier: ACCENT,
  standard: "var(--blue)",
  budget: GREEN,
  micro: "var(--ink-3)",
};

const TYPE_LABEL: Record<string, string> = {
  "self-host": "Self-Hosted",
  "aggregator": "Aggregator",
  "hybrid": "Hybrid",
};

const TYPE_COLOR: Record<string, string> = {
  "self-host": "var(--blue)",
  "aggregator": ACCENT,
  "hybrid": "#a855f7",
};

function formatPrice(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return "$" + n.toFixed(4);
  if (n < 1) return "$" + n.toFixed(3);
  return "$" + n.toFixed(2);
}

function capitalizeTier(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export async function generateMetadata({ params }: { params: Promise<{ providerName: string }> }): Promise<Metadata> {
  const { providerName } = await params;
  const decoded = decodeURIComponent(providerName);

  let provider;
  try {
    provider = await getProviderDetail(decoded);
  } catch {
    // Same soft-404 fix as the model page: throw instead of returning a title
    // so unknown providers get the real not-found route (no 200 + noindex).
    notFound();
  }

  return {
    title: `${provider.name} - ${provider.model_count} Models | InferenceIndexer.ai`,
    description: `Compare inference pricing across ${provider.model_count} models ${provider.provider_type === "aggregator" ? "hosted" : "offered"} by ${provider.name}.`,
    alternates: { canonical: `https://www.inferenceindexer.ai/providers/${encodeURIComponent(decoded)}` },
  };
}

export default async function ProviderPage({ params }: { params: Promise<{ providerName: string }> }) {
  const { providerName } = await params;
  const decoded = decodeURIComponent(providerName);

  let provider;
  try {
    provider = await getProviderDetail(decoded);
  } catch {
    notFound();
  }

  const tierOrder = ["frontier", "standard", "budget", "micro"];
  const tiers = tierOrder.filter((t) => provider.tiers?.[t]);

  const allPrices = provider.models.map((m) => m.blended_price_per_m).filter((p) => p > 0);
  const minPrice = allPrices.length ? Math.min(...allPrices) : 0;
  const maxPrice = allPrices.length ? Math.max(...allPrices) : 0;
  const avgPrice = allPrices.length ? allPrices.reduce((a, b) => a + b, 0) / allPrices.length : 0;
  const reasoningCount = provider.models.filter((m) => m.is_reasoning).length;
  const withAA = provider.models.filter((m) => m.aa_index_score != null).length;

  const typeLabel = TYPE_LABEL[provider.provider_type] || provider.provider_type;
  const typeColor = TYPE_COLOR[provider.provider_type] || "var(--ink-3)";

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink-2)" }}>
      <Header activePage="providers" />
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 20px 60px" }}>
        {/* Breadcrumb */}
        <div style={{ marginBottom: 24 }}>
          <Link href="/providers" style={{ color: "var(--ink-3)", textDecoration: "none", fontSize: 13 }}>
            ← All Providers
          </Link>
        </div>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
          <span
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              background: "var(--bg-card)",
              border: "1px solid var(--ink-3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            {(() => {
              const fav = providerFaviconUrl(provider.name);
              return fav ? (
                <img src={fav} alt={provider.name} width={28} height={28} loading="lazy" style={{ width: 28, height: 28, objectFit: "contain" }} />
              ) : (
                <span style={{ fontFamily: "var(--font-jetbrains-mono), monospace", fontSize: 16, color: "var(--ink-3)" }}>
                  {providerInitials(provider.name)}
                </span>
              );
            })()}
          </span>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, color: "var(--ink)", margin: 0, lineHeight: 1.2 }}>
              {provider.name}
            </h1>
            <div style={{ display: "flex", gap: 10, marginTop: 6, alignItems: "center" }}>
              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 3, border: `1px solid ${typeColor}`, color: typeColor, textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 500 }}>
                {typeLabel}
              </span>
              <span style={{ fontSize: 14, color: "var(--ink-3)" }}>{provider.model_count} models hosted</span>
              {provider.direct_model_count > 0 && provider.provider_type !== "self-host" && (
                <span style={{ fontSize: 13, color: "var(--ink-3)" }}>({provider.direct_model_count} own)</span>
              )}
              {provider.is_zdr && (
                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 3, border: `1px solid ${GREEN}`, color: GREEN, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  ZDR
                </span>
              )}
              {provider.is_eu_sovereign && (
                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 3, border: `1px solid var(--blue)`, color: "var(--blue)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  EU Infra
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Aggregator note */}
        {provider.provider_type === "aggregator" && provider.owners.length > 0 && (
          <div style={{ marginBottom: 24, fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, background: "var(--ink-3)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "14px 18px" }}>
            <strong style={{ color: "var(--ink-2)" }}>{provider.name}</strong> is an aggregator that hosts models from{" "}
            {provider.owners.length} providers: {provider.owners.slice(0, 8).join(", ")}
            {provider.owners.length > 8 && ` and ${provider.owners.length - 8} others`}.
            Prices shown are what {provider.name} charges, not what the model owner charges.
          </div>
        )}

        {/* Stats row */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, marginBottom: 28 }}>
          <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "14px 18px" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Avg Price</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{formatPrice(avgPrice)}/M</div>
          </div>
          <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "14px 18px" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Range</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{formatPrice(minPrice)}-{formatPrice(maxPrice)}</div>
          </div>
          <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "14px 18px" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Reasoning</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{reasoningCount}</div>
          </div>
          <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "14px 18px" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>With AA Score</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{withAA}</div>
          </div>
          {(() => {
            const selfHosted = provider.models.filter((m) => m.hosting_type === "self-hosted").length;
            const proxied = provider.models.filter((m) => m.hosting_type === "proxied").length;
            if (selfHosted === 0 && proxied === 0) return null;
            return (
              <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "14px 18px" }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Hosting</div>
                <div style={{ fontSize: 16, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                  {selfHosted > 0 && <span style={{ color: "var(--blue)" }}>{selfHosted} self-hosted</span>}
                  {selfHosted > 0 && proxied > 0 && <span style={{ color: "var(--ink-3)", margin: "0 4px" }}> / </span>}
                  {proxied > 0 && <span style={{ color: ACCENT }}>{proxied} proxied</span>}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Quality metrics */}
        {provider.quality && provider.quality.total_probes > 0 && (
          <div style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 }}>
              Provider Quality
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10 }}>
              {/* TTFT */}
              <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "12px 16px" }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Avg TTFT</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                  {provider.quality.avg_ttft_ms != null ? `${provider.quality.avg_ttft_ms.toFixed(0)}ms` : "N/A"}
                </div>
                {provider.quality.min_ttft_ms != null && provider.quality.max_ttft_ms != null && (
                  <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>
                    {provider.quality.min_ttft_ms.toFixed(0)}-{provider.quality.max_ttft_ms.toFixed(0)}ms
                  </div>
                )}
              </div>
              {/* Throughput */}
              <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "12px 16px" }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Avg Throughput</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                  {provider.quality.avg_throughput_tps != null ? `${provider.quality.avg_throughput_tps.toFixed(1)} tok/s` : "N/A"}
                </div>
              </div>
              {/* Success rate */}
              <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "12px 16px" }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Uptime</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: provider.quality.success_rate != null ? (provider.quality.success_rate >= 95 ? GREEN : provider.quality.success_rate >= 80 ? ACCENT : "var(--red)") : "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  {provider.quality.success_rate != null ? `${provider.quality.success_rate.toFixed(0)}%` : "N/A"}
                </div>
              </div>
              {/* Probes */}
              <div style={{ background: "var(--bg-code)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: "12px 16px" }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>Probes (7d)</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                  {provider.quality.total_probes}
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>
                  {provider.quality.successful_probes} ok
                </div>
              </div>
            </div>
            {/* Probe model + last probe time */}
            <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 8, display: "flex", gap: 16 }}>
              {provider.quality.probe_model && (
                <span>Probe model: <code style={{ fontFamily: "var(--font-jetbrains-mono), monospace", color: "var(--ink-3)" }}>{provider.quality.probe_model}</code></span>
              )}
              {provider.quality.last_probe && (
                <span>Last probe: {new Date(provider.quality.last_probe).toISOString().replace("T", " ").slice(0, 16)} UTC</span>
              )}
            </div>
          </div>
        )}

        {/* Tier breakdown */}
        {tiers.length > 0 && (
          <div style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 }}>
              Tier Breakdown
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${tiers.length}, 1fr)`, gap: 10 }}>
              {tiers.map((t) => {
                const td = provider.tiers[t];
                const color = TIER_COLOR[t] || "var(--ink-3)";
                return (
                  <div key={t} style={{ background: "var(--bg-code)", border: `1px solid ${color}33`, borderRadius: 8, padding: "12px 16px" }}>
                    <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color, marginBottom: 6 }}>{capitalizeTier(t)}</div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: "var(--ink-2)", fontVariantNumeric: "tabular-nums" }}>{formatPrice(td.avg_price)}/M</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 3 }}>{td.count} models</div>
                    <div style={{ fontSize: 11, color: "var(--ink-3)" }}>{formatPrice(td.min_price)} - {formatPrice(td.max_price)}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ZDR/EU notes */}
        {(provider.zdr_notes || provider.eu_notes) && (
          <div style={{ marginBottom: 28, fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6 }}>
            {provider.zdr_notes && <p><strong style={{ color: GREEN }}>ZDR:</strong> {provider.zdr_notes}</p>}
            {provider.eu_notes && <p><strong style={{ color: "var(--blue)" }}>EU Sovereign:</strong> {provider.eu_notes}</p>}
          </div>
        )}

        {/* Model table */}
        <h2 style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 }}>
          Hosted Models (click column to sort)
        </h2>
        <ProviderModelTable models={provider.models} providerName={provider.name} />
      </main>
      <Footer providers={71} />
    </div>
  );
}
