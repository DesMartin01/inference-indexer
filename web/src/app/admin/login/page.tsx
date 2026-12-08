"use client";

import { useState } from "react";

export default function AdminLoginPage() {
  const [loading, setLoading] = useState(false);

  // Native form POST to /admin/api/login. The route detects form content-type,
  // sets the session cookie, and 303-redirects to /admin. The browser handles
  // Set-Cookie on a navigation response unconditionally (fetch()-based logins
  // have been unreliable in some Brave configurations: the cookie was dropped).
  const err = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("e")
    : null;
  const errMsg =
    err === "wrong" ? "Incorrect password." : err === "rate" ? "Too many attempts. Try again in a moment." : null;

  return (
    <div style={{ maxWidth: 400, margin: "60px auto" }}>
      <h1 style={{ fontSize: 26, color: "var(--text-heading)", marginBottom: 8 }}>
        Admin Access
      </h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: 24 }}>
        This area is private. Enter the admin password to continue.
      </p>
      <form method="POST" action="/admin/api/login" onSubmit={() => setLoading(true)}>
        <label
          style={{
            display: "block",
            fontSize: 13,
            color: "var(--text-secondary)",
            marginBottom: 6,
          }}
        >
          Password
        </label>
        <input
          type="password"
          name="password"
          required
          autoFocus
          style={{
            width: "100%",
            padding: 12,
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: 8,
            color: "var(--text-heading)",
            fontSize: 15,
            marginBottom: 16,
          }}
        />
        {errMsg && (
          <p style={{ color: "var(--red)", fontSize: 13, marginBottom: 16 }}>{errMsg}</p>
        )}
        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%",
            padding: 12,
            background: "var(--accent)",
            color: "var(--bg)",
            border: "none",
            borderRadius: 8,
            fontWeight: 600,
            cursor: loading ? "default" : "pointer",
            opacity: loading ? 0.6 : 1,
          }}
        >
          {loading ? "Checking..." : "Unlock Admin"}
        </button>
      </form>
    </div>
  );
}
