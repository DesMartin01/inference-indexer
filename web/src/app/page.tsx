import Link from "next/link";
import type { Metadata } from "next";
import { Header, Footer } from "@/components/Header";
import WorkbenchPanel from "@/components/WorkbenchPanel";
import CrossHostMatrix, { type MatrixModel } from "@/components/CrossHostMatrix";
import AlertsSignup from "@/components/AlertsSignup";
import HomeDevCode from "@/components/HomeDevCode";
import {
  getTrustEvents,
  getProviderCompliance,
  getCompositeLatest,
  getModelEndpoints,
  getRecommendBatch,
  getModels,
  getAllModels,
  getModelCount,
  type ModelSummary,
} from "@/lib/api";
import { CURRENT_MODEL_COUNT, CURRENT_PROVIDER_COUNT } from "@/lib/counts";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Verify AI Inference Before You Ship | InferenceIndexer.ai",
  description:
    "Compare effective cost per solved task, audited ZDR policies, EU/US/APAC residency, live latency, and host fidelity across audited inference providers, with primary-source receipts.",
};

const COVERAGE_ROSTER = [
  "OpenAI", "Anthropic", "Google AI Studio", "Mistral", "Scaleway", "OVHcloud",
  "Fireworks", "DeepInfra", "Baseten", "Novita", "Venice",
  "Together", "Amazon Bedrock", "Azure", "Z.AI", "TensorX",
];

const SPEC_LEDGER = [
  {
    name: "Effective task cost",
    body: "Effective cost per solved task from deterministic, code-graded evals. No benchmark score is divided into price: the metric is what solving your workload actually costs.",
    proof: "Evals in live collection",
    caption: "Direct APIs plus the OpenRouter market baseline",
  },
  {
    name: "Host quality, latency and fidelity",
    body: "Live TTFT and uptime probes on every audited host, plus daily cross-host fidelity canaries that flag a host whose pass rate drops against the reference checkpoint of the same open weights.",
    proof: "Probes hourly to 6h",
    caption: "Every audited host probed on a rolling window",
  },
  {
    name: "Audited privacy and geography",
    body: "Human-verified DPA dossiers per provider: ZDR posture, retention windows, forwarding carve-outs, EU entity vs EU-hosted, with exact clause quotes and primary-source links.",
    proof: "15 dossiers, receipts",
    caption: "Every published change carries its audit date",
  },
  {
    name: "Security and zero-friction switching",
    body: "Certifications, intermediary chain (direct vs hyperscaler vs router), and copy-paste switch recipes for every recommendation: a two-line Direct SDK drop-in, an OpenRouter host pin, or LiteLLM YAML.",
    proof: "0% router commission",
    caption: "Ship direct, or pin the same host via your router",
  },
];

const MATRIX_MODELS = [
  { id: "deepseek/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash" },
  { id: "z-ai/glm-5.3", label: "GLM 5.3" },
  { id: "moonshotai/kimi-k3.1-pro", label: "Kimi K3.1 Pro" },
];

type MatrixRow = MatrixModel["rows"][number];

async function buildMatrixModels(): Promise<MatrixModel[]> {
  const out: MatrixModel[] = [];
  for (const m of MATRIX_MODELS) {
    try {
      const endpoints = await getModelEndpoints(m.id);
      const rows: MatrixRow[] = [];
      const seen = new Set<string>();
      for (const ep of endpoints.endpoints) {
        if (rows.length >= 8) break;
        if (seen.has(ep.provider)) continue;
        // Audited hosts only: the matrix promises "every audited host" side by
        // side. Non-roster endpoint providers (Baidu, Engy, River, ...) are
        // not audited or probed, so listing them as Unverified rows broke
        // that claim (Des, 10 Dec 2026).
        if (!COVERAGE_ROSTER.includes(ep.provider)) continue;
        seen.add(ep.provider);
        const dossier = await getProviderCompliance(ep.provider);
        rows.push({
          host: ep.provider,
          jurisdiction: dossier ? dossier.entity_country : null,
          zdrMode: dossier ? dossier.zdr_mode : null,
          blendedPricePerM: ep.blended_price_per_m ?? 0,
          avgTtftMs: dossier?.telemetry_7d?.avg_ttft_ms ?? null,
          uptime7dPct:
            dossier && dossier.telemetry_7d?.success_rate !== null
              ? dossier.telemetry_7d.success_rate
              : null,
        });
      }
      out.push({ id: m.id, label: m.label, rows });
    } catch {
      out.push({ id: m.id, label: m.label, rows: [] });
    }
  }
  return out;
}

export default async function HomePage() {
  const rosterList = await Promise.all(COVERAGE_ROSTER.map((n) => getProviderCompliance(n)));
  const rosterDossiers = rosterList.filter((d): d is NonNullable<typeof d> => Boolean(d));

  const dossierRecord: Record<string, NonNullable<typeof rosterDossiers[number]>> = {};
  for (const d of rosterDossiers) {
    dossierRecord[d.provider_name] = d;
  }

  const [trustEvents, sit, matrixModels, prefetchRows, modelList, liveModelCount] = await Promise.all([
    getTrustEvents(8),
    getCompositeLatest().catch(() => null),
    buildMatrixModels(),
    getRecommendBatch().catch(() => null),
    getAllModels().catch(() => [] as ModelSummary[]),
    getModelCount().catch(() => CURRENT_MODEL_COUNT),
  ]);

  // Workbench toolbar search catalog: id, name, tier, AA, context, host_count.
  // host_count lives only on /v1/recommend rows, so the catalog shows "?" hosts
  // for models outside the prefetched batch (expected; see ii-workbench-frontend).
  const modelCatalog = modelList.map((m) => ({
    model_id: m.model_id,
    name: m.name,
    tier: m.tier,
    aa_index_score: m.aa_index_score,
    context_length: m.context_length,
    host_count: null as number | null,
  }));

  const sitComposite = sit?.composite;
  const sitTiers = sit?.tiers ?? {};
  const tierOrder = ["frontier", "standard", "budget", "micro", "spread"];
  const presentTiers = tierOrder.filter((t) => sitTiers[t]);

  const fmtMoney = (v: number) => (v >= 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(3)}`);
  const fmtDelta = (v: number | undefined) => {
    if (v === undefined || v === null) return "n/a";
    return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
  };

  return (
    <>
      <Header />
      <main>
        {/* Hero */}
        <section className="hero">
          <div className="ii-container">
            <div className="hero-head">
              <h1 className="hero-title">
                Compare &amp; verify <span style={{ color: "var(--accent)" }}>AI inference</span>
              </h1>
              <p className="hero-sub">
                Compare effective cost per solved task, audited ZDR policies, EU/US/APAC
                residency, live latency, and host fidelity across audited providers.
                Inspect live recommendations. Connect via API or MCP.
              </p>
              <div className="hero-actions">
                <Link href="/models" className="btn btn-primary btn-lg">
                  Model Rankings
                </Link>
                <Link href="/for-agents" className="btn btn-secondary btn-lg">
                  Connect via API or MCP
                </Link>
              </div>
              <div className="hero-facts">
                <span>
                  <strong>{rosterDossiers.length}</strong> providers
                </span>
                <span>
                  <strong>{liveModelCount.toLocaleString("en-US")}</strong> models
                </span>
                <span>
                  <strong>0%</strong> router commission
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Recommender Workbench: pre-loaded on first paint (server-prefetched
            default batch; client re-queries only on filter change) */}
        <section className="section">
          <div className="ii-container">
            <WorkbenchPanel dossiers={dossierRecord} modelCatalog={modelCatalog} initialRows={prefetchRows} />
          </div>
        </section>

        {/* Coverage strip */}
        <section className="coverage-strip">
          <div className="ii-container coverage-inner">
            <div className="coverage-title">Audited hosts, human-verified dossiers</div>
            <div className="coverage-names">
              {rosterDossiers.map((d) => (
                <Link
                  key={d.provider_name}
                  href={`/providers/${encodeURIComponent(d.provider_name)}`}
                >
                  {d.provider_name}
                  <span className="coverage-region">{d.entity_country}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Specification Ledger */}
        <section className="section">
          <div className="ii-container">
            <div className="section-head">
              <div>
                <h2 className="section-title">Everything a routing decision actually depends on.</h2>
                <p className="section-desc">
                  Token price tables ignore retry loops. Provider marketing pages omit
                  30-day abuse logs. InferenceIndexer measures each endpoint
                  independently and links every ranking to primary evidence.
                </p>
              </div>
              <Link href="/methodology" className="btn btn-secondary">
                Read full methodology
              </Link>
            </div>
            <div className="spec-ledger">
              {SPEC_LEDGER.map((row) => (
                <div key={row.name} className="spec-row">
                  <div className="spec-name">{row.name}</div>
                  <div className="spec-body">{row.body}</div>
                  <div className="spec-proof">
                    <span className="spec-metric">{row.proof}</span>
                    <span className="spec-caption">{row.caption}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Cross-Host Matrix */}
        <section className="section">
          <div className="ii-container">
            <div className="section-head">
              <div>
                <h2 className="section-title">Same model weights. Different host reality.</h2>
                <p className="section-desc">
                  Every audited host of the same open weights, side by side: price,
                  jurisdiction, ZDR mode, latency, and canary fidelity.
                </p>
              </div>
            </div>
            <CrossHostMatrix models={matrixModels} />
          </div>
        </section>

        {/* Trust Log + SIT card */}
        <section className="section">
          <div className="ii-container radar-grid">
            <div>
              <div className="section-head">
                <div>
                  <h2 className="section-title">Weekly trust log</h2>
                  <p className="section-desc">
                    Published diffs and drift events. The daily DPA watcher flags every
                    change; a human verifies each before it lands here.
                  </p>
                </div>
              </div>
              {trustEvents.length > 0 ? (
                <div className="log-list">
                  {trustEvents.map((ev) => (
                    <div key={ev.id} className="log-item">
                      <div className="log-date">
                        {(ev.published_at || ev.event_date || "").slice(0, 10)}
                      </div>
                      <div>
                        <div className="log-title">{ev.title}</div>
                        <div className="log-desc">{ev.summary}</div>
                      </div>
                      <span className={`tag tag-${ev.severity === "critical" || ev.severity === "warn" ? "warn" : "ok"}`}>
                        {ev.severity}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="log-empty">
                  No published events yet. The daily DPA diff watcher is live: when a
                  provider edits its DPA or drops ZDR, the verified diff lands here with
                  receipts.
                </p>
              )}
            </div>
            <div className="sit-panel">
              <div>
                <div className="sit-label">Standard Inference Token</div>
                {sitComposite ? (
                  <>
                    <div className="sit-headline">
                      <span className="num">{fmtMoney(sitComposite.price_per_m)}</span>
                      <span className="sit-unit">/ 1M blended</span>
                    </div>
                    <p className="sit-explain">
                      The median Standard-tier blended price across {sitComposite.models}{" "}
                      models from {sitComposite.providers} providers. Full methodology
                      tracks every tier daily.
                    </p>
                    <div className="sit-deltas">
                      <div>
                        <span className="delta-k">24h</span>
                        <span className={`delta-v num${(sitComposite.change_24h ?? 0) < 0 ? " up" : ""}`}>
                          {fmtDelta(sitComposite.change_24h)}
                        </span>
                      </div>
                      <div>
                        <span className="delta-k">7d</span>
                        <span className={`delta-v num${(sitComposite.change_7d ?? 0) < 0 ? " up" : ""}`}>
                          {fmtDelta(sitComposite.change_7d)}
                        </span>
                      </div>
                      <div>
                        <span className="delta-k">30d</span>
                        <span className={`delta-v num${(sitComposite.change_30d ?? 0) < 0 ? " up" : ""}`}>
                          {fmtDelta(sitComposite.change_30d)}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="sit-explain">Index data unavailable right now.</p>
                )}
              </div>
              {presentTiers.length > 0 && (
                <div className="sit-tiers">
                  {presentTiers.map((t) => (
                    <div key={t} className="sit-tier-row">
                      <span className="sit-label">{t}</span>
                      <span className="sit-headline" style={{ fontSize: "18px" }}>
                        <span className="num">{fmtMoney(sitTiers[t].price_per_m)}</span>
                        <span className="sit-unit">/M</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <Link href="/methodology" className="setup-link">
                How the index is built
              </Link>
            </div>
          </div>
        </section>

        {/* API & MCP */}
        <section className="section">
          <div className="ii-container dev-grid">
            <div>
              <div className="section-head">
                <div>
                  <h2 className="section-title">API and MCP</h2>
                  <p className="section-desc">
                    The same verified data, queryable: REST endpoints for agents, an MCP
                    server for tool use, and anonymous keys in one POST.
                  </p>
                </div>
              </div>
              <ul className="dev-list">
                <li>
                  <strong>1,000 requests/day</strong> without a key, 60/min, no signup
                </li>
                <li>
                  <strong>10,000 requests/day</strong> free with an anonymous key
                </li>
                <li>
                  <strong>MCP server</strong> with 10 tools including recommend and explain
                </li>
                <li>
                  <strong>Compliance dossiers</strong> as JSON:{" "}
                  <code>GET /v1/providers/{"{name}"}/compliance</code>
                </li>
              </ul>
              <Link href="/for-agents" className="btn btn-secondary">
                Agent integration guide
              </Link>
            </div>
            <HomeDevCode />
          </div>
        </section>

        {/* DPA alerts band */}
        <section className="alerts-band">
          <div className="ii-container alerts-grid">
            <div>
              <h2 className="section-title">DPA and drift alerts</h2>
              <p className="section-desc" style={{ marginTop: "12px" }}>
                We diff-check every audited provider&apos;s DPA daily. If a provider edits
                its DPA or drops ZDR, the diff lands here and in your inbox the same day.
              </p>
            </div>
            <div>
              <AlertsSignup />
            </div>
          </div>
        </section>
      </main>
      <Footer models={CURRENT_MODEL_COUNT} providers={CURRENT_PROVIDER_COUNT} />
    </>
  );
}
