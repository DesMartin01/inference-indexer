"use client";

import { useEffect, useState } from "react";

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
}

function srcUrl(u: string | { url?: string }): string {
  return typeof u === "string" ? u : u?.url || "";
}

export default function DpasPage() {
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [summary, setSummary] = useState({ count: 0, verified: 0, pending: 0 });
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = () => {
    fetch("/admin/api/v1/admin/compliance", { cache: "no-store" })
      .then((r) => {
        if (r.status === 401) {
          setError("Session expired or not signed in. Go to /admin/login and sign in again.");
          throw new Error("401");
        }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        setDossiers(d.dossiers || []);
        setSummary({ count: d.count, verified: d.verified, pending: d.pending });
        setChecked(new Set((d.dossiers || []).filter((x: Dossier) => x.human_verified).map((x: Dossier) => x.provider_name)));
      })
      .catch((e) => setError(`Failed to load dossiers: ${e.message}`));
  };

  useEffect(load, []);

  const toggle = (name: string) => {
    const next = new Set(checked);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setChecked(next);
  };

  const signOff = async () => {
    const pending = [...checked].filter((n) => !dossiers.find((d) => d.provider_name === n)?.human_verified);
    if (!pending.length) {
      setMsg("Nothing new selected to verify.");
      return;
    }
    setBusy(true);
    setMsg("");
    setError("");
    try {
      const res = await fetch("/admin/api/v1/admin/compliance/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: pending, reviewer: "des" }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setMsg(`Signed off ${pending.length}: ${pending.join(", ")}`);
      load();
    } catch (e) {
      setError(`Sign-off failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 1100 }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>DPA Dossier Review</h1>
      <p style={{ color: "var(--text-secondary)", fontSize: 13, marginBottom: 16 }}>
        {summary.count} dossiers &middot; {summary.verified} verified &middot; {summary.pending} pending.
        Tick the ones you have checked against the provider&apos;s live DPA, then sign off.
        Sign-off stamps verified_at and publishes the receipt as human-verified.
      </p>

      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
        <button
          onClick={signOff}
          disabled={busy}
          style={{
            padding: "8px 18px", background: "var(--accent)", color: "#0c0e12",
            border: "none", borderRadius: 8, fontWeight: 600, cursor: busy ? "wait" : "pointer",
          }}
        >
          {busy ? "Signing off..." : `Sign off selected (${checked.size})`}
        </button>
        {msg && <span style={{ color: "var(--green, #5cd69b)", fontSize: 13 }}>{msg}</span>}
        {error && <span style={{ color: "#f0b85c", fontSize: 13 }}>{error}</span>}
      </div>

      {dossiers.map((d) => {
        const urls = d.source_urls.map(srcUrl).filter(Boolean);
        return (
          <div
            key={d.provider_name}
            style={{
              border: "1px solid var(--border-card)", borderRadius: 10,
              padding: 16, marginBottom: 12, background: "var(--bg-card)",
              opacity: d.human_verified ? 0.75 : 1,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
              <input type="checkbox" checked={checked.has(d.provider_name)} onChange={() => toggle(d.provider_name)} />
              <strong style={{ fontSize: 16 }}>{d.provider_name}</strong>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                tier {d.tier} &middot; {d.entity_country} &middot; EU entity: {String(d.eu_entity)} &middot; {d.intermediary_chain}
              </span>
              {d.human_verified ? (
                <span style={{ fontSize: 12, color: "var(--green, #5cd69b)", marginLeft: "auto" }}>
                  verified by {d.verified_by} at {d.verified_at?.slice(0, 16).replace("T", " ")}
                </span>
              ) : (
                <span style={{ fontSize: 12, color: "#f0b85c", marginLeft: "auto" }}>pending review</span>
              )}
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
            <div style={{ fontSize: 12 }}>
              Sources:{" "}
              {urls.map((u, i) => (
                <a key={i} href={u} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", marginRight: 10, wordBreak: "break-all" }}>
                  {u.length > 70 ? u.slice(0, 70) + "..." : u}
                </a>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
