import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookieStatus } from "@/lib/admin-auth";
import { getAlertSubscribers } from "@/lib/admin-api";
import { AlertsClient } from "./client";

export const revalidate = 0; // always fetch fresh

export default async function AlertsPage() {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  const sessionStatus = adminCookieStatus(cookieHeader);
  if (!sessionStatus.valid) {
    redirect("/admin/login");
  }

  let data;
  let error: string | null = null;
  try {
    data = await getAlertSubscribers();
  } catch (e) {
    error = (e as Error).message;
  }

  return <AlertsClient initial={data ?? null} error={error} />;
}
