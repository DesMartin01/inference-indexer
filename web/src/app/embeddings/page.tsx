import type { Metadata } from "next";
import { Suspense } from "react";
import { getEmbeddings, type EmbeddingModel } from "@/lib/api";
import { Header, Footer } from "@/components/Header";
import EmbeddingTable from "@/components/EmbeddingTable";

// Data updates hourly; 60s revalidate only multiplied ISR writes and origin
// load with zero freshness benefit. 10 min is plenty for an hourly pipeline.
export const revalidate = 600;

export const metadata: Metadata = {
  title: "Embedding Model Pricing - Live API Costs | InferenceIndexer.ai",
  description:
    "Live pricing for AI embedding models. Compare per-million-token costs across OpenAI, Cohere, Voyage AI, Jina, Nomic, and Google. Prices per million tokens.",
  alternates: { canonical: "https://www.inferenceindexer.ai/embeddings" },
    openGraph: {
    title: "Embedding Model Pricing - Live API Costs | InferenceIndexer.ai",
    description: "Embedding model pricing compared: input costs per million tokens, verified hourly from provider APIs.",
    url: "https://www.inferenceindexer.ai/embeddings",
    siteName: "InferenceIndexer.ai",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Embedding Model Pricing - Live API Costs | InferenceIndexer.ai" }],
  },
};

export default async function EmbeddingsPage() {
  let models: EmbeddingModel[] = [];
  let totalCount = 0;

  // Throw on API failure: ISR keeps the last good page instead of caching
  // "Unable to load embedding model data" as HTTP 200 (Oct 2026 outage).
  const data = await getEmbeddings("input");
  models = data.models;
  totalCount = data.count;
  if (models.length === 0) throw new Error("API returned no embedding models");

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink-2)", display: "flex", flexDirection: "column" }}>
      <Header activePage="" />

      <main style={{ flex: 1, width: "100%" }}>
        {/* Heading section */}
        <section style={{ maxWidth: "1320px", margin: "0 auto", padding: "40px 28px 24px" }}>
          <h1 style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)", margin: "0 0 8px" }}>
            Embedding Models
          </h1>
          <p style={{ fontSize: "14px", color: "var(--ink-3)", margin: 0, maxWidth: "560px", lineHeight: 1.6 }}>
            Live pricing for AI embedding models. Prices per million tokens.
          </p>
        </section>

        {/* Embedding table */}
        {models.length > 0 ? (
          <Suspense fallback={null}>
            <EmbeddingTable models={models} totalCount={totalCount} />
          </Suspense>
        ) : (
          <section style={{ maxWidth: "1320px", margin: "0 auto", padding: "40px 28px" }}>
            <p style={{ fontSize: "14px", color: "var(--ink-3)" }}>
              Unable to load embedding model data. Please try again later.
            </p>
          </section>
        )}

        {/* Bottom spacing */}
        <section style={{ maxWidth: "1320px", margin: "0 auto", padding: "20px 28px 40px" }} />
      </main>

      <Footer />
    </div>
  );
}
