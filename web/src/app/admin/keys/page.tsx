import { cookies } from "next/headers";
import { isAdminCookie, adminCookieStatus } from "@/lib/admin-auth";
import { getProbeKeys, ProbeKeyStatus } from "@/lib/admin-api";
import { KeysClient } from "./client";

export const dynamic = "force-dynamic";

export default async function KeysPage() {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  const status = adminCookieStatus(cookieHeader);

  if (!status.valid) {
    return (
      <div style={{ maxWidth: 700 }}>
        <h1 style={{ fontSize: 22, marginBottom: 8 }}>Session check failed</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 14, marginBottom: 16 }}>
          The server could not verify your admin session. Details:
        </p>
        <ul style={{ color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.8 }}>
          <li>Cookies visible to the server: {status.count === 0 ? "none" : status.count}</li>
          {status.cookies.map((c, i) => (
            <li key={i}>
              cookie #{c.index}: {c.valid ? "valid" : `rejected (${c.reason})`}
              {c.age_minutes !== null ? `, age ${Math.round(c.age_minutes / 60)}h` : ""}
            </li>
          ))}
          <li>
            Fix: open{" "}
            <a href="/admin/logout" style={{ color: "var(--accent)" }}>/admin/logout</a>
            , then sign in again.
          </li>
        </ul>
      </div>
    );
  }

  let initial: ProbeKeyStatus[] = [];
  let initialError: string | null = null;
  try {
    const d = await getProbeKeys();
    initial = d.providers || [];
  } catch (e) {
    initialError = (e as Error).message;
  }

  return <KeysClient initial={initial} initialError={initialError} />;
}
