import type { ReactNode } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { Header } from "@/components/Header";
import {
  ZDR_LABELS,
  COUNTRY,
  probeCell,
  NO_DATA,
  type Dossier,
} from "@/lib/compare-data";

/* Shared visual language for the /compare pages.
   Inline styles on theme CSS variables so Slate/Daylight work out of the box.
   No hardcoded legacy hexes (v2 rule). */

export function PageShell({
  kicker,
  title,
  stance,
  children,
}: {
  kicker: string;
  title: string;
  stance: string;
  children: ReactNode;
}) {
  return (
    <>
      <Header />
      <main
        style={{
          minHeight: "100vh",
          background: "var(--bg)",
          color: "var(--ink)",
          fontFamily: "var(--font-inter, Inter, system-ui, sans-serif)",
        }}
      >
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "48px 28px 64px" }}>
          <div style={{ fontSize: "13px", color: "var(--ink-3)", marginBottom: "12px" }}>
            {kicker}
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
            {title}
          </h1>
          <p
            style={{
              fontSize: "15px",
              color: "var(--ink-2)",
              maxWidth: "760px",
              lineHeight: 1.6,
              marginBottom: "32px",
            }}
          >
            {stance}
          </p>
          {children}
          <FooterBlock />
        </div>
      </main>
    </>
  );
}

/* Cross-link strip shared by all compare pages. */
export function CrossLinks() {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "14px",
        marginTop: "36px",
        paddingTop: "20px",
        borderTop: "1px solid var(--border)",
        fontSize: "13.5px",
      }}
    >
      <Link href="/providers" style={{ color: "var(--accent)" }}>
        All provider dossiers
      </Link>
      <Link href="/methodology" style={{ color: "var(--accent)" }}>
        How we verify
      </Link>
      <Link href="/reports/zdr-audit-dec-2026" style={{ color: "var(--accent)" }}>
        The ZDR audit report
      </Link>
      <Link href="/" style={{ color: "var(--accent)" }}>
        Try the recommendation engine
      </Link>
    </div>
  );
}

function FooterBlock() {
  return (
    <div
      style={{
        marginTop: "28px",
        fontSize: "12.5px",
        color: "var(--ink-3)",
        lineHeight: 1.6,
        borderTop: "1px solid var(--border)",
        paddingTop: "16px",
      }}
    >
      Prices are verified hourly against provider APIs. Privacy figures are
      provider-stated unless marked verified. Latency and uptime render only
      where live probes returned data in the last 7 days.
    </div>
  );
}

/* Honesty block: what is verified vs stated vs in development. */
export function HonestyBlock({ items }: { items: { label: string; status: "verified" | "stated" | "dev" }[] }) {
  const badge = {
    verified: { text: "Verified", color: "var(--ok)", bg: "var(--ok-bg)", border: "var(--ok-border)" },
    stated: { text: "Provider-stated", color: "var(--warn)", bg: "var(--warn-bg)", border: "var(--warn-border)" },
    dev: { text: "In development", color: "var(--ink-3)", bg: "var(--bg-sub)", border: "var(--border)" },
  };
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: "10px",
        background: "var(--bg-sub)",
        padding: "18px 22px",
        margin: "28px 0",
      }}
    >
      <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--ink)", marginBottom: "10px" }}>
        What the data on this page covers
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 22px" }}>
        {items.map((it) => {
          const b = badge[it.status];
          return (
            <div key={it.label} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "var(--ink-2)" }}>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: "4px",
                  color: b.color,
                  background: b.bg,
                  border: `1px solid ${b.border}`,
                  whiteSpace: "nowrap",
                }}
              >
                {b.text}
{it.status === "stated" ? "" : ""}
              </span>
              {it.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---- Table primitives ---- */

export const th: CSSProperties = {
  textAlign: "left",
  padding: "10px 12px",
  fontWeight: 600,
  color: "var(--ink)",
  whiteSpace: "nowrap",
  borderBottom: "1px solid var(--border-strong)",
};

export const td: CSSProperties = {
  padding: "10px 12px",
  verticalAlign: "top",
  lineHeight: 1.5,
  color: "var(--ink-2)",
  borderBottom: "1px solid var(--border-row)",
};

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: "10px" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>{children}</table>
    </div>
  );
}

/* ---- Badges ---- */

export function ZdrBadge({ mode }: { mode: Dossier["zdr_mode"] }) {
  const strong = mode === "default" || mode === "self_serve";
  const mid = mode === "opt_in" || mode === "approval_gated";
  const color = strong ? "var(--ok)" : mid ? "var(--warn)" : "var(--ink-3)";
  const bg = strong ? "var(--ok-bg)" : mid ? "var(--warn-bg)" : "var(--bg-sub)";
  const border = strong ? "var(--ok-border)" : mid ? "var(--warn-border)" : "var(--border)";
  return (
    <span
      style={{
        fontSize: "11.5px",
        fontWeight: 600,
        padding: "2px 8px",
        borderRadius: "4px",
        color,
        background: bg,
        border: `1px solid ${border}`,
        whiteSpace: "nowrap",
      }}
    >
      {ZDR_LABELS[mode]}
    </span>
  );
}

export function EuBadge({ d }: { d: Dossier }) {
  return (
    <span style={{ color: d.eu_entity ? "var(--ok)" : "var(--ink-3)", fontSize: "12.5px", whiteSpace: "nowrap" }}>
      {COUNTRY[d.entity_country] ?? d.entity_country}
      {d.eu_entity ? " (EU entity)" : ""}
    </span>
  );
}

export function ProbingCell({ label = "Probing" }: { label?: string }) {
  return (
    <span style={{ color: "var(--ink-3)", fontStyle: "italic", fontSize: "12.5px" }}>{label}</span>
  );
}

export function NoDossierCell() {
  return <span style={{ color: "var(--ink-3)", fontStyle: "italic", fontSize: "12.5px" }}>{NO_DATA}</span>;
}

export function TelemetryCell({ d }: { d: Dossier | null }) {
  if (!d) return <NoDossierCell />;
  const p = probeCell(d);
  if (p.probing) return <ProbingCell />;
  return (
    <span style={{ fontVariantNumeric: "tabular-nums" }}>
      {p.ttft ?? "—"} · {p.uptime ?? "—"}
    </span>
  );
}

/* Small section heading used across the pages. */
export function H2({ children }: { children: ReactNode }) {
  return (
    <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--ink)", margin: "40px 0 16px" }}>
      {children}
    </h2>
  );
}
