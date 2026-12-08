"use client";

import { useEffect, useState } from "react";

/**
 * Cookie self-test for the owner's browser. Writes a first-party test cookie
 * with document.cookie, reads it back, then asks the server what it saw via
 * /admin/api/whoami. Shows every result on one page. No admin auth required.
 */
export default function CookieTestPage() {
  const [steps, setSteps] = useState<string[]>([]);
  const [whoami, setWhoami] = useState<string>("");

  const push = (s: string) => setSteps((p) => [...p, s]);

  useEffect(() => {
    // Step 1: can JS set a cookie at all?
    const before = document.cookie;
    push(`1. document.cookie before test: ${before || "(empty)"}`);
    document.cookie = "ii_cookie_test=alive; path=/; max-age=600; SameSite=Lax";
    const after = document.cookie;
    const stored = after.includes("ii_cookie_test=alive");
    push(`2. JS cookie write + read-back: ${stored ? "OK - browser stores cookies" : "FAILED - browser is dropping cookies for this site"}`);

    // Step 2: what does the server see on a same-origin fetch?
    fetch("/admin/api/whoami", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setWhoami(JSON.stringify(d, null, 2));
        push(`3. Server view via fetch: admin cookies visible to server = ${d.admin_cookie.count}`);
      })
      .catch((e) => push(`3. whoami fetch failed: ${e.message}`));
  }, []);

  return (
    <div style={{ maxWidth: 760, margin: "40px auto" }}>
      <h1 style={{ fontSize: 22, marginBottom: 12 }}>Cookie self-test</h1>
      <ol style={{ color: "var(--text-secondary)", fontSize: 14, lineHeight: 2 }}>
        {steps.map((s, i) => (
          <li key={i} style={{ color: s.includes("FAILED") || s.includes("= 0") ? "#f0b85c" : undefined }}>
            {s}
          </li>
        ))}
      </ol>
      {whoami && (
        <>
          <h2 style={{ fontSize: 16, margin: "16px 0 8px" }}>Server response (whoami)</h2>
          <pre
            style={{
              background: "var(--bg)", padding: 12, borderRadius: 8, fontSize: 12,
              whiteSpace: "pre-wrap", color: "var(--text-secondary)",
            }}
          >
            {whoami}
          </pre>
        </>
      )}
    </div>
  );
}
