"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [source, setSource] = useState<string | null>(null);

  // Capture acquisition source (?src=clawhub / ?src=hermes / etc.) for
  // per-channel attribution. Stored in Supabase user metadata at signup.
  useEffect(() => {
    const src = new URLSearchParams(window.location.search).get("src");
    if (src) {
      setSource(src);
      try { window.localStorage.setItem("ii_acquisition_source", src); } catch {}
    } else {
      try { setSource(window.localStorage.getItem("ii_acquisition_source")); } catch {}
    }
  }, []);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      setLoading(false);
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: source ? { acquisition_source: source } : undefined,
      },
    });

    if (error) {
      // Handle common Supabase auth errors with friendly messages
      let msg = error.message;
      if (msg.includes("rate limit")) {
        msg = "Too many signups attempted. Please try again in a few minutes, or contact us directly for an API key.";
      }
      setError(msg);
      setLoading(false);
      return;
    }

    setMessage("Check your email for a verification link.");
    setLoading(false);
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--bg)",
        padding: "20px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "400px",
          background: "var(--bg-card)",
          border: "1px solid var(--ink-3)",
          borderRadius: "8px",
          padding: "32px",
        }}
      >
        <h1
          style={{
            fontSize: "22px",
            fontWeight: 600,
            color: "var(--ink-2)",
            marginBottom: "4px",
          }}
        >
          Create your account
        </h1>
        <p
          style={{
            fontSize: "13px",
            color: "var(--ink-3)",
            marginBottom: "24px",
          }}
        >
          Get a free API key for the InferenceIndexer API. 10,000 requests/day.
        </p>

        {message && (
          <div
            style={{
              background: "var(--ok-bg)",
              border: "1px solid var(--ok-border)",
              borderRadius: "6px",
              padding: "12px 16px",
              marginBottom: "16px",
              fontSize: "13px",
              color: "var(--green)",
            }}
          >
            {message}
          </div>
        )}

        {error && (
          <div
            style={{
              background: "var(--warn-bg)",
              border: "1px solid var(--warn-border)",
              borderRadius: "6px",
              padding: "12px 16px",
              marginBottom: "16px",
              fontSize: "13px",
              color: "var(--red)",
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSignup}>
          <input
            type="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={{
              width: "100%",
              background: "var(--bg)",
              border: "1px solid var(--border-strong)",
              borderRadius: "6px",
              padding: "12px 14px",
              fontSize: "14px",
              color: "var(--ink-2)",
              marginBottom: "12px",
              outline: "none",
              boxSizing: "border-box",
            }}
          />
          <input
            type="password"
            placeholder="Password (min 8 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{
              width: "100%",
              background: "var(--bg)",
              border: "1px solid var(--border-strong)",
              borderRadius: "6px",
              padding: "12px 14px",
              fontSize: "14px",
              color: "var(--ink-2)",
              marginBottom: "16px",
              outline: "none",
              boxSizing: "border-box",
            }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              background: loading ? "var(--bg-hover)" : "var(--accent)",
              color: loading ? "var(--ink-3)" : "var(--bg)",
              border: "none",
              borderRadius: "6px",
              padding: "12px",
              fontSize: "14px",
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
              boxSizing: "border-box",
            }}
          >
            {loading ? "Creating..." : "Create account"}
          </button>
        </form>

        <p
          style={{
            fontSize: "12.5px",
            color: "var(--ink-3)",
            marginTop: "20px",
            textAlign: "center",
          }}
        >
          Already have an account?{" "}
          <a
            href="/login"
            style={{ color: "var(--accent)", textDecoration: "none" }}
          >
            Log in
          </a>
        </p>
      </div>
    </div>
  );
}
