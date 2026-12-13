import type { Metadata } from "next";
import Link from "next/link";
import { Header, Footer } from "@/components/Header";
import { CURRENT_MODEL_COUNT, CURRENT_PROVIDER_COUNT } from "@/lib/counts";
import AlertForm from "./AlertForm";

export const metadata: Metadata = {
  title: "ZDR is not a checkbox: audit of 17 inference providers - InferenceIndexer.ai",
  description:
    "We read the DPAs and data-handling docs of 17 AI inference providers: where zero data retention actually holds, where it silently breaks, with exact clause quotes and primary sources.",
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api.inferenceindexer.ai";

interface ComplianceDossier {
  provider_name: string;
  entity_country: string;
  eu_entity: boolean;
  regions: string[];
  zdr_mode: string;
  abuse_log_days: number | null;
  exact_clause_quote: string;
  zdr_exceptions: string | null;
  source_urls: string[];
}

const PROVIDERS = [
  "Scaleway", "OVHcloud", "Fireworks", "DeepInfra", "Baseten", "Novita", "Venice",
  "Amazon Bedrock", "Together", "OpenAI", "Anthropic", "Mistral", "Google AI Studio", "Azure", "Z.AI",
  "TensorX", "Berget",
];

async function getDossiers(): Promise<ComplianceDossier[]> {
  try {
    const results = await Promise.all(
      PROVIDERS.map((p) =>
        fetch(`${API_URL}/v1/providers/${encodeURIComponent(p)}/compliance`, {
          next: { revalidate: 3600 },
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    );
    return results.filter(Boolean) as ComplianceDossier[];
  } catch {
    return [];
  }
}

const MODE_LABELS: Record<string, string> = {
  default: "Default ZDR",
  self_serve: "Self-serve ZDR",
  opt_in: "Opt-in ZDR",
  approval_gated: "Approval-gated ZDR",
  none: "No ZDR",
  unclear: "Unclear",
};

const COUNTRY_LABELS: Record<string, string> = {
  FR: "France",
  US: "United States",
  SG: "Singapore",
  IE: "Ireland",
  SE: "Sweden",
};

const thStyle = {
  textAlign: "left" as const,
  padding: "10px 12px",
  fontWeight: 600,
  color: "var(--ink)",
  whiteSpace: "nowrap" as const,
};

const tdStyle = {
  padding: "10px 12px",
  verticalAlign: "top",
  lineHeight: 1.5,
};

const tdMuted = {
  ...tdStyle,
  color: "var(--ink-3)",
};

export default async function ZdrAuditReportPage() {
  const dossiers = await getDossiers();

  return (
    <>
      <Header />
      <main
        style={{
          minHeight: "100vh",
          background: "var(--bg)",
          color: "var(--ink-2)",
          fontFamily: "var(--font-plex-sans), system-ui, sans-serif",
        }}
      >
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "48px 28px 64px" }}>
          <div style={{ fontSize: "13px", color: "var(--ink-3)", marginBottom: "12px" }}>
            Independent research report - 3 December 2026
          </div>
          <h1
            style={{
              fontSize: "32px",
              fontWeight: 700,
              color: "var(--ink)",
              lineHeight: 1.25,
              marginBottom: "16px",
              maxWidth: "820px",
            }}
          >
            ZDR is not a checkbox: we read the data-handling docs of 17 AI inference providers
          </h1>
          <p style={{ fontSize: "15px", color: "var(--ink-3)", maxWidth: "760px", lineHeight: 1.6, marginBottom: "24px" }}>
            After OpenRouter stripped 125 endpoints from ZDR eligibility on 22 November 2026, we went to
            the primary documents: every provider&apos;s DPA, privacy policy, and data-handling docs,
            checked on 2 December 2026. Where zero data retention actually holds, where it silently
            breaks, with exact clause quotes and a primary source link for every claim.
          </p>

          {/* Alert signup band */}
          <div
            style={{
              border: "1px solid var(--ink-3)",
              borderRadius: "10px",
              padding: "20px 24px",
              marginBottom: "40px",
              background: "var(--bg-card)",
              display: "flex",
              flexWrap: "wrap",
              gap: "16px",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ maxWidth: "520px" }}>
              <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--ink)", marginBottom: "4px" }}>
                Get DPA and ZDR drift alerts
              </div>
              <div style={{ fontSize: "13px", color: "var(--ink-3)", lineHeight: 1.5 }}>
                We diff-check these pages daily. If a provider edits its DPA or drops ZDR, you hear it
                the same day.
              </div>
            </div>
            <AlertForm />
          </div>

          {/* Five silent traps */}
          <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--ink)", margin: "40px 0 16px" }}>
            Five silent traps
          </h2>
          <ol style={{ paddingLeft: "20px", margin: "0 0 40px", lineHeight: 1.7, fontSize: "15px" }}>
            <li style={{ marginBottom: "12px" }}>
              <strong style={{ color: "var(--ink)" }}>&quot;We don&apos;t train on your data&quot; is not ZDR.</strong>{" "}
              OpenAI, Anthropic, Mistral, Google Paid API, and Azure all default to non-zero retention
              (typically 30-day abuse logs) unless you pass an approval gate or enable a specific tier.
            </li>
            <li style={{ marginBottom: "12px" }}>
              <strong style={{ color: "var(--ink)" }}>Feature-level traps break compliance silently.</strong>{" "}
              Fireworks has default ZDR on Chat Completions, but their Responses API defaults to{" "}
              <code>store=True</code> (30-day retention) unless you pass <code>store=False</code>.
              OpenAI&apos;s /v1/realtime tracing is not EU residency compliant.
            </li>
            <li style={{ marginBottom: "12px" }}>
              <strong style={{ color: "var(--ink)" }}>Forwarding breaks ZDR inside &quot;ZDR&quot; hosts.</strong>{" "}
              DeepInfra and Novita offer default ZDR on models they host, but their own docs carve out
              forwarded models (Google/Anthropic on DeepInfra, third-party APIs on Novita). That exact
              forwarding pattern is what blew up in the Nov 22 OpenRouter incident.
            </li>
            <li style={{ marginBottom: "12px" }}>
              <strong style={{ color: "var(--ink)" }}>Org-level and Region-level config drift.</strong>{" "}
              On Anthropic, creating a new org does not inherit ZDR. On AWS Bedrock,{" "}
              <code>data_retention_mode: none</code> does not propagate across Regions.
            </li>
            <li>
              <strong style={{ color: "var(--ink)" }}>EU-hosted vs EU-entity.</strong> Google Gemini Paid
              API may cache transiently in any Google facility globally; Vertex AI pins EU regions.
              Scaleway and OVHcloud are French entities outside US CLOUD Act reach, though Scaleway has
              a rare 2-week HTTP 500 debug carve-out on Serverless (not Dedicated).
            </li>
          </ol>

          {/* 17-provider table */}
          <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--ink)", margin: "40px 0 16px" }}>
            The 17-provider table
          </h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--ink-3)" }}>
                  <th style={thStyle}>Provider</th>
                  <th style={thStyle}>Entity / Region</th>
                  <th style={thStyle}>ZDR posture</th>
                  <th style={thStyle}>Default retention</th>
                  <th style={thStyle}>Key trap</th>
                  <th style={thStyle}>Source</th>
                </tr>
              </thead>
              <tbody>
                {dossiers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ ...tdStyle, color: "var(--ink-3)", padding: "24px" }}>
                      Live dossier data unavailable right now. The audit facts were verified against
                      primary documents on 2 December 2026.
                    </td>
                  </tr>
                ) : (
                  dossiers.map((p) => (
                    <tr key={p.provider_name} style={{ borderBottom: "1px solid var(--ink-3)" }}>
                      <td style={{ ...tdStyle, color: "var(--ink)", fontWeight: 600 }}>{p.provider_name}</td>
                      <td style={tdMuted}>
                        {COUNTRY_LABELS[p.entity_country] || p.entity_country}
                        {p.eu_entity ? " (EU entity)" : ""}
                      </td>
                      <td style={tdStyle}>{MODE_LABELS[p.zdr_mode] || p.zdr_mode}</td>
                      <td style={tdMuted}>
                        {p.abuse_log_days === 0
                          ? "None"
                          : p.abuse_log_days
                            ? `${p.abuse_log_days}-day abuse logs`
                            : "None by default (model-dependent)"}
                      </td>
                      <td style={tdMuted}>{p.zdr_exceptions || "-"}</td>
                      <td style={tdMuted}>
                        {p.source_urls?.[0] ? (
                          <a
                            href={p.source_urls[0]}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "var(--blue)" }}
                          >
                            docs
                          </a>
                        ) : (
                          "-"
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Methodology + CTA */}
          <div
            style={{
              borderTop: "1px solid var(--ink-3)",
              marginTop: "40px",
              paddingTop: "24px",
              fontSize: "13px",
              color: "var(--ink-3)",
              lineHeight: 1.6,
            }}
          >
            <p style={{ marginBottom: "12px" }}>
              Informational audit sourced directly from provider legal documents on 2 December 2026
              (TensorX and Berget verified 8 December 2026). Not legal advice. Providers: if we
              misread your DPA, submit corrections at{" "}
              <Link href="/providers/submit" style={{ color: "var(--blue)" }}>/providers/submit</Link> with
              the clause link and we will update it with receipts.
            </p>
            <p>
              Every claim above is also served as JSON:{" "}
              <code>GET /v1/providers/{"{name}"}/compliance</code> on our API.
            </p>
          </div>
        </div>
      </main>
      <Footer models={CURRENT_MODEL_COUNT} providers={CURRENT_PROVIDER_COUNT} />
    </>
  );
}
