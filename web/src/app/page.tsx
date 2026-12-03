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
  "Together", "Amazon Bedrock", "Azure", "Z.AI",
];

const SPEC_LEDGER = [
  {
    title: "Effective task cost",
    body: "Effective cost per solved task from deterministic, code-graded evals. No benchmark score is divided into price: the metric is what solving your workload actually costs. Evals are in live data collection now.",
  },
  {
    title: "Host quality, latency and fidelity",
    body: "Live TTFT and uptime probes on every audited host, plus daily cross-host fidelity canaries that flag a host whose pass rate drops against the reference checkpoint of the same open weights.",
  },
  {
    title: "Audited privacy and geography",
    body: "Human-verified DPA dossiers per provider: ZDR posture, retention windows, forwarding carve-outs, EU entity vs EU-hosted, with exact clause quotes and primary-source links.",
  },
  {
    title: "Security and zero-friction switching",
    body: "Certifications, intermediary chain (direct vs hyperscaler vs router), and copy-paste switch recipes for every recommendation: a two-line Direct SDK drop-in, an OpenRouter host pin, or LiteLLM YAML.",
  },
];

const MATRIX_MODELS = [
  { id: "deepseek/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash" },
  { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B" },
  { id: "meta-llama/llama-3.3-70b-instruct", label: "Llama 3.3 70B" },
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

  const frontierPricePerM: number | null = null;

  const [trustEvents, sit, matrixModels] = await Promise.all([
    getTrustEvents(8),
    getCompositeLatest().catch(() => null),
    buildMatrixModels(),
  ]);

  const sitComposite = sit?.composite;
  const sitTiers = sit?.tiers ?? {};
  const tierOrder = ["frontier", "standard", "budget", "micro", "spread"];
  const presentTiers = tierOrder.filter((t) => sitTiers[t]);

  const fmtMoney = (v: number) => (v >= 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(3)}`);
  const fmtChange = (v?: number) =>
    v === undefined ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

  return (
    <>
      <Header />
      <main className="hp-main">
        <section className="hero">
          <div className="container">
            <div className="hero-head">
              <h1 className="hero-title">Verify AI inference before you ship it.</h1>
              <p className="hero-sub">
                Compare effective cost per solved task, audited ZDR policies, EU/US/APAC
                residency, live latency, and host fidelity across audited providers, with
                primary-source receipts for every claim.
              </p>
              <div className="hero-actions">
                <Link href="/models" className="btn btn-primary btn-lg">
                  Inspect live recommendations
                </Link>
                <Link href="/for-agents" className="btn btn-secondary btn-lg">
                  Connect via API or MCP
                </Link>
              </div>
              <div className="hero-facts">
                <span>
                  <strong>{rosterDossiers.length}</strong> audited hosts
                </span>
                <span>
                  <strong>Deterministic</strong> tool and fidelity checks
                </span>
                <span>
                  <strong>0%</strong> router commission
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="workbench-section">
          <div className="container">
            <WorkbenchPanel dossiers={dossierRecord} frontierPricePerM={frontierPricePerM} />
          </div>
        </section>

        <section className="coverage-strip">
          <div className="container coverage-inner-pad">
            <div className="coverage-caption">Audited hosts, human-verified dossiers:</div>
            <div className="coverage-tags">
              {rosterDossiers.map((d) => (
                <Link
                  key={d.provider_name}
                  href={`/providers/${encodeURIComponent(d.provider_name)}`}
                  className="tag"
                >
                  {d.provider_name}
                  <span className="coverage-iso">{d.entity_country}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="spec-ledger">
          <div className="container ledger-inner-pad">
            <h2 className="section-title">What we verify</h2>
            <div className="ledger-rows">
              {SPEC_LEDGER.map((row) => (
                <div key={row.title} className="ledger-row">
                  <div className="ledger-title">{row.title}</div>
                  <div className="ledger-body">{row.body}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="matrix-section">
          <div className="container">
            <h2 className="section-title">Same model weights. Different host reality.</h2>
            <CrossHostMatrix models={matrixModels} />
          </div>
        </section>

        <section className="trust-log-section">
          <div className="container">
            <div className="trust-log-grid">
              <div className="trust-log-panel">
                <h2 className="section-title">Weekly trust log</h2>
                {trustEvents.length > 0 ? (
                  <div className="trust-log-rows">
                    {trustEvents.map((ev) => (
                      <div key={ev.id} className="trust-log-row">
                        <span className={`trust-sev trust-sev-${ev.severity}`}>
                          {ev.severity}
                        </span>
                        <span className="trust-log-title">{ev.title}</span>
                        <span className="trust-log-date">
                          {(ev.published_at || ev.event_date || "").slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="trust-log-empty">
                    No published events yet. The daily DPA diff watcher is live, and every
                    verified change gets logged here with receipts.
                  </p>
                )}
              </div>
              <div className="sit-card">
                <h3 className="sit-title">Standard Inference Token</h3>
                {sitComposite ? (
                  <div className="sit-body">
                    <span className="sit-price num">
                      ${fmtMoney(sitComposite.price_per_m)}
                    </span>
                    <span className="sit-sub">
                      per 1M blended tokens across {sitComposite.models} models
                    </span>
                    <div className="sit-tiers">
                      {presentTiers.map((t) => (
                        <div key={t} className="sit-tier-row">
                          <span className="sit-tier-name">{t}</span>
                          <span className="sit-tier-price num">
                            ${fmtMoney(sitTiers[t].price_per_m)}
                          </span>
                          <span className="sit-tier-delta num">
                            {fmtChange(sitTiers[t].change_24h)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <Link href="/methodology" className="sit-methodology">
                      How the index is built
                    </Link>
                  </div>
                ) : (
                  <span className="sit-sub">Index data unavailable right now.</span>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="dev-code-section">
          <div className="container">
            <h2 className="section-title">API and MCP</h2>
            <HomeDevCode />
          </div>
        </section>

        <section className="alerts-band">
          <div className="container alerts-inner-pad">
            <div className="alerts-copy">
              <h2 className="section-title">DPA and drift alerts</h2>
              <p className="alerts-sub">
                We diff-check every audited provider&apos;s DPA daily. If a provider edits
                its DPA or drops ZDR, the diff lands here and in your inbox the same day.
              </p>
            </div>
            <AlertsSignup />
          </div>
        </section>
      </main>
      <Footer models={CURRENT_MODEL_COUNT} providers={CURRENT_PROVIDER_COUNT} />
    </>
  );
}
