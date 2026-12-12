"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getAlertSubscribers,
  deleteAlertSubscriber,
  AlertSubscribers,
} from "@/lib/admin-api";

function csvEscape(v: string): string {
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function downloadCsv(subs: NonNullable<AlertSubscribers>["subscribers"]) {
  const lines = ["email,source_page,created_at"];
  for (const s of subs) {
    lines.push([csvEscape(s.email), csvEscape(s.source_page), s.created_at ?? ""].join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `alert-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function AlertsClient({
  initial,
  error,
}: {
  initial: AlertSubscribers | null;
  error: string | null;
}) {
  const [data, setData] = useState<AlertSubscribers | null>(initial);
  const [err, setErr] = useState<string | null>(error || null);
  const [busy, setBusy] = useState<string | null>(null); // email being deleted
  const [lastRefreshed, setLastRefreshed] = useState(new Date());

  const load = useCallback(async () => {
    try {
      const d = await getAlertSubscribers();
      setData(d);
      setErr(null);
      setLastRefreshed(new Date());
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const remove = async (email: string) => {
    setBusy(email);
    try {
      await deleteAlertSubscriber(email);
      setData((d) =>
        d
          ? { count: Math.max(0, d.count - 1), subscribers: d.subscribers.filter((s) => s.email !== email) }
          : d
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const subs = data?.subscribers ?? [];

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 20,
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, color: "var(--text-heading)", margin: 0 }}>
            Alert Subscribers
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 4 }}>
            DPA &amp; drift alert signups from the homepage. Refreshed{" "}
            {lastRefreshed.toLocaleTimeString()} · auto-refreshes every 60s
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={() => downloadCsv(subs)}
            disabled={!subs.length}
            style={{
              padding: "8px 16px",
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              borderRadius: 8,
              color: "var(--text-body)",
              cursor: subs.length ? "pointer" : "not-allowed",
              opacity: subs.length ? 1 : 0.5,
            }}
          >
            Export CSV
          </button>
          <button
            onClick={load}
            style={{
              padding: "8px 16px",
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              borderRadius: 8,
              color: "var(--text-body)",
              cursor: "pointer",
            }}
          >
            Refresh now
          </button>
        </div>
      </div>

      {err && (
        <div
          style={{
            padding: "10px 14px",
            border: "1px solid var(--red, #ef4444)",
            borderRadius: 8,
            color: "var(--red, #ef4444)",
            marginBottom: 16,
            fontSize: 13,
          }}
        >
          {err}
        </div>
      )}

      <div
        style={{
          border: "1px solid var(--border-card)",
          borderRadius: 8,
          overflow: "hidden",
          background: "var(--bg-card)",
        }}
      >
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr>
              {["Email", "Source page", "Signed up", ""].map((h) => (
                <th
                  key={h}
                  style={{
                    textAlign: "left",
                    padding: "10px 14px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--text-secondary)",
                    borderBottom: "1px solid var(--border-card)",
                    background: "var(--bg-card-alt, var(--bg-card))",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!subs.length && (
              <tr>
                <td
                  colSpan={4}
                  style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)" }}
                >
                  No subscribers yet.
                </td>
              </tr>
            )}
            {subs.map((s) => (
              <tr key={s.email}>
                <td style={{ padding: "10px 14px", color: "var(--text-body)" }}>{s.email}</td>
                <td style={{ padding: "10px 14px", color: "var(--text-secondary)" }}>
                  {s.source_page || "/"}
                </td>
                <td style={{ padding: "10px 14px", color: "var(--text-secondary)" }}>
                  {s.created_at ? new Date(s.created_at).toLocaleString() : "-"}
                </td>
                <td style={{ padding: "10px 14px", textAlign: "right" }}>
                  <button
                    onClick={() => remove(s.email)}
                    disabled={busy === s.email}
                    style={{
                      border: "1px solid var(--border-card)",
                      background: "transparent",
                      color: "var(--red, #ef4444)",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 12,
                      cursor: busy === s.email ? "wait" : "pointer",
                    }}
                  >
                    {busy === s.email ? "..." : "Delete"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p style={{ color: "var(--text-secondary)", fontSize: 12, marginTop: 14 }}>
        {data?.count ?? 0} subscriber{data?.count === 1 ? "" : "s"} · stored in{" "}
        <code>trust_alert_subscribers</code> · deleted rows are gone immediately.
      </p>
    </div>
  );
}
