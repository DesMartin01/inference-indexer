"use client";

// DPA & drift alerts signup (homepage block 8). Posts to the same-origin SSR
// proxy /api/alerts/subscribe, which forwards to POST /v1/alerts/subscribe.
// Feedback copy comes from the API response; no invented promises.

import { useState } from "react";

export default function AlertsSignup() {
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
        body: JSON.stringify({ email: email.trim(), source_page: "/" }),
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
      <form className="alert-form" onSubmit={submit}>
        <input
          className="alert-input"
          type="email"
          required
          placeholder="work@company.com"
          aria-label="Work email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn btn-primary btn-lg" type="submit" disabled={state === "loading"}>
          {state === "loading" ? "Subscribing" : "Subscribe Free"}
        </button>
      </form>
      {state === "ok" ? (
        <p className="alert-note" style={{ color: "var(--ok)" }}>{feedback}</p>
      ) : state === "error" ? (
        <p className="alert-note" style={{ color: "var(--warn)" }}>{feedback}</p>
      ) : (
        <p className="alert-note">
          Informational audit feed, not legal advice. Zero provider sponsorships. Unsubscribe in one click.
        </p>
      )}
    </div>
  );
}
