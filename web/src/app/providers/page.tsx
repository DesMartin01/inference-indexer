import Link from "next/link";
import { getProviders, type ProviderSummary } from "@/lib/api";
import ProvidersTable from "@/components/ProvidersTable";
import { Header, Footer } from "@/components/Header";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AI Inference Providers - Compare Pricing | InferenceIndexer.ai",
  description: "Compare inference pricing across 71 AI model providers. Model counts, price ranges, ZDR and EU sovereign status.",
  alternates: { canonical: "https://www.inferenceindexer.ai/providers" },
    openGraph: {
    title: "AI Inference Providers - Compare Pricing | InferenceIndexer.ai",
    description: "Compare inference pricing across 71 AI model providers. Model counts, price ranges, ZDR and EU sovereign status.",
    url: "https://www.inferenceindexer.ai/providers",
    siteName: "InferenceIndexer.ai",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "AI Inference Providers - Compare Pricing | InferenceIndexer.ai" }],
  },
};

export default async function ProvidersPage() {
  // Throw on API failure: ISR keeps the last good page instead of caching
  // "0 providers tracked across 0 models" as HTTP 200 (Oct 2026 outage).
  const data = await getProviders();
  const providers: ProviderSummary[] = data.providers;
  if (providers.length === 0) throw new Error("API returned no providers");

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink-2)" }}>
      <Header activePage="" />
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 20px 60px" }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, color: "var(--ink)", marginBottom: 8 }}>
          Inference Providers
        </h1>
        <p style={{ fontSize: 15, color: "var(--ink-3)", marginBottom: 32 }}>
          {providers.length} providers tracked across {providers.reduce((a, p) => a + p.model_count, 0)} models
        </p>

        <ProvidersTable providers={providers} />

        <div
          style={{
            marginTop: 32,
            padding: "18px 24px",
            border: "1px solid var(--border-subtle)",
            borderRadius: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            background: "var(--bg-code)",
          }}
        >
          <span style={{ fontSize: 14, color: "var(--ink-2)" }}>
            Are you an inference provider?
          </span>
          <Link
            href="/providers/submit"
            style={{
              fontSize: 13.5,
              fontWeight: 600,
              color: "var(--accent)",
              padding: "9px 18px",
              border: "1px solid var(--accent)",
              borderRadius: 6,
              textDecoration: "none",
            }}
          >
            Submit your models here
          </Link>
        </div>
      </main>
      <Footer providers={71} />
    </div>
  );
}
