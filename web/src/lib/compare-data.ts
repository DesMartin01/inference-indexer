import "server-only";

/**
 * Data layer for /compare/[slug] programmatic pages.
 * Server-only (B8 rule): client components must never import this file.
 *
 * Honest-data rules:
 * - A cell renders its value only when the API produced one; otherwise it
 *   renders an explicit "no data" state. No invented numbers, ever.
 * - Privacy fields are labelled provider-stated unless the dossier says
 *   otherwise (receipt.human_verified marks the audited dossiers).
 */

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://api.inferenceindexer.ai";

export interface Dossier {
  provider_name: string;
  tier: number;
  entity_country: string;
  eu_entity: boolean;
  regions: string[];
  zdr_mode:
    | "default"
    | "self_serve"
    | "opt_in"
    | "approval_gated"
    | "none"
    | "unclear";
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
  onboarding_friction: string | null;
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

export interface EndpointRow {
  provider: string;
  input_price_per_m: number;
  output_price_per_m: number;
  blended_price_per_m: number;
  context_length: number | null;
  fetched_at: string;
}

const FETCH_TIMEOUT_MS = 12000;

async function apiFetch<T>(path: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      next: { revalidate: 3600 },
      signal: controller.signal,
      headers: { "User-Agent": "inferenceindexer-web/1.0" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function getDossier(
  provider: string
): Promise<Dossier | null> {
  return apiFetch<Dossier>(
    `/v1/providers/${encodeURIComponent(provider)}/compliance`
  );
}

export async function getDossiers(
  providers: string[]
): Promise<(Dossier | null)[]> {
  return Promise.all(providers.map((p) => getDossier(p)));
}

export async function getEndpoints(modelId: string): Promise<EndpointRow[]> {
  const data = await apiFetch<{
    endpoints: EndpointRow[];
    count: number;
  }>(`/v1/models/${encodeURIComponent(modelId)}/endpoints`);
  return data?.endpoints ?? [];
}

/** ZDR strength order (strongest first) for sorting and for honest labelling. */
export const ZDR_STRENGTH: Record<Dossier["zdr_mode"], number> = {
  default: 0,
  self_serve: 1,
  opt_in: 2,
  approval_gated: 3,
  none: 4,
  unclear: 5,
};

export const ZDR_LABELS: Record<Dossier["zdr_mode"], string> = {
  default: "Default ZDR",
  self_serve: "Self-serve ZDR",
  opt_in: "Opt-in ZDR",
  approval_gated: "Approval-gated ZDR",
  none: "No ZDR",
  unclear: "Unclear",
};

/** Probe honesty: telemetry renders only when the API actually returned it. */
export function probeCell(d: Dossier | null): {
  ttft: string | null;
  uptime: string | null;
  probing: boolean;
} {
  if (!d || !d.telemetry_7d) return { ttft: null, uptime: null, probing: true };
  const t = d.telemetry_7d;
  const hasData = t.total_probes > 0;
  return {
    ttft: hasData && t.avg_ttft_ms != null ? `${Math.round(t.avg_ttft_ms)} ms` : null,
    uptime:
      hasData && t.success_rate != null ? `${t.success_rate.toFixed(1)}%` : null,
    probing: !hasData,
  }
  ;
}

/** COUNTRY name lookup for the small set of entity countries in the dossiers. */
export const COUNTRY: Record<string, string> = {
  FR: "France",
  US: "United States",
  SG: "Singapore",
  SE: "Sweden",
  DE: "Germany",
  NL: "Netherlands",
  UK: "United Kingdom",
  IE: "Ireland",
};

/** Shared loading-state text (rendered when the API returned null). */
export const NO_DATA = "No audited dossier";
