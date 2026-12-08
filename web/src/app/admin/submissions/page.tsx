import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminCookie, adminCookieStatus } from "@/lib/admin-auth";
import { getSubmissions, PendingSubmission } from "@/lib/admin-api";
import { SubmissionsClient } from "./client";

export const dynamic = "force-dynamic";

export default async function SubmissionsPage() {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  const sessionStatus = adminCookieStatus(cookieHeader);

  if (!sessionStatus.valid) {
    redirect("/admin/login");
  }

  let initial: PendingSubmission[] = [];
  let initialError: string | null = null;
  try {
    const d = await getSubmissions();
    initial = d.submissions || [];
  } catch (e) {
    initialError = (e as Error).message;
  }

  return (
    <div>
      <h1 style={{ fontSize: 24, color: "var(--text-heading)", marginBottom: 6 }}>
        Provider Submissions
      </h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: 24 }}>
        Review providers that submitted their pricing endpoint. Approved
        providers go live as tracked providers.
      </p>
      <SubmissionsClient initial={initial} initialError={initialError} />
    </div>
  );
}
