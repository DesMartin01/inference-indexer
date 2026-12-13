import { NextRequest } from "next/server";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
// Server-only secret (N1, Oct 21): env var, no literal. On Vercel this is set
// as a server env var, so it exists in server-side bundles only - never in
// client chunks (a literal here shipped the secret to every visitor's browser).
const SSR_SECRET = process.env.II_SSR_SECRET || "";

// Next.js fetch with ISR revalidation. Using next: { revalidate } instead of
// cache: "no-store" allows Vercel to serve cached pages at the edge and
// revalidate in the background, instead of forcing dynamic rendering on every
// request.
const ISR_REVALIDATE = 300; // seconds (5 min - pricing data updates hourly anyway)

// Upstream-failure policy (2026-10-18 outage lesson): fetchers THROW on any
// failure (network, timeout, non-200, unusable payload). Pages must NOT catch
// these into empty states - a thrown error during ISR regeneration makes
// Next.js keep serving the previous good cached page instead of caching a
// "0 models" / "Loading model..." shell as HTTP 200.
const FETCH_TIMEOUT_MS = 30_000;

async function fetchWithCache<T>(endpoint: string, _retries = 3): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${endpoint}`, {
      next: { revalidate: ISR_REVALIDATE },
      headers: { "X-SSR-Secret": SSR_SECRET },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    // Network error / timeout: retry, then rethrow (THROW is required for the
    // ISR last-good policy - never convert an upstream failure to empty data).
    if (_retries > 0) {
      await new Promise((r) => setTimeout(r, 2000));
      return fetchWithCache<T>(endpoint, _retries - 1);
    }
    throw err;
  }
  // 429 = rate limiter, not data. Back off and retry (build prerenders 600+
  // pages in a burst); a hard fail here must remain a THROW for the ISR
  // last-good policy, but only after retries are exhausted.
  if (res.status === 429 && _retries > 0) {
    await new Promise((r) => setTimeout(r, 1500 * (4 - _retries)));
    return fetchWithCache<T>(endpoint, _retries - 1);
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data as T;
}

export interface SITLatest {
  date: string;
  composite: { price_per_m: number; index_points: number; models: number; providers: number; change_24h?: number; change_7d?: number; change_30d?: number; change_90d?: number };
  tiers: Record<string, { price_per_m: number; index_points: number; models: number; providers: number; change_24h?: number; change_7d?: number; change_30d?: number; change_90d?: number }>;
  spread: { price_per_m: number; index_points: number; models: number; providers: number; change_24h?: number };
  methodology?: {
    aa_version?: string | null;
    basket_providers?: string[];
    eligibility_threshold?: number | null;
  };
}

export interface SITHistory {
  history: Array<{
    date: string;
    tiers: Record<string, { price_per_m: number; index_points: number; model_count: number; aa_version?: string | null }>;
  }>;
  days: number;
}

export interface ModelSummary {
  model_id: string;
  name: string;
  provider: string;
  tier: string;
  context_length: number;
  aa_index_score: number | null;
  modality: string;
  is_reasoning: boolean;
  creator_country: string | null;
  input_price_per_m: number;
  output_price_per_m: number;
  blended_price_per_m: number;
  sit_adjusted_price: number | null;
  sit_score: number;
  change_24h: number;
  change_7d: number;
  fetched_at: string;
  source_count: number;
  source: string;
  is_zdr: boolean;
  is_eu_sovereign: boolean;
}

export interface ModelList {
  count: number;
  returned: number;
  models: ModelSummary[];
}

export interface ModelDetail {
  model_id: string;
  name: string;
  provider: string;
  tier: string;
  context_length: number;
  aa_index_score: number | null;
  modality: string;
  tokenizer: string | null;
  is_reasoning: boolean;
  description: string | null;
  date_added: string;
  input_price_per_m: number;
  output_price_per_m: number;
  blended_price_per_m: number;
  sit_adjusted_price: number | null;
  reasoning_multiplier: number;
  sit_score: number;
  change_24h: number;
  change_7d: number;
  tier_average_price: number;
  tier_rank: number;
  tier_total_models: number;
  comparisons: {
    below_tier_avg_pct?: number;
    above_tier_avg_pct?: number;
    above_composite_pct?: number;
  };
  source: string;
  source_count: number;
  cached_pricing: {
    cache_read_per_m: number;
    cache_write_per_m: number | null;
    cache_discount_pct: number | null;
  } | null;
  batch_pricing: {
    input_price_per_m: number;
    output_price_per_m: number;
    blended_price_per_m: number;
    discount_pct: number | null;
  } | null;
  fetched_at: string;
}

export interface ModelHistory {
  model_id: string;
  name: string;
  history: Array<{
    date: string;
    input_price_per_m: number;
    output_price_per_m: number;
    blended_price_per_m: number;
    sit_score: number;
    fetched_at: string;
  }>;
  days: number;
}

export interface ModelEndpoints {
  model_id: string;
  name: string;
  endpoints: Array<{
    provider: string;
    input_price_per_m: number;
    output_price_per_m: number;
    blended_price_per_m: number;
    context_length: number | null;
    fetched_at: string;
  }>;
  count: number;
}

export async function getSITLatest(): Promise<SITLatest> {
  return fetchWithCache<SITLatest>("/v1/sit/composite/latest");
}

export async function getSITHistory(days: number = 30): Promise<SITHistory> {
  return fetchWithCache<SITHistory>(`/v1/sit/composite/history?days=${days}`);
}

export async function getModels(tier?: string, sort?: string, limit?: number, _revalidate?: number): Promise<ModelList> {
  const q = new URLSearchParams();
  if (tier) q.set("tier", tier);
  if (sort) q.set("sort", sort);
  if (limit) q.set("limit", String(limit));
  const qs = q.toString();
  return fetchWithCache<ModelList>(`/v1/models${qs ? `?${qs}` : ""}`);
}

/**
 * Fetch the COMPLETE model catalogue by paginating /v1/models (API caps a
 * page at 500). Used by server-rendered link indexes where a silently
 * truncated list would drop real models from the crawl graph.
 */
export async function getAllModels(): Promise<ModelSummary[]> {
  const PAGE = 500;
  const out: ModelSummary[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await fetchWithCache<ModelList>(`/v1/models?limit=${PAGE}&offset=${offset}`);
    const models = page?.models ?? [];
    out.push(...models);
    if (models.length < PAGE) break;
    if (offset > 5_000) break; // hard stop: catalogue can't be this big
  }
  return out;
}

/**
 * Lightweight model count for headers/footers/SEO. Hits /v1/models?limit=1
 * and reads the `count` field so it stays in sync with the table without
 * pulling every model row. Single source of truth for "how many models".
 */
export async function getModelCount(): Promise<number> {
  const res = await fetchWithCache<ModelList>("/v1/models?limit=1");
  const count = res?.count;
  // A non-positive/unusable count is treated as a failure so callers fall
  // back to their known-good constant rather than ever flashing 0.
  if (typeof count !== "number" || count <= 0) throw new Error("Invalid model count");
  return count;
}

/**
 * Lightweight provider count (all registered providers) for footers/SEO.
 * Hits /v1/providers and reads the `count` field. Throws on a non-positive
 * count so callers fall back rather than flashing 0.
 */
export async function getProviderCount(): Promise<number> {
  const res = await fetchWithCache<ProviderList>("/v1/providers");
  const count = res?.count;
  if (typeof count !== "number" || count <= 0) throw new Error("Invalid provider count");
  return count;
}

const SSR_HEADERS = { "X-SSR-Secret": SSR_SECRET };

export class ModelNotFoundError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function getModel(modelId: string, _retries = 3): Promise<ModelDetail> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/models/${modelId}`, { next: { revalidate: ISR_REVALIDATE }, headers: SSR_HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (err) {
    if (_retries > 0) {
      await new Promise((r) => setTimeout(r, 2000));
      return getModel(modelId, _retries - 1);
    }
    throw err;
  }
  if (res.status === 404) throw new ModelNotFoundError(`Model not found: ${modelId}`, 404);
  if (res.status === 429 && _retries > 0) {
    await new Promise((r) => setTimeout(r, 1500 * (4 - _retries)));
    return getModel(modelId, _retries - 1);
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export async function getModelHistory(modelId: string, days: number = 30): Promise<ModelHistory> {
  const res = await fetch(`${API_URL}/v1/models/${modelId}/history?days=${days}`, { next: { revalidate: ISR_REVALIDATE }, headers: SSR_HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`History not found: ${res.status}`);
  return res.json();
}

export async function getModelEndpoints(modelId: string): Promise<ModelEndpoints> {
  const res = await fetch(`${API_URL}/v1/models/${modelId}/endpoints`, { next: { revalidate: ISR_REVALIDATE }, headers: SSR_HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Endpoints not found: ${res.status}`);
  return res.json();
}

// ============================================
// PROVIDERS
// ============================================

export interface ProviderSummary {
  name: string;
  is_zdr: boolean;
  is_eu_sovereign: boolean;
  zdr_notes: string;
  eu_notes: string;
  model_count: number;
  avg_price: number | null;
  min_price: number | null;
  max_price: number | null;
  with_aa: number;
  endpoint_count: number;
  provider_type: string;
}

export interface ProviderList {
  count: number;
  providers: ProviderSummary[];
}

export interface ProviderModel {
  model_id: string;
  name: string;
  model_owner: string;
  tier: string;
  context_length: number | null;
  aa_index_score: number | null;
  modality: string | null;
  is_reasoning: boolean;
  input_price_per_m: number;
  output_price_per_m: number;
  blended_price_per_m: number;
  sit_score: number | null;
  sit_adjusted_price: number | null;
  fetched_at: string;
  source: string;
  hosting_type: string;
  quantization: string;
  is_zdr: boolean;
  is_eu_sovereign: boolean;
}

export interface ProviderTierBreakdown {
  count: number;
  avg_price: number;
  min_price: number;
  max_price: number;
}

export interface ProviderQualityProbe {
  ttft_ms: number | null;
  throughput_tps: number | null;
  success: boolean;
  error_type: string | null;
  probed_at: string | null;
}

export interface ProviderQuality {
  total_probes: number;
  successful_probes: number;
  avg_ttft_ms: number | null;
  min_ttft_ms: number | null;
  max_ttft_ms: number | null;
  avg_throughput_tps: number | null;
  success_rate: number | null;
  last_probe: string | null;
  probe_model: string | null;
  recent_probes: ProviderQualityProbe[];
}

export interface ProviderDetail {
  name: string;
  is_zdr: boolean;
  is_eu_sovereign: boolean;
  zdr_notes: string;
  eu_notes: string;
  model_count: number;
  direct_model_count: number;
  provider_type: string;
  owners: string[];
  models: ProviderModel[];
  tiers: Record<string, ProviderTierBreakdown>;
  quality?: ProviderQuality;
}

export async function getProviders(): Promise<ProviderList> {
  return fetchWithCache<ProviderList>("/v1/providers");
}

// ============================================
// EMBEDDINGS
// ============================================

export interface EmbeddingModel {
  model_id: string;
  name: string;
  provider: string;
  context_length: number | null;
  embedding_dimensions: number | null;
  creator_country: string | null;
  input_price_per_m: number;
  fetched_at: string;
  source_count: number;
  is_zdr: boolean;
  is_eu_sovereign: boolean;
  change_24h: number;
}

export interface EmbeddingList {
  count: number;
  returned: number;
  models: EmbeddingModel[];
}

export async function getEmbeddings(sort?: string): Promise<EmbeddingList> {
  const q = new URLSearchParams();
  if (sort) q.set("sort", sort);
  const qs = q.toString();
  return fetchWithCache<EmbeddingList>(`/v1/embeddings${qs ? `?${qs}` : ""}`);
}

export async function getProviderDetail(providerName: string): Promise<ProviderDetail> {
  const res = await fetch(`${API_URL}/v1/providers/${encodeURIComponent(providerName)}`, { next: { revalidate: ISR_REVALIDATE }, headers: SSR_HEADERS });
  if (!res.ok) throw new Error(`Provider not found: ${res.status}`);
  return res.json();
}

// Convenience aliases used by homepage
export async function getCompositeLatest(_revalidate: number = 60): Promise<SITLatest> {
  return getSITLatest();
}

export async function getCompositeHistory(days: number = 30, _revalidate: number = 60): Promise<SITHistory> {
  return getSITHistory(days);
}

export function formatPrice(n: number): string {
  return "$" + n.toFixed(2);
}

export function formatPct(n: number): string {
  if (n === 0) return "0%";
  const a = Math.abs(n);
  return (n < 0 ? "\u2193 " : "\u2191 ") + a.toFixed(1) + "%";
}

export function pctColor(n: number): string {
  return n < 0 ? "#22c55e" : n > 0 ? "#ef4444" : "#7a7a7a";
}

export function sitColor(s: number | null | undefined): string {
  if (!s) return "#5f5f5f"; // No SIT score (no AA score)
  return s < 100 ? "#22c55e" : s <= 100 ? "#e5e5e5" : "#C4A038";
}

export function tierColor(tier: string): string {
  const map: Record<string, string> = {
    frontier: "#C4A038",
    standard: "#5b8def",
    budget: "#22c55e",
    micro: "#7a7a7a",
  };
  return map[tier.toLowerCase()] || "#7a7a7a";
}

export function capitalizeTier(tier: string): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

export function providerInitials(provider: string): string {
  return provider
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const PROVIDER_DOMAINS: Record<string, string> = {
  "OpenAI": "openai.com",
  "~Openai": "openai.com",
  "Anthropic": "anthropic.com",
  "~Anthropic": "anthropic.com",
  "Google": "google.com",
  "~Google": "google.com",
  "Deepseek": "deepseek.com",
  "~Deepseek": "deepseek.com",
  "Meta": "meta.com",
  "Meta Llama": "meta.com",
  "Microsoft": "microsoft.com",
  "Amazon": "amazon.com",
  "Mistralai": "mistral.ai",
  "Cohere": "cohere.com",
  "Qwen": "qwen.com",
  "Tencent": "tencent.com",
  "Baidu": "baidu.com",
  "Bytedance": "bytedance.com",
  "Bytedance Seed": "bytedance.com",
  "Xiaomi": "xiaomi.com",
  "Z Ai": "z.ai",
  "xAI": "x.ai",
  "~X Ai": "x.ai",
  "Moonshotai": "moonshot.ai",
  "~Moonshotai": "moonshot.ai",
  "Ai21": "ai21labs.com",
  "Perplexity": "perplexity.ai",
  "Nvidia": "nvidia.com",
  "Minimax": "minimaxi.com",
  "Stepfun": "stepfun.com",
  "Meituan": "meituan.com",
  "Nousresearch": "nousresearch.com",
  "Upstage": "upstage.ai",
  "Rekaai": "reka.ai",
  "Sakana": "sakana.ai",
  "Writer": "writer.com",
  "Allenai": "allenai.org",
  "Inclusionai": "inclusionai.com",
  "Ibm Granite": "ibm.com",
  "Inception": "inceptionlabs.ai",
  "Kwaipilot": "kwaipilot.com",
  "Thinkingmachines": "thinkingmachines.ai",
  "Poolside": "poolside.ai",
  "Mancer": "mancer.ai",
  "Morph": "morph.ai",
  "Arcee Ai": "arcee.ai",
  "Aion Labs": "aion-labs.ai",
  "Nex Agi": "nexagi.ai",
  "Perceptron": "perceptron.ai",
  "Deepcogito": "deepcogito.com",
  "Cognitivecomputations": "cognitivecomputations.com",
  "Anthracite Org": "anthropic.com",
  "Gryphe": "gryphe.com",
  "Sao10K": "sao10k.com",
  "Thedrummer": "thedrummer.ai",
  "Undi95": "undi95.com",
  "Relace": "relace.ai",
  "Replicate": "replicate.com",
  "Berget": "berget.ai",
};

export function providerFaviconUrl(provider: string): string {
  const domain = PROVIDER_DOMAINS[provider] || PROVIDER_DOMAINS[provider.toLowerCase()];
  if (!domain) return "";
  // Serve from local /favicons/ directory (self-hosted, no third-party DNS lookup)
  return `/favicons/${domain}.png`;
}

// --- Provider submissions (public self-serve listing) ---

export interface ProviderSubmission {
  provider_name: string;
  api_base_url: string;
  website?: string;
  api_key?: string;
  country?: string;
  is_eu_sovereign?: boolean;
  is_zdr?: boolean;
  zdr_notes?: string;
  contact_email?: string;
  notes?: string;
}

export interface SubmissionResult {
  id: number;
  status: string;
  endpoint_probe?: { ok: boolean; model_count: number; detail: string };
  message: string;
}

/** POST a provider pricing submission to the review queue. No auth needed. */
export async function submitProvider(
  sub: ProviderSubmission
): Promise<SubmissionResult> {
  const res = await fetch(`${API_URL}/v1/providers/submit`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `Submission failed (${res.status})`);
  }
  return res.json();
}

// ============================================
// TRUST, COMPLIANCE & ALERTS (PRD-II-v2 Phase 1)
// ============================================

export interface TrustEvent {
  id: number;
  event_type: "dpa_diff" | "zdr_change" | "fidelity_drop" | "host_added" | "model_added";
  provider_name: string;
  model_id: string | null;
  title: string;
  summary: string;
  severity: "info" | "ok" | "warn" | "critical";
  source_url: string | null;
  event_date: string | null;
  published_at: string | null;
}

/** Published trust & fidelity changelog events (GET /v1/trust/events). */
export async function getTrustEvents(limit: number = 10): Promise<TrustEvent[]> {
  const data = await fetchWithCache<{ count: number; events: TrustEvent[] }>(
    `/v1/trust/events?limit=${limit}`
  );
  return data?.events ?? [];
}

export interface ProviderCompliance {
  provider_name: string;
  tier: number;
  entity_country: string;
  eu_entity: boolean;
  regions: string[];
  zdr_mode: "default" | "self_serve" | "opt_in" | "approval_gated" | "none" | "unclear";
  abuse_log_days: number | null;
  caching_breaks_zdr: boolean;
  forwarding_carveout: boolean;
  training_default: string;
  certifications: {
    soc2_type2: boolean;
    iso27001: boolean;
    hipaa_baa: boolean;
    hds: boolean;
  };
  intermediary_chain: string;
  onboarding_friction: string;
  console_keys_url: string | null;
  openrouter_provider_slug: string | null;
  receipt: {
    exact_clause_quote: string;
    zdr_exceptions: string | null;
    source_urls: string[];
    vercel_audited_zdr_url: string | null;
    human_verified: boolean;
    verified_by: string | null;
    verified_at: string | null;
    updated_at: string | null;
  };
  telemetry_7d: {
    total_probes: number;
    successful_probes: number;
    avg_ttft_ms: number | null;
    success_rate: number | null;
    last_probe: string | null;
  };
  disclaimer: string;
}

/**
 * Audited compliance dossier for one provider (GET /v1/providers/{name}/compliance).
 * Card-level data: returns null instead of throwing so a single missing
 * dossier never takes the page down (the ISR last-good rule is for page-load-
 * bearing fetches; dossiers render an honest "no audited dossier" state).
 */
export async function getProviderCompliance(providerName: string): Promise<ProviderCompliance | null> {
  try {
    return await fetchWithCache<ProviderCompliance>(
      `/v1/providers/${encodeURIComponent(providerName)}/compliance`
    );
  } catch {
    return null;
  }
}

/**
 * Server-prefetch of the Workbench's default recommendation batch (POST /v1/recommend).
 * Called during homepage SSR so the first table renders with real rows on first paint;
 * the client WorkbenchPanel only re-queries on filter changes. ISR-cached like the
 * other page-bearing fetches (5-min revalidate) so repeated loads hit the cache.
 * Returns null on failure — the Workbench falls back to its normal client fetch.
 */
export interface RecBatchItem {
  rank: number;
  model_id: string;
  name: string;
  creator?: string;
  tier?: string;
  aa_index_score?: number | null;
  blended_price_per_m: number;
  cost_per_iq?: number | null;
  context_length?: number;
  is_reasoning?: boolean;
  why?: string;
  caveats?: string[];
  pass_rate?: number | null;
  ttft_p50_ms?: number | null;
  uptime_7d_pct?: number | null;
  host_count?: number | null;
  effective_cost_per_1k_tasks_usd?: number | null;
  endpoint_config?: {
    provider?: string;
    base_url?: string;
    model_id_on_provider?: string;
    zdr_at_this_host?: boolean;
    eu_sovereign_at_this_host?: boolean;
  } | null;
  receipt?: {
    zdr_mode?: string | null;
    eu_entity?: boolean | null;
    entity_country?: string | null;
    abuse_log_days?: number | null;
    exact_clause_quote?: string | null;
    zdr_exceptions?: string | null;
    source_urls?: string[] | null;
    intermediary_chain?: string | null;
    human_verified?: boolean | null;
    verified_by?: string | null;
    verified_at?: string | null;
  } | null;
  switch_recipe?: {
    direct_base_url?: string | null;
    native_model_id?: string | null;
    env_var?: string | null;
    onboarding_friction?: string | null;
    console_keys_url?: string | null;
    litellm_yaml?: string | null;
    openrouter_pin?: { provider?: { only?: string[] }; note?: string } | null;
  } | null;
  [key: string]: unknown;
}

export async function getRecommendBatch(): Promise<RecBatchItem[] | null> {
  try {
    const res = await fetch(`${API_URL}/v1/recommend`, {
      next: { revalidate: ISR_REVALIDATE },
      method: "POST",
      headers: { ...SSR_HEADERS, "Content-Type": "application/json" },
      // Workbench default view (Dec 13 2026): host-compare for DeepSeek V4.1
      // Flash 1017. Must stay in sync with WorkbenchPanel's mount default
      // (deepLinkApplied effect) AND api.py _PREWARM_BODIES entry below.
      // aa_min: 0 — compare mode must not apply a capability floor.
      body: JSON.stringify({
        limit: 20,
        model_id: "deepseek/deepseek-v4.1-flash-1017",
        aa_min: 0,
        use_case: null,
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.recommendations ?? null) as RecBatchItem[] | null;
  } catch {
    return null;
  }
}
