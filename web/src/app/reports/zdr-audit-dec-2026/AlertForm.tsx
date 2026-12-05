"use client";

import { useState } from "react";

export default function AlertForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) {
      setState("error");
      setMessage("A valid email address is required.");
      return;
    }
    setState("loading");
    try {
      const res = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source_page: "/reports/zdr-audit-dec-2026" }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setState("ok");
        setMessage(data.message || "Subscribed.");
      } else {
        setState("error");
        setMessage(data?.error?.message || "Could not subscribe. Try again later.");
      }
    } catch {
      setState("error");
      setMessage("Could not subscribe. Try again later.");
    }
  }

  if (state === "ok") {
    return (
      <div style={{ fontSize: "14px", color: "var(--ok)", fontWeight: 600, maxWidth: "360px" }}>
        {message}
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@company.com"
        required
        style={{
          background: "var(--bg)",
          border: "1px solid var(--ink-3)",
          borderRadius: "8px",
          padding: "10px 14px",
          fontSize: "14px",
          color: "var(--ink)",
          width: "240px",
          fontFamily: "inherit",
        }}
      />
      <button
        type="submit"
        disabled={state === "loading"}
        style={{
          background: "var(--ink)",
          color: "var(--bg)",
          border: "none",
          borderRadius: "8px",
          padding: "10px 18px",
          fontSize: "14px",
          fontWeight: 600,
          cursor: state === "loading" ? "wait" : "pointer",
          fontFamily: "inherit",
        }}
      >
        {state === "loading" ? "Signing up..." : "Get alerts"}
      </button>
      {state === "error" && (
        <div style={{ width: "100%", fontSize: "13px", color: "var(--warn)" }}>{message}</div>
      )}
    </form>
  );
}
