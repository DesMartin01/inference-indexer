import Link from "next/link";
import { iiInstallFor, type IiInstall } from "@/lib/iiInstall";

export interface HarnessRow {
  name: string;
  url: string | null;
  page_url: string | null;
  description: string;
  stars: number;
  tier: string | null;
  tier_rank: number | null;
  autonomy: string | null;
  recovery: string | null;
  license: string | null;
  source_category: string;
  sandbox: string;
  buy: string;
}

export interface HarnessTableData {
  title: string;
  rows: HarnessRow[];
}

const fmtStars = new Intl.NumberFormat("en-US");

const th: React.CSSProperties = {
  textAlign: "left",
  fontSize: 11.5,
  fontWeight: 600,
  color: "var(--ink-3)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  padding: "10px 14px",
  borderBottom: "1px solid var(--ink-3)",
  whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  fontSize: 13.5,
  color: "var(--ink-2)",
  padding: "12px 14px",
  borderBottom: "1px solid var(--border-row)",
  verticalAlign: "top",
};

const tdNum: React.CSSProperties = {
  ...td,
  fontVariantNumeric: "tabular-nums",
  fontFeatureSettings: '"tnum"',
  whiteSpace: "nowrap",
};

const iiLink: React.CSSProperties = {
  color: "var(--blue)",
  textDecoration: "none",
  whiteSpace: "nowrap",
  fontSize: 12.5,
};

const iiCmd: React.CSSProperties = {
  fontFamily: "var(--font-jetbrains-mono), monospace",
  fontSize: 11.5,
  color: "var(--ink-3)",
  display: "block",
  marginTop: 2,
};

function IiCell({ name }: { name: string }) {
  const installs = iiInstallFor(name);
  if (installs.length === 0) {
    return <span style={{ color: "var(--ink-3)" }}>-</span>;
  }
  return (
    <>
      {installs.map((inst: IiInstall) => (
        <span key={inst.label} style={{ display: "block", marginBottom: 2 }}>
          <Link href={inst.href} style={iiLink}>
            {inst.label}
          </Link>
          <span style={iiCmd}>{inst.command}</span>
        </span>
      ))}
    </>
  );
}

function licenseBadge(signal: string | null): string {
  if (signal === "open-source") return "open";
  if (signal && signal.startsWith("restricted")) return "restricted";
  return "unknown";
}

function licenseColor(signal: string | null): string {
  if (signal === "open-source") return "var(--ink-2)";
  return "var(--ink-3)";
}

export default function HarnessTable({
  data,
  extraColumn,
  anchorId,
}: {
  data: HarnessTableData;
  extraColumn?: "sandbox" | "buy";
  anchorId?: string;
}) {
  const columns = extraColumn === "sandbox"
    ? ["Harness", "What it is", "Stars", "Tier", "Autonomy", "Recovery", "Sandboxing", "License", "II"]
    : extraColumn === "buy"
      ? ["Harness", "What it is", "Stars", "Tier", "Autonomy", "Recovery", "Build vs buy", "License", "II"]
      : ["Harness", "What it is", "Stars", "Tier", "Autonomy", "Recovery", "License", "II"];

  return (
    <div
      id={anchorId}
      style={{
        background: "var(--bg-card)",
        border: "1px solid var(--ink-3)",
        borderRadius: 8,
        overflowX: "auto",
        marginBottom: 36,
      }}
    >
      <h2
        style={{
          fontSize: 17,
          fontWeight: 600,
          color: "var(--accent)",
          padding: "16px 16px 12px",
          margin: 0,
        }}
      >
        {data.title}{" "}
        <span
          style={{
            color: "var(--ink-3)",
            fontWeight: 400,
            fontSize: 13,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          ({data.rows.length})
        </span>
      </h2>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} style={th}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.name}>
              <td style={{ ...td, color: "var(--ink-2)", fontWeight: 500, whiteSpace: "nowrap" }}>
                {r.url ? (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="harness-link"
                    style={{ color: "var(--accent)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "5px" }}
                  >
                    {r.name}
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ opacity: 0.75, flexShrink: 0 }}
                      aria-hidden="true"
                    >
                      <path d="M7 17 17 7" />
                      <path d="M8 7h9v9" />
                    </svg>
                    <span className="visually-hidden">(opens in a new tab)</span>
                  </a>
                ) : (
                  r.name
                )}
              </td>
              <td style={{ ...td, color: "var(--ink-3)", fontSize: 13, maxWidth: 340 }}>
                {r.description}
              </td>
              <td style={tdNum}>{fmtStars.format(r.stars)}</td>
              <td style={td}>{r.tier ?? "unknown"}</td>
              <td style={td}>{r.autonomy ?? "n/a"}</td>
              <td style={td}>{r.recovery ?? "n/a"}</td>
              {extraColumn === "sandbox" && <td style={td}>{r.sandbox}</td>}
              {extraColumn === "buy" && <td style={td}>{r.buy}</td>}
              <td style={{ ...td, color: licenseColor(r.license) }}>
                {licenseBadge(r.license)}
              </td>
              <td style={{ ...td, minWidth: 150 }}>
                <IiCell name={r.name} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
