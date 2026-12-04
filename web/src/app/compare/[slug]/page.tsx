import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  PageShell,
  CrossLinks,
  HonestyBlock,
  TableWrap,
  H2,
  th,
  td,
  ZdrBadge,
  EuBadge,
  TelemetryCell,
  NoDossierCell,
} from "@/components/compare-shared";
import {
  getDossiers,
  getDossier,
  getEndpoints,
  ZDR_STRENGTH,
  COUNTRY,
  type Dossier,
  type EndpointRow,
} from "@/lib/compare-data";

export const revalidate = 3600;

interface ComparePageDef {
  kicker: string;
  title: string;
  stance: string;
  providers: string[];
  honesty: { label: string; status: "verified" | "stated" | "dev" }[];
}

interface HostVsHostDef {
  kicker: string;
  title: string;
  stance: string;
  hosts: string[];
  modelIds: string[];
  honesty: { label: string; status: "verified" | "stated" | "dev" }[];
  verdict: string;
}

const EU_PROVIDERS = ["Scaleway", "OVHcloud", "Mistral", "Berget", "TensorX"];
const ZDR_PROVIDERS = [
  "Scaleway", "OVHcloud", "Berget", "TensorX", "Fireworks", "DeepInfra", "Novita", "Venice",
  "Together", "OpenAI", "Anthropic", "Mistral", "Google AI Studio", "Azure",
];

const PAGES: Record<string, ComparePageDef> = {
  "eu-sovereign-inference-providers": {
    kicker: "Comparison · EU sovereign inference",
    title: "EU-sovereign AI inference providers, compared",
    stance:
      "[COPY: One-paragraph stance on EU sovereignty: what a non-EU entity cannot give you that an EU entity can, and what this table proves. Des drafts this.]",
    providers: EU_PROVIDERS,
    honesty: [
      { label: "Entity country & EU status", status: "verified" },
      { label: "ZDR posture & clause quotes", status: "verified" },
      { label: "Latency & uptime (7d probes, measured from EU)", status: "dev" },
    ],
  },
  "verified-zdr-inference-providers": {
    kicker: "Comparison · Zero data retention",
    title: "Verified zero-data-retention inference providers, compared",
    stance:
      "[COPY: One-paragraph stance on ZDR: what 'ZDR' means here (dossier definitions), why approval-gated is not the same as default, and what the receipt proves. Des drafts this.]",
    providers: ZDR_PROVIDERS,
    honesty: [
      { label: "ZDR posture & exact clause quotes", status: "verified" },
      { label: "Abuse-log retention windows", status: "verified" },
      { label: "Latency & uptime (7d probes, measured from EU)", status: "dev" },
    ],
  },
  "scaleway-vs-ovhcloud-vs-mistral": {
    kicker: "Comparison · EU host trio",
    title: "Scaleway vs OVHcloud vs Mistral: the EU inference trio, compared",
    stance:
      "[COPY: One-paragraph stance on the EU trio: what each gives an EU buyer that a US hyperscaler cannot, and how the three differ from each other on ZDR posture and onboarding. Des drafts this.]",
    providers: ["Scaleway", "OVHcloud", "Mistral"],
    honesty: [
      { label: "EU entity & ZDR clause quotes", status: "verified" },
      { label: "Onboarding friction & certifications", status: "verified" },
      { label: "Endpoint prices (no standard-tier rows yet)", status: "dev" },
    ],
  },
};

// Providers that are declared on a page but have no dossier yet get an
// explicit exclusion note instead of guessed values.
const KNOWN_MISSING: Record<string, string[]> = {};

const HOST_PAGES: Record<string, HostVsHostDef> = {
  "deepseek-v4-hosted-vs-direct": {
    kicker: "Comparison · Hosted vs hosted",
    title: "DeepSeek V4.1 Flash: every host compared",
    stance:
      "[COPY: One-paragraph stance on the DeepSeek host spread: DeepInfra's verified $0.44/M against the $0.84/M cluster, why the spread exists (quantization, TEE variants, GPU economics), and what DeepSeek's own direct API charges are not yet tracked for this model. Des drafts this.]",
    hosts: ["DeepInfra", "Together", "Novita", "Fireworks", "Venice", "SiliconFlow", "Parasail"],
    modelIds: ["deepseek/deepseek-v4.1-flash", "deepseek/deepseek-v4-pro"],
    honesty: [
      { label: "Endpoint prices (hourly verified)", status: "verified" },
      { label: "ZDR posture & clause quotes", status: "verified" },
      { label: "DeepSeek direct API price (not tracked)", status: "dev" },
      { label: "Effective cost per solved task", status: "dev" },
    ],
    verdict:
      "[COPY: Verdict line: cheapest verified endpoint and what switching saves. Des drafts this.]",
  },
  "fireworks-vs-together-vs-deepinfra": {
    kicker: "Comparison · Host vs host vs host",
    title: "Fireworks vs Together vs DeepInfra, compared on shared models",
    stance:
      "[COPY: One-paragraph stance on the three big GPU clouds: what differs (price posture, ZDR defaults, onboarding) and what this table proves. Des drafts this.]",
    hosts: ["Fireworks", "Together", "DeepInfra"],
    modelIds: ["deepseek/deepseek-v4.1-flash", "deepseek/deepseek-v4-flash", "deepseek/deepseek-v4-pro"],
    honesty: [
      { label: "Endpoint prices (hourly verified)", status: "verified" },
      { label: "ZDR posture & clause quotes", status: "verified" },
      { label: "Latency & uptime (7d probes, measured from EU)", status: "dev" },
      { label: "Effective cost per solved task", status: "dev" },
    ],
    verdict:
      "[COPY: Verdict line: where each of the three wins and who should pick which. Des drafts this.]",
  },
  "bedrock-vs-vertex-vs-azure-zdr": {
    kicker: "Comparison · Hyperscaler ZDR",
    title: "Bedrock vs Vertex vs Azure: where hyperscaler ZDR actually holds",
    stance:
      "[COPY: One-paragraph stance on hyperscaler ZDR: all three can honour zero retention, none of them by default, and the gates differ. Des drafts this.]",
    hosts: ["Amazon Bedrock", "Google AI Studio", "Azure"],
    modelIds: ["anthropic/claude-sonnet-4.6"],
    honesty: [
      { label: "ZDR posture & exact clause quotes", status: "verified" },
      { label: "Endpoint prices (hourly verified)", status: "verified" },
      { label: "Latency & uptime (7d probes, measured from EU)", status: "dev" },
    ],
    verdict:
      "[COPY: Verdict line: which hyperscaler gate is least painful, and for whom. Des drafts this.]",
  },
};

export function generateStaticParams() {
  return [...Object.keys(PAGES), ...Object.keys(HOST_PAGES)].map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const def = PAGES[slug] ?? HOST_PAGES[slug];
  if (!def) return {};
  return {
    title: `${def.title} - InferenceIndexer.ai`,
    description: def.stance.replace("[COPY:", "").slice(0, 150),
  };
}

export default async function ComparePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const def = PAGES[slug];
  if (def) return <FilterComparePage slug={slug} def={def} />;
  const hostDef = HOST_PAGES[slug];
  if (hostDef) return <HostVsHostPage slug={slug} def={hostDef} />;
  notFound();
}

function FilterComparePage({
  slug,
  def,
}: {
  slug: string;
  def: ComparePageDef;
}) {
  return <FilterCompare slug={slug} def={def} />;
}

/* Async data-gathering component for the filter-type pages. */
async function FilterCompare({
  slug,
  def,
}: {
  slug: string;
  def: ComparePageDef;
}) {

  const dossiers = await getDossiers(def.providers);
  const present = dossiers.filter(Boolean) as Dossier[];
  const missingDossiers = dossiers
    .map((d, i) => (d ? null : def.providers[i]))
    .filter(Boolean) as string[];

  // Sort: trio page keeps its declared order; EU page by country then name;
  // ZDR page by ZDR strength (strongest first).
  if (slug === "eu-sovereign-inference-providers") {
    present.sort(
      (a, b) => a.entity_country.localeCompare(b.entity_country) || a.provider_name.localeCompare(b.provider_name)
    );
  } else if (slug === "verified-zdr-inference-providers") {
    present.sort(
      (a, b) => ZDR_STRENGTH[a.zdr_mode] - ZDR_STRENGTH[b.zdr_mode] || a.provider_name.localeCompare(b.provider_name)
    );
  }

  const isEu = slug === "eu-sovereign-inference-providers";

  return (
    <PageShell kicker={def.kicker} title={def.title} stance={def.stance}>
      {/* Provider comparison table */}
      <TableWrap>
        <thead>
          <tr>
            <th style={th}>Provider</th>
            <th style={th}>Entity / Region</th>
            <th style={th}>ZDR posture</th>
            <th style={th}>Abuse-log retention</th>
            <th style={th}>Certs</th>
            <th style={th}>7d probes (EU-measured)</th>
            <th style={th}>Dossier</th>
          </tr>
        </thead>
        <tbody>
          {present.map((d) => (
            <tr key={d.provider_name}>
              <td style={{ ...td, color: "var(--ink)", fontWeight: 600 }}>
                <a href={`/providers/${encodeURIComponent(d.provider_name)}`} style={{ color: "var(--ink)" }}>
                  {d.provider_name}
                </a>
              </td>
              <td style={td}>
                <EuBadge d={d} />
                <div style={{ color: "var(--ink-3)", fontSize: "12px", marginTop: "2px" }}>
                  {d.regions?.join(", ") || "—"}
                </div>
              </td>
              <td style={td}>
                <ZdrBadge mode={d.zdr_mode} />
                {d.caching_breaks_zdr && (
                  <div style={{ color: "var(--warn)", fontSize: "11.5px", marginTop: "3px" }}>
                    caching breaks ZDR
                  </div>
                )}
                {d.forwarding_carveout && (
                  <div style={{ color: "var(--warn)", fontSize: "11.5px", marginTop: "3px" }}>
                    forwarding carve-out
                  </div>
                )}
              </td>
              <td style={td}>
                {d.abuse_log_days != null ? `${d.abuse_log_days}-day logs` : "Not documented"}
              </td>
              <td style={td}>
                {[
                  d.certifications.soc2_type2 && "SOC 2",
                  d.certifications.iso27001 && "ISO 27001",
                  d.certifications.hipaa_baa && "HIPAA BAA",
                  d.certifications.hds && "HDS",
                ]
                  .filter(Boolean)
                  .join(" · ") || "None documented"}
              </td>
              <td style={td}>
                <TelemetryCell d={d} />
              </td>
              <td style={td}>
                <a
                  href={`/providers/${encodeURIComponent(d.provider_name)}`}
                  style={{ color: "var(--accent)", whiteSpace: "nowrap" }}
                >
                  Read receipt
                </a>
              </td>
            </tr>
          ))}
          {present.length === 0 && (
            <tr>
              <td style={td} colSpan={7}>
                The API returned no dossiers when this page was generated. Refresh shortly.
              </td>
            </tr>
          )}
        </tbody>
      </TableWrap>

      {missingDossiers.length > 0 && (
        <div style={{ marginTop: "18px", fontSize: "13px", color: "var(--warn)" }}>
          No audited dossier yet for: {missingDossiers.join(", ")}. They are excluded from the
          table until a verified dossier is published, rather than shown with guessed values.
        </div>
      )}

      {/* Clause receipts */}
      <H2>Exact clause quotes</H2>
      <div style={{ display: "grid", gap: "14px" }}>
        {present.map((d) => (
          <div
            key={d.provider_name}
            style={{
              border: "1px solid var(--border)",
              borderRadius: "10px",
              background: "var(--bg-sub)",
              padding: "18px 22px",
            }}
          >
            <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--ink)", marginBottom: "8px" }}>
              {d.provider_name}{" "}
              <span style={{ color: "var(--ink-3)", fontWeight: 400, fontSize: "12.5px" }}>
                · {COUNTRY[d.entity_country] ?? d.entity_country} · {ZDR_STRENGTH[d.zdr_mode] <= 1 ? "ZDR by default" : "ZDR with conditions"}
              </span>
            </div>
            <blockquote
              style={{
                borderLeft: "2px solid var(--accent)",
                paddingLeft: "14px",
                margin: "0 0 10px",
                fontSize: "13.5px",
                lineHeight: 1.6,
                color: "var(--ink-2)",
                fontStyle: "italic",
              }}
            >
              {d.receipt.exact_clause_quote}
            </blockquote>
            {d.receipt.zdr_exceptions && (
              <div style={{ fontSize: "12.5px", color: "var(--warn)", marginBottom: "6px" }}>
                Exceptions: {d.receipt.zdr_exceptions}
              </div>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "12px" }}>
              {d.receipt.source_urls.map((u) => (
                <a key={u} href={u} style={{ color: "var(--accent)" }} rel="noopener noreferrer" target="_blank">
                  Primary source
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>

      <HonestyBlock items={def.honesty} />
      <CrossLinks />
    </PageShell>
  );
}

/* Async data-gathering component for the host-vs-host pages. */
async function HostVsHostPage({
  slug,
  def,
}: {
  slug: string;
  def: HostVsHostDef;
}) {
  // Dossiers for the host summary cards.
  const dossiers = await Promise.all(def.hosts.map((h) => getDossier(h)));
  // Endpoints per model, filtered to the page's hosts.
  const modelRows: { modelId: string; byHost: Map<string, EndpointRow> }[] = [];
  for (const modelId of def.modelIds) {
    const eps = await getEndpoints(modelId);
    const byHost = new Map<string, EndpointRow>();
    for (const e of eps) {
      if (def.hosts.includes(e.provider) && !byHost.has(e.provider)) {
        byHost.set(e.provider, e);
      }
    }
    modelRows.push({ modelId, byHost });
  }

  const fmt = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
  const missing = dossiers.map((d, i) => (d ? null : def.hosts[i])).filter(Boolean) as string[];

  return (
    <PageShell kicker={def.kicker} title={def.title} stance={def.stance}>
      {/* Host summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px", marginBottom: "32px" }}>
        {def.hosts.map((host) => {
          const d = dossiers[def.hosts.indexOf(host)];
          return (
            <div
              key={host}
              style={{
                border: "1px solid var(--border)",
                borderRadius: "10px",
                background: "var(--bg-sub)",
                padding: "16px 18px",
              }}
            >
              <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--ink)", marginBottom: "8px" }}>
                <a href={`/providers/${encodeURIComponent(host)}`} style={{ color: "var(--ink)" }}>{host}</a>
              </div>
              {d ? (
                <div style={{ display: "grid", gap: "6px", fontSize: "12.5px", color: "var(--ink-2)" }}>
                  <div><ZdrBadge mode={d.zdr_mode} /></div>
                  <div><EuBadge d={d} /></div>
                  <div>Chain: {d.intermediary_chain}</div>
                  <div>Onboarding: {d.onboarding_friction ?? "not documented"}</div>
                  <div>7d probes: <TelemetryCell d={d} /></div>
                </div>
              ) : (
                <NoDossierCell />
              )}
            </div>
          );
        })}
      </div>

      {/* Price comparison table: models x hosts */}
      <H2>Price per million tokens, blended (40/60)</H2>
      <TableWrap>
        <thead>
          <tr>
            <th style={th}>Model</th>
            {def.hosts.map((h) => (
              <th key={h} style={th}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {modelRows.map(({ modelId, byHost }) => (
            <tr key={modelId}>
              <td style={{ ...td, color: "var(--ink)", fontFamily: "var(--font-mono, monospace)", fontSize: "12.5px" }}>
                {modelId}
              </td>
              {def.hosts.map((h) => {
                const e = byHost.get(h);
                if (!e) {
                  return (
                    <td key={h} style={td}>
                      <span style={{ color: "var(--ink-3)", fontSize: "12.5px" }}>Not served here</span>
                    </td>
                  );
                }
                return (
                  <td key={h} style={{ ...td, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                    {fmt(e.blended_price_per_m)}
                    <div style={{ color: "var(--ink-3)", fontSize: "11.5px", marginTop: "2px" }}>
                      {fmt(e.input_price_per_m)} in / {fmt(e.output_price_per_m)} out
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
          {modelRows.every(({ byHost }) => byHost.size === 0) && (
            <tr>
              <td style={td} colSpan={def.hosts.length + 1}>
                None of these hosts currently serves the listed models. Refresh shortly.
              </td>
            </tr>
          )}
        </tbody>
      </TableWrap>

      {missing.length > 0 && (
        <div style={{ marginTop: "18px", fontSize: "13px", color: "var(--warn)" }}>
          No audited dossier for: {missing.join(", ")}. Their rows show prices but no compliance data.
        </div>
      )}

      {/* Verdict placeholder */}
      <H2>Verdict</H2>
      <div
        style={{
          border: "1px solid var(--border)",
          borderRadius: "10px",
          background: "var(--bg-sub)",
          padding: "18px 22px",
          fontSize: "14px",
          color: "var(--ink-2)",
          lineHeight: 1.6,
        }}
      >
        {def.verdict}
      </div>

      <HonestyBlock items={def.honesty} />
      <CrossLinks />
    </PageShell>
  );
}
