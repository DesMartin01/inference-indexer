"use client";

// Compact alerts signup for embedding on content pages (model detail, etc).
// Same endpoint and behaviour as the homepage AlertsSignup, but the
// source_page is passed in as a prop so the admin alert list can attribute
// which page captured the subscriber. Posts to the same-origin SSR proxy
// /api/alerts/subscribe -> POST /v1/alerts/subscribe.

import { useState } from "react";

export default function AlertsSignupInline({ sourcePage }: { sourcePage: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [feedback, setFeedback] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === "loading") return;
    setState("loading");
    setFeedback("");
    try {
      const res = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), source_page: sourcePage }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setState("ok");
        setFeedback(data.message || "Subscribed.");
        setEmail("");
      } else {
        setState("error");
        setFeedback(
          data?.detail?.error?.message ||
            data?.error?.message ||
            "Could not subscribe right now. Please try again."
        );
      }
    } catch {
      setState("error");
      setFeedback("Could not subscribe right now. Please try again.");
    }
  };

  return (
    <div>
      <form onSubmit={submit} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          type="email"
          required
          placeholder="work@company.com"
          aria-label="Work email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{
            flex: "1 1 200px",
            fontFamily: "var(--font-plex-sans), sans-serif",
            fontSize: "13px",
            padding: "8px 12px",
            borderRadius: 4,
            border: "1px solid var(--ink-3)",
            background: "var(--bg-code)",
            color: "var(--ink)",
            outline: "none",
          }}
        />
        <button
          type="submit"
          disabled={state === "loading"}
          style={{
            fontFamily: "var(--font-plex-sans), sans-serif",
            fontSize: "13px",
            fontWeight: 550,
            padding: "8px 16px",
            borderRadius: 4,
            border: "1px solid var(--accent)",
            background: "var(--accent)",
            color: "var(--bg)",
            cursor: state === "loading" ? "wait" : "pointer",
          }}
        >
          {state === "loading" ? "Subscribing…" : "Alert me"}
        </button>
      </form>
      {state === "ok" ? (
        <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--green)" }}>{feedback}</p>
      ) : state === "error" ? (
        <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--red)" }}>{feedback}</p>
      ) : (
        <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--ink-3)" }}>
          Price moves and policy changes for tracked models. Unsubscribe in one click.
        </p>
      )}
    </div>
  );
}
