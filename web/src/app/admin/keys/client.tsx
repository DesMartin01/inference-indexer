"use client";

import { useEffect, useState } from "react";

interface KeyStatus {
  provider: string;
  key_env: string;
  present: boolean;
  hint: string;
}

export function KeysClient({
  initial,
  initialError,
}: {
  initial: KeyStatus[];
  initialError: string | null;
}) {
  const [keys, setKeys] = useState<KeyStatus[]>(initial);
  const [bootError, setBootError] = useState<string | null>(initialError);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = () => {
    fetch("/admin/api/v1/admin/probe-keys", { cache: "no-store" })
      .then((r) => {
        if (r.status === 401) {
          setError("Session expired. Go to /admin/login and sign in again.");
          return null;
        }
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => { if (d) setKeys(d.providers || []); })
      .catch((e) => setError(`Failed to load key status: ${e.message}`));
  };

  useEffect(() => { load(); }, []);

  const save = async (provider: string) => {
    const key = (inputs[provider] || "").trim();
    if (!key) {
      setError(`Enter a key for ${provider} first.`);
      return;
    }
    setBusy(provider);
    setMsg("");
    setError("");
    try {
      const res = await fetch("/admin/api/v1/admin/probe-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, key }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || String(res.status));
      }
      setMsg(`${provider} key saved. The hourly probe/eval crons pick it up on their next run.`);
      setInputs((p) => ({ ...p, [provider]: "" }));
      load();
    } catch (e) {
      setError(`Save failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>Probe API Keys</h1>
      <p style={{ color: "var(--text-secondary)", fontSize: 13, marginBottom: 16 }}>
        Keys feed the hourly latency probes and the daily eval/canary runner. Saved keys
        land in the runner env immediately and are never displayed again (only a short
        hint is shown). Get free-tier keys from each provider&apos;s console.
      </p>
      {msg && <p style={{ color: "var(--green, #5cd69b)", fontSize: 13 }}>{msg}</p>}
      {(error || bootError) && <p style={{ color: "#f0b85c", fontSize: 13 }}>{error || bootError}</p>}

      {keys.map((k) => (
        <div
          key={k.provider}
          style={{
            border: "1px solid var(--border-card)", borderRadius: 10,
            padding: 14, marginBottom: 10, background: "var(--bg-card)",
            display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
          }}
        >
          <div style={{ minWidth: 150 }}>
            <strong style={{ fontSize: 14 }}>{k.provider}</strong>
            <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{k.key_env}</div>
          </div>
          <span style={{ fontSize: 12, color: k.present ? "var(--green, #5cd69b)" : "#f0b85c", minWidth: 90 }}>
            {k.present ? `set (${k.hint})` : "missing"}
          </span>
          <input
            type="password"
            placeholder={k.present ? "replace key..." : "paste key..."}
            value={inputs[k.provider] || ""}
            onChange={(e) => setInputs((p) => ({ ...p, [k.provider]: e.target.value }))}
            style={{
              flex: 1, minWidth: 220, padding: "8px 10px", borderRadius: 6,
              border: "1px solid var(--border-card)", background: "var(--bg)",
              color: "var(--ink)", fontSize: 13,
            }}
          />
          <button
            onClick={() => save(k.provider)}
            disabled={busy === k.provider}
            style={{
              padding: "8px 16px", background: "var(--accent)", color: "#0c0e12",
              border: "none", borderRadius: 6, fontWeight: 600, cursor: busy === k.provider ? "wait" : "pointer",
            }}
          >
            {busy === k.provider ? "Saving..." : "Save"}
          </button>
        </div>
      ))}
    </div>
  );
}
