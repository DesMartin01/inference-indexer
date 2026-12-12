import { NextRequest } from "next/server";

// Server-side admin API client. Admin endpoints are gated by the admin token
// (X-Admin-Token), NOT the SSR secret (Oct 22: sending X-SSR-Secret 401'd the
// whole admin section after the N1 auth split). This module only runs
// server-side.
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const ADMIN_TOKEN = process.env.II_ADMIN_TOKEN || "";  // server env only (N1)

export interface FeedSource {
  source: string;
  cadence: string;
  model_count: number;
  priced_count: number;
  endpoint_count: number;
  last_fetch: string | null;
  age_minutes: number | null;
  status: string;
  expected_cadence: string;
  stale: boolean;
}

export interface FeedStatus {
  generated_at: string;
  health: string;
  source_count: number;
  total_models_indexed: number;
  sources: FeedSource[];
  problem_count: number;
  problems: FeedSource[];
}

export interface PricePair {
  model_id: string;
  endpoint_provider: string;
  direct_blended: number;
  openrouter_blended: number;
  pct_diff: number;
  direct_input: number;
  direct_output: number;
  openrouter_input: number;
  openrouter_output: number;
}

export interface PriceCompare {
  generated_at: string;
  count: number;
  sort: string;
  order: string;
  pairs: PricePair[];
}

// Browser detection: in the browser there is no II_ADMIN_TOKEN (server-only
// env). Client components must go through the /admin/api proxy route, which
// injects the token server-side after checking the admin session cookie.
const IS_BROWSER = typeof window !== "undefined";

async function getJson<T>(endpoint: string): Promise<T> {
  const url = IS_BROWSER
    ? `/admin/api${endpoint}`
    : `${API_URL}${endpoint}`;
  const res = await fetch(url, {
    cache: "no-store",
    headers: IS_BROWSER ? {} : { "X-Admin-Token": ADMIN_TOKEN },
  });
  if (!res.ok) {
    throw new Error(`Admin API error: ${res.status} on ${endpoint}`);
  }
  return res.json() as Promise<T>;
}

export function getFeedStatus(): Promise<FeedStatus> {
  return getJson<FeedStatus>("/v1/admin/feeds");
}

// --- DPA/drift alert subscribers (homepage AlertsSignup capture) ---

export interface AlertSubscriber {
  email: string;
  source_page: string;
  created_at: string | null;
}

export interface AlertSubscribers {
  count: number;
  subscribers: AlertSubscriber[];
}

export function getAlertSubscribers(): Promise<AlertSubscribers> {
  return getJson<AlertSubscribers>("/v1/admin/alerts");
}

// POST through the same cookie-gated /admin/api proxy; method must be explicit.
export async function deleteAlertSubscriber(email: string): Promise<{ deleted: number; email: string }> {
  const url = IS_BROWSER ? `/admin/api/v1/admin/alerts/delete` : `${API_URL}/v1/admin/alerts/delete`;
  const res = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: {
      ...(IS_BROWSER ? {} : { "X-Admin-Token": ADMIN_TOKEN }),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    throw new Error(`Admin API error: ${res.status} on /v1/admin/alerts/delete`);
  }
  return res.json() as Promise<{ deleted: number; email: string }>;
}

export function getPriceCompare(
  sort = "abs_diff",
  order = "desc",
  minDiff = 0,
  provider?: string
): Promise<PriceCompare> {
  const q = new URLSearchParams();
  q.set("sort", sort);
  q.set("order", order);
  q.set("min_diff", String(minDiff));
  if (provider) q.set("provider", provider);
  return getJson<PriceCompare>(`/v1/admin/price-compare?${q.toString()}`);
}

// --- Provider submissions review queue (owner-only) ---

export interface PendingSubmission {
  id: number;
  provider_name: string;
  website: string;
  api_base_url: string;
  country: string;
  is_eu_sovereign: boolean;
  is_zdr: boolean;
  zdr_notes: string;
  contact_email: string;
  notes: string;
  status: string;
  created_at: string;
  integration_status?: string;
}

export interface SubmissionList {
  count: number;
  submissions: PendingSubmission[];
}

export function getSubmissions(status?: string): Promise<SubmissionList> {
  const q = status ? `?status=${status}` : "";
  return getJson<SubmissionList>(`/v1/providers/submissions${q}`);
}

export async function reviewSubmission(
  id: number,
  decision: { status: "approved" | "rejected"; is_zdr?: boolean; is_eu_sovereign?: boolean }
): Promise<{ id: number; status: string }> {
  const res = await fetch(`${IS_BROWSER ? "/admin/api" : API_URL}/v1/providers/submissions/${id}/review`, {
    method: "POST",
    cache: "no-store",
    headers: IS_BROWSER
      ? { "Content-Type": "application/json" }
      : { "X-Admin-Token": ADMIN_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(decision),
  });
  if (!res.ok) throw new Error(`Review failed (${res.status})`);
  return res.json();
}

// --- API usage analytics (owner-only) ---

export interface UsageToday {
  requests: number;
  unique_users: number;
  free_requests: number;
  public_requests: number;
  free_users: number;
}

export interface UsageDailyPoint {
  date: string;
  requests: number;
  unique_users: number;
  free_users: number;
}

export interface UsagePlanMix {
  plan: string;
  requests: number;
  users: number;
}

export interface UsageEndpoint {
  endpoint: string;
  requests: number;
}

export interface UsageHourlyPoint {
  hour: string;
  requests: number;
}

export interface UsageStatusMix {
  status: number;
  requests: number;
}

export interface FreeKeyActivity {
  user: string;
  endpoint: string;
  requests: number;
  last: string | null;
}

export interface ApiUsage {
  today: UsageToday;
  daily: UsageDailyPoint[];
  plan_mix: UsagePlanMix[];
  top_endpoints: UsageEndpoint[];
  hourly: UsageHourlyPoint[];
  status_mix: UsageStatusMix[];
  new_free_signups_30d: number;
  free_key_activity: FreeKeyActivity[];
  scope: string;
}

export function getApiUsage(includeSsr = false): Promise<ApiUsage> {
  const q = includeSsr ? `?include_ssr=1` : "";
  return getJson<ApiUsage>(`/v1/admin/api-usage${q}`);
}

// --- Compliance dossier review (owner-only) ---

export interface ComplianceDossier {
  provider_name: string;
  tier: number;
  entity_country: string;
  eu_entity: boolean;
  regions: string[];
  zdr_mode: string;
  abuse_log_days: number | null;
  caching_breaks_zdr: boolean | null;
  forwarding_carveout: boolean;
  training_default: string;
  certifications: { soc2_type2: boolean; iso27001: boolean; hipaa_baa: boolean; hds: boolean };
  intermediary_chain: string;
  onboarding_friction: string;
  exact_clause_quote: string;
  zdr_exceptions: string | null;
  source_urls: Array<string | { url?: string }>;
  human_verified: boolean;
  verified_by: string | null;
  verified_at: string | null;
  review_status: string;
  review_note: string | null;
  review_history: Array<{ action: string; reviewer: string; at: string; note?: string | null; zdr_mode?: string }>;
}

export async function updateDossiers(
  providers: string[],
  action: "verify" | "unverify" | "reject" | "annotate" | "set_zdr" | "reopen",
  extra: { reviewer?: string; note?: string; zdr_mode?: string } = {}
): Promise<{ ok: boolean; updated: number }> {
  const res = await fetch(`${IS_BROWSER ? "/admin/api" : API_URL}/v1/admin/compliance/update`, {
    method: "POST",
    cache: "no-store",
    headers: IS_BROWSER
      ? { "Content-Type": "application/json" }
      : { "X-Admin-Token": ADMIN_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ providers, action, reviewer: "des", ...extra }),
  });
  if (!res.ok) throw new Error(`Update failed (${res.status})`);
  return res.json();
}

export interface ComplianceList {
  count: number;
  verified: number;
  pending: number;
  dossiers: ComplianceDossier[];
}

export function getComplianceDossiers(): Promise<ComplianceList> {
  return getJson<ComplianceList>("/v1/admin/compliance");
}

export async function verifyDossiers(
  providers: string[],
  reviewer = "des"
): Promise<{ ok: boolean; updated: number }> {
  const res = await fetch(`${IS_BROWSER ? "/admin/api" : API_URL}/v1/admin/compliance/verify`, {
    method: "POST",
    cache: "no-store",
    headers: IS_BROWSER
      ? { "Content-Type": "application/json" }
      : { "X-Admin-Token": ADMIN_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ providers, reviewer }),
  });
  if (!res.ok) throw new Error(`Verify failed (${res.status})`);
  return res.json();
}

// --- Probe/eval API key management (owner-only) ---

export interface ProbeKeyStatus {
  provider: string;
  key_env: string;
  present: boolean;
  hint: string;
}

export function getProbeKeys(): Promise<{ count: number; providers: ProbeKeyStatus[] }> {
  return getJson("/v1/admin/probe-keys");
}

export async function setProbeKey(provider: string, key: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${IS_BROWSER ? "/admin/api" : API_URL}/v1/admin/probe-keys`, {
    method: "POST",
    cache: "no-store",
    headers: IS_BROWSER
      ? { "Content-Type": "application/json" }
      : { "X-Admin-Token": ADMIN_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ provider, key }),
  });
  if (!res.ok) throw new Error(`Key update failed (${res.status})`);
  return res.json();
}
