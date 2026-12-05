import { Suspense } from "react";
import type { Metadata } from "next";
import {
  getModels,
  getModelCount,
  getAllModels,
} from "@/lib/api";
import { Header, Footer } from "@/components/Header";
import ModelTable from "@/components/ModelTable";
import ModelDirectory from "@/components/ModelDirectory";
import { SITEMAP_EXCLUDED_MODEL_IDS } from "@/lib/sitemap-exclusions";
import { CURRENT_MODEL_COUNT, CURRENT_PROVIDER_COUNT } from "@/lib/counts";

// Data updates hourly; 60s revalidate only multiplied ISR writes and origin
// load with zero freshness benefit. 10 min is plenty for an hourly pipeline.
export const revalidate = 600;

export async function generateMetadata(): Promise<Metadata> {
  const count = (await getModelCount().catch(() => 0)) || CURRENT_MODEL_COUNT;
  return {
    title: `Quality-Adjusted Model Rankings - ${count} Models | InferenceIndexer.ai`,
    description: `Full rankings across ${count} AI inference models: blended prices, Cost/IQ quality-adjusted value, AA intelligence scores. Task-adjusted cost (ECT) rolling out. Verified hourly from provider APIs.`,
    alternates: { canonical: "https://www.inferenceindexer.ai/models" },
  };
}

export default async function ModelsPage() {
  // Full catalogue (paginated past the API's 500-row cap) so the
  // server-rendered directory covers every live model, not just page 1.
  // Upstream-failure policy: DO NOT swallow API errors into an empty list.
  // During the Oct 2026 API outage this page cached "across 0 models" as
  // HTTP 200. Throwing lets Next.js ISR keep the last good page. The count
  // fallback to CURRENT_MODEL_COUNT only applies when the API answered.
  const [allModels, apiModelCount] = await Promise.all([
    getAllModels(),
    getModelCount().catch(() => null),
  ]);
  const models = allModels.filter((m) => !SITEMAP_EXCLUDED_MODEL_IDS.has(m.model_id));
  if (models.length === 0) throw new Error("API returned an empty model catalogue");
  const totalCount =
    apiModelCount ?? models.length ?? CURRENT_MODEL_COUNT;

  return (
    <>
      <Header activePage="models" />
      <section style={{ maxWidth: "1320px", margin: "0 auto", padding: "34px 28px 0" }}>
        <h1 style={{ fontSize: "30px", fontWeight: 600, letterSpacing: "-0.028em", color: "var(--ink)", margin: 0 }}>
          Quality-adjusted price across {totalCount} models
        </h1>
        <p style={{ margin: "8px 0 0", maxWidth: "56em", fontSize: "14px", lineHeight: 1.5, color: "var(--ink-3)" }}>
          Grouped by quality tier, ranked within tier by Cost/IQ: verified price per million tokens per unit of
          AA Intelligence Index (a third-party quality score, labelled as such rather than our own). Input, output,
          and blended prices shown per model. Our own task-adjusted cost ranking (price per solved task from live
          eval runs) rolls out across hosts as eval coverage grows.{" "}
          <a href="/api-docs" style={{ color: "var(--accent)" }}>
            Full data via the API
          </a>
          .
        </p>
        <p style={{ margin: "6px 0 0", fontSize: "12.5px", lineHeight: 1.6, color: "var(--ink-3)" }}>
          Quality here means intelligence only. Latency and uptime are scored on audited host pages; this page ranks
          intelligence and price only. Green means price down (cheaper), red means price up.
        </p>
      </section>
      {models.length > 0 && (
        <Suspense fallback={null}>
          <ModelTable models={models} totalCount={totalCount} />
        </Suspense>
      )}
      {models.length > 0 && <ModelDirectory models={models} />}
      <p style={{ maxWidth: "1320px", margin: "0 auto", padding: "0 28px 8px", fontSize: "12px", color: "var(--ink-3)" }}>
        Quality scores: source Artificial Analysis (artificialanalysis.ai). Tier groupings and rankings are
        InferenceIndexer&apos;s own; not endorsed by Artificial Analysis.
      </p>
      <section
        style={{
          maxWidth: "1320px",
          margin: "0 auto",
          padding: "40px 28px 44px",
          textAlign: "center",
        }}
      >
        <span style={{ fontSize: "14px", color: "var(--ink-3)" }}>
          Get the data via API →{" "}
          <a href="/api-docs" style={{ color: "var(--accent)" }}>
            View API documentation
          </a>
        </span>
      </section>
      <Footer models={totalCount} providers={CURRENT_PROVIDER_COUNT} />
    </>
  );
}
