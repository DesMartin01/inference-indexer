"use client";

// Cross-Host Matrix (PRD-II-v2 section 9): "Same model weights. Different host
// reality." Tabs switch between the three locked cross-host fidelity target
// models; all row data is fetched server-side (per-host endpoint pricing from
// /v1/models/{id}/endpoints, jurisdiction + ZDR mode from the audited
// compliance dossiers, 7d probe telemetry where it exists). Columns whose
// Phase 2 data is not live yet (fidelity canary) render an honest pending
// state.

import { useState } from "react";

export interface MatrixRow {
  host: string;
  // null = host has no audited dossier; rendered as "Unverified"
  jurisdiction: string | null;
  zdrMode: string | null;
  blendedPricePerM: number;
  avgTtftMs: number | null;
  uptime7dPct: number | null;
}

export interface MatrixModel {
  id: string;
  label: string;
  rows: MatrixRow[];
}

const ZDR_TAG: Record<string, { label: string; cls: string }> = {
  default: { label: "Default ZDR", cls: "tag-ok" },
  self_serve: { label: "Self-serve ZDR", cls: "tag-ok" },
  opt_in: { label: "Opt-in ZDR", cls: "tag-accent" },
  approval_gated: { label: "Approval-gated ZDR", cls: "tag-accent" },
  none: { label: "No ZDR", cls: "tag-warn" },
  unclear: { label: "ZDR unclear", cls: "tag-warn" },
};

function money(n: number): string {
  return "$" + n.toFixed(2);
}

export default function CrossHostMatrix({ models }: { models: MatrixModel[] }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const active = models[activeIdx];

  return (
    <div className="matrix-frame">
      <div className="matrix-bar">
        <div className="m-tabs" role="tablist" aria-label="Cross-host model">
          {models.map((m, i) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={i === activeIdx}
              className={`m-tab${i === activeIdx ? " active" : ""}`}
              onClick={() => setActiveIdx(i)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className="num" style={{ fontSize: "13px", color: "var(--ink-2)" }}>
          Pricing verified hourly
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Host Provider</th>
              <th>Jurisdiction</th>
              <th>ZDR Mode</th>
              <th className="right">Blended $/M</th>
              <th className="right">Canary Fidelity</th>
              <th className="right">TTFT p50</th>
              <th className="right">7d Uptime</th>
            </tr>
          </thead>
          <tbody>
            {!active?.rows.length && (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: "28px", color: "var(--ink-2)", cursor: "default" }}>
                  No priced endpoints found for this model right now.
                </td>
              </tr>
            )}
            {active?.rows.map((r) => {
              const zdr = r.zdrMode ? ZDR_TAG[r.zdrMode] : null;
              return (
                <tr key={r.host}>
                  <td style={{ fontWeight: 600, color: "var(--ink)" }}>{r.host}</td>
                  <td>
                    {r.jurisdiction ? (
                      <span className="tag">{r.jurisdiction}</span>
                    ) : (
                      <span className="tag tag-warn">Unverified</span>
                    )}
                  </td>
                  <td>
                    {zdr ? (
                      <span className={`tag ${zdr.cls}`}>{zdr.label}</span>
                    ) : (
                      <span className="tag tag-warn">Unverified</span>
                    )}
                  </td>
                  <td className="right num" style={{ fontWeight: 600 }}>{money(r.blendedPricePerM)}</td>
                  <td className="right"><span className="pending-cell">canary pending</span></td>
                  <td className="right">
                    {r.avgTtftMs != null ? (
                      <span className="num" style={{ color: "var(--ink-2)" }}>{Math.round(r.avgTtftMs)}ms</span>
                    ) : (
                      <span className="pending-cell">probe pending</span>
                    )}
                  </td>
                  <td className="right">
                    {r.uptime7dPct != null ? (
                      <span className="num" style={{ color: "var(--ink-2)" }}>{r.uptime7dPct.toFixed(1)}%</span>
                    ) : (
                      <span className="pending-cell">probe pending</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
