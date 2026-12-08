import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminCookie } from "@/lib/admin-auth";
import Link from "next/link";

export const metadata: Metadata = {
  title: "InferenceIndexer Admin",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Server-side auth check on every /admin request.
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  const authed = isAdminCookie(cookieHeader);

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "16px 32px",
          borderBottom: "1px solid var(--border-card)",
          background: "var(--bg-card)",
        }}
      >
        <Link
          href="/admin"
          style={{ fontWeight: 600, color: "var(--text-heading)", fontSize: 15 }}
        >
          InferenceIndexer <span style={{ color: "var(--accent)" }}>Admin</span>
        </Link>
        {authed && (
          <nav style={{ display: "flex", gap: 20, alignItems: "center" }}>
            <Link href="/admin/feeds" style={{ fontSize: 13 }}>
              Feed Status
            </Link>
            <Link href="/admin/pricing" style={{ fontSize: 13 }}>
              Price Compare
            </Link>
            <Link href="/admin/submissions" style={{ fontSize: 13 }}>
              Submissions
            </Link>
            <Link href="/admin/api-usage" style={{ fontSize: 13 }}>
              API Usage
            </Link>
            {/* Logout must NOT be a <Link>: Next.js prefetches <Link> targets in
                the viewport, and the logout route handler deletes the session
                cookie. Prefetching it silently logged the owner out seconds
                after login (8 Dec 2026). A form POST is never prefetched. */}
            <form method="POST" action="/admin/logout">
              <button
                type="submit"
                style={{
                  fontSize: 13,
                  color: "var(--text-muted)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                  fontFamily: "inherit",
                }}
              >
                Logout
              </button>
            </form>
          </nav>
        )}
      </div>
      <main style={{ padding: "28px 32px" }}>{children}</main>
    </div>
  );
}