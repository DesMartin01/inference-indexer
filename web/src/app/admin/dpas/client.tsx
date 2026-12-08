"use client";

import { useEffect, useState } from "react";

interface HistoryEntry {
  action: string;
  reviewer: string;
  at: string;
  note?: string | null;
  zdr_mode?: string;
}

interface Dossier {
  provider_name: string;
  tier: number;
  entity_country: string;
  eu_entity: boolean;
  zdr_mode: string;
  abuse_log_days: number | null;
  forwarding_carveout: boolean;
  training_default: string;
  intermediary_chain: string;
  onboarding_friction: string;
  exact_clause_quote: string;
  zdr_exceptions: string | null;
  source_urls: Array<string | { url?: string }>;
  human_verified: boolean;
  verified_by: string | null;
  verified_at: string | null;
  review_status: string;
  review_note: string | null;
  review_history: HistoryEntry[];
}

const ZDR_MODES: Array<{ value: string; label: string }> = [
  { value: "default", label: "Default ZDR (on by default, no action needed)" },
  { value: "self_serve", label: "Self-serve ZDR (toggle in dashboard)" },
  { value: "opt_in", label: "Opt-in ZDR (manual toggle / request)" },
  { value: "approval_gated", label: "Approval-gated ZDR (sales process)" },
  { value: "none", label: "No ZDR" },
  { value: "unclear", label: "Unclear (conflicting sources)" },
];

const ZDR_STRENGTH: Record<string, number> = {
  default: 0, self_serve: 1, opt_in: 2, approval_gated: 3, none: 4, unclear: 5,
};

function zdrBadgeStyle(mode: string): React.CSSProperties {
  const strong = mode === "default" || mode === "self_serve";
  const mid = mode === "opt_in" || mode === "approval_gated";
  return {
    fontSize: 11.5, fontWeight: 600, padding: "2px 8px", borderRadius: 4,
    whiteSpace: "nowrap",
    color: strong ? "#5cd69b" : mid ? "#f0b85c" : "#8a8a8a",
    background: strong ? "rgba(92,214,155,0.08)" : mid ? "rgba(240,184,92,0.08)" : "#131316",
    border: `1px solid ${strong ? "rgba(92,214,155,0.4)" : mid ? "rgba(240,184,92,0.4)" : "#2a2a2a"}`,
  };
}

function srcUrl(u: string | { url?: string }): string {
  return typeof u === "string" ? u : u?.url || "";
}

export function DpasClient({
  initial,
  initialError,
}: {
  initial: Dossier[];
  initialError: string | null;
}) {
  const [dossiers, setDossiers] = useState<Dossier[]>(initial);
  const [summary, setSummary] = useState({
    count: initial.length,
    verified: initial.filter((d) => d.human_verified).length,
    pending: initial.filter((d) => !d.human_verified && d.review_status !== "rejected").length,
  });
  const [bootError, setBootError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState<string>("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [zdrFilter, setZdrFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  // per-dossier editing state
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [zdrDrafts, setZdrDrafts] = useState<Record<string, string>>({});

  const load = () => {
    fetch("/admin/api/v1/admin/compliance", { cache: "no-store" })
      .then((r) => {
        if (r.status === 401) {
          setError("Session expired. Go to /admin/login and sign in again.");
          return null;
        }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        if (!d) return;
        setDossiers(d.dossiers || []);
        setSummary({ count: d.count, verified: d.verified, pending: d.pending });
        // seed zdr drafts with current values
        const z: Record<string, string> = {};
        (d.dossiers || []).forEach((x: Dossier) => { z[x.provider_name] = x.zdr_mode; });
        setZdrDrafts(z);
      })
      .catch((e) => setError(`Failed to load dossiers: ${e.message}`));
  };

  useEffect(() => { load(); }, []);

  const act = async (
    provider: string,
    action: "verify" | "unverify" | "reject" | "annotate" | "set_zdr" | "reopen",
    extra: Record<string, unknown> = {}
  ) => {
    setBusy(provider + action);
    setMsg("");
    setError("");
    try {
      const res = await fetch("/admin/api/v1/admin/compliance/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: [provider], action, reviewer: "des", ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || String(res.status));
      setMsg(`${provider}: ${action} done`);
      load();
    } catch (e) {
      setError(`${provider} ${action} failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy("");
    }
  };

  const shown = dossiers.filter((d) => {
    if (statusFilter === "verified" && !d.human_verified) return false;
    if (statusFilter === "pending" && d.human_verified) return false;
    if (statusFilter === "rejected" && d.review_status !== "rejected") return false;
    if (zdrFilter !== "all" && d.zdr_mode !== zdrFilter) return false;
    return true;
  });

  return (
    <div style={{ maxWidth: 1100 }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>DPA Dossier Review</h1>
      <p style={{ color: "var(--text-secondary)", fontSize: 13, marginBottom: 16 }}>
        {summary.count} dossiers &middot; {summary.verified} verified &middot; {summary.pending} pending.
        Check each against the provider's live DPA, then verify, reclassify ZDR, annotate or reject.
        Every action is logged to the dossier's review history.
      </p>

      <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          Status:{" "}
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
            style={{ background: "var(--bg-card)", color: "var(--text-heading)", border: "1px solid var(--border-card)", borderRadius: 6, padding: "4px 8px" }}>
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
        <label style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          ZDR mode:{" "}
          <select value={zdrFilter} onChange={(e) => setZdrFilter(e.target.value)}
            style={{ background: "var(--bg-card)", color: "var(--text-heading)", border: "1px solid var(--border-card)", borderRadius: 6, padding: "4px 8px" }}>
            <option value="all">All</option>
            {ZDR_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        {msg && <span style={{ color: "var(--green, #5cd69b)", fontSize: 13 }}>{msg}</span>}
        {(error || bootError) && <span style={{ color: "#f0b85c", fontSize: 13 }}>{error || bootError}</span>}
      </div>

      {shown.map((d) => {
        const urls = d.source_urls.map(srcUrl).filter(Boolean);
        const zdrDraft = zdrDrafts[d.provider_name] ?? d.zdr_mode;
        const zdrChanged = zdrDraft !== d.zdr_mode;
        const noteDraft = noteDrafts[d.provider_name] ?? "";
        return (
          <div
            key={d.provider_name}
            style={{
              border: `1px solid ${d.review_status === "rejected" ? "rgba(240,107,107,0.45)" : "var(--border-card)"}`,
              borderRadius: 10,
              padding: 16, marginBottom: 12, background: "var(--bg-card)",
              opacity: d.human_verified ? 0.85 : 1,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 16 }}>{d.provider_name}</strong>
              <span style={zdrBadgeStyle(d.zdr_mode)}>
                {ZDR_MODES.find((m) => m.value === d.zdr_mode)?.label ?? d.zdr_mode}
              </span>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                tier {d.tier} &middot; {d.entity_country} &middot; EU entity: {String(d.eu_entity)} &middot; {d.intermediary_chain}
              </span>
              <span style={{ fontSize: 12, marginLeft: "auto", whiteSpace: "nowrap" }}>
                {d.human_verified ? (
                  <span style={{ color: "var(--green, #5cd69b)" }}>
                    verified by {d.verified_by} at {d.verified_at?.slice(0, 16).replace("T", " ")}
                  </span>
                ) : d.review_status === "rejected" ? (
                  <span style={{ color: "#f06b6b" }}>rejected</span>
                ) : (
                  <span style={{ color: "#f0b85c" }}>pending review</span>
                )}
              </span>
            </div>
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              <strong>ZDR mode:</strong> {d.zdr_mode} &middot; abuse logs: {d.abuse_log_days ?? "?"}d &middot;{" "}
              forwarding carve-out: {String(d.forwarding_carveout)} &middot; training default: {d.training_default}
            </div>
            <code style={{ display: "block", background: "var(--bg)", padding: 10, borderRadius: 6, fontSize: 12, whiteSpace: "pre-wrap", marginBottom: 6 }}>
              {d.exact_clause_quote}
            </code>
            {d.zdr_exceptions && (
              <div style={{ fontSize: 12, color: "#f0b85c", marginBottom: 6 }}>
                Exceptions: {d.zdr_exceptions}
              </div>
            )}
            {d.review_note && (
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>
                <strong>Note:</strong> {d.review_note}
              </div>
            )}
            {d.review_history.length > 0 && (
              <details style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>
                <summary style={{ cursor: "pointer" }}>Review history ({d.review_history.length})</summary>
                <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
                  {d.review_history.map((h, i) => (
                    <li key={i}>
                      {h.at?.slice(0, 16).replace("T", " ")} &middot; {h.action}
                      {h.zdr_mode ? ` -> ${h.zdr_mode}` : ""} &middot; {h.reviewer}
                      {h.note ? `: ${h.note}` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div style={{ fontSize: 12, marginBottom: 10 }}>
              Sources:{" "}
              {urls.map((u, i) => (
                <a key={i} href={u} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", marginRight: 10, wordBreak: "break-all" }}>
                  {u.length > 70 ? u.slice(0, 70) + "..." : u}
                </a>
              ))}
            </div>

            {/* ZDR reclassification */}
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
              <select
                value={zdrDraft}
                onChange={(e) => setZdrDrafts({ ...zdrDrafts, [d.provider_name]: e.target.value })}
                style={{ background: "var(--bg)", color: "var(--text-heading)", border: "1px solid var(--border-card)", borderRadius: 6, padding: "5px 8px", fontSize: 12.5 }}
              >
                {ZDR_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <button
                onClick={() => act(d.provider_name, "set_zdr", { zdr_mode: zdrDraft })}
                disabled={busy !== "" || !zdrChanged}
                style={{
                  padding: "5px 12px", fontSize: 12.5, borderRadius: 6, cursor: busy || !zdrChanged ? "default" : "pointer",
                  background: zdrChanged ? "var(--accent)" : "var(--bg)", color: zdrChanged ? "#0c0e12" : "var(--text-secondary)",
                  border: "1px solid var(--border-card)", opacity: busy ? 0.6 : 1,
                }}
              >
                {busy === d.provider_name + "set_zdr" ? "Saving..." : zdrChanged ? `Reclassify to ${zdrDraft}` : "ZDR unchanged"}
              </button>
            </div>

            {/* Note annotate */}
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="Add a review note..."
                value={noteDraft}
                onChange={(e) => setNoteDrafts({ ...noteDrafts, [d.provider_name]: e.target.value })}
                style={{ flex: 1, minWidth: 220, background: "var(--bg)", color: "var(--text-heading)", border: "1px solid var(--border-card)", borderRadius: 6, padding: "5px 10px", fontSize: 12.5 }}
              />
              <button
                onClick={() => act(d.provider_name, "annotate", { note: noteDraft })}
                disabled={busy !== "" || !noteDraft.trim()}
                style={{
                  padding: "5px 12px", fontSize: 12.5, borderRadius: 6, cursor: busy || !noteDraft.trim() ? "default" : "pointer",
                  background: "var(--bg)", color: noteDraft.trim() ? "var(--text-heading)" : "var(--text-secondary)",
                  border: "1px solid var(--border-card)", opacity: busy ? 0.6 : 1,
                }}
              >
                {busy === d.provider_name + "annotate" ? "Saving..." : "Save note"}
              </button>
            </div>

            {/* Verify / Unverify / Reject */}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {!d.human_verified && d.review_status !== "rejected" && (
                <button
                  onClick={() => act(d.provider_name, "verify")}
                  disabled={busy !== ""}
                  style={{
                    padding: "6px 16px", background: "var(--accent)", color: "#0c0e12",
                    border: "none", borderRadius: 6, fontWeight: 600, fontSize: 12.5,
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  {busy === d.provider_name + "verify" ? "Signing off..." : "Sign off (verify)"}
                </button>
              )}
              {d.human_verified && (
                <button
                  onClick={() => act(d.provider_name, "unverify")}
                  disabled={busy !== ""}
                  style={{
                    padding: "6px 16px", background: "var(--bg)", color: "var(--text-heading)",
                    border: "1px solid var(--border-card)", borderRadius: 6, fontSize: 12.5,
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  {busy === d.provider_name + "unverify" ? "Revoking..." : "Revoke verification"}
                </button>
              )}
              {d.review_status !== "rejected" && (
                <button
                  onClick={() => {
                    const note = (noteDrafts[d.provider_name] ?? "").trim() || window.prompt(`Why reject ${d.provider_name}'s dossier?`);
                    if (note) act(d.provider_name, "reject", { note });
                  }}
                  disabled={busy !== ""}
                  style={{
                    padding: "6px 16px", background: "var(--bg)", color: "#f06b6b",
                    border: "1px solid rgba(240,107,107,0.45)", borderRadius: 6, fontSize: 12.5,
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  {busy === d.provider_name + "reject" ? "Rejecting..." : "Reject"}
                </button>
              )}
              {d.review_status === "rejected" && (
                <button
                  onClick={() => act(d.provider_name, "reopen")}
                  disabled={busy !== ""}
                  style={{
                    padding: "6px 16px", background: "var(--bg)", color: "var(--text-heading)",
                    border: "1px solid var(--border-card)", borderRadius: 6, fontSize: 12.5,
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  Re-open
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
