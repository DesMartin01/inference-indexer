import Link from "next/link";
import type { Metadata } from "next";
import { Header, Footer } from "@/components/Header";

export const metadata: Metadata = {
  title: "Model Types - Embedding Models & More | InferenceIndexer.ai",
  description:
    "InferenceIndexer tracks pricing across multiple model types including embedding models. Browse all model type directories.",
  alternates: { canonical: "https://www.inferenceindexer.ai/model-type" },
    openGraph: {
    title: "Model Types - Embedding Models & More | InferenceIndexer.ai",
    description: "Beyond text LLMs: embedding models, STT, and other non-standard model types with live pricing.",
    url: "https://www.inferenceindexer.ai/model-type",
    siteName: "InferenceIndexer.ai",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Model Types - Embedding Models & More | InferenceIndexer.ai" }],
  },
};

export default function ModelTypePage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink-2)", display: "flex", flexDirection: "column" }}>
      <Header activePage="" />
      <main style={{ maxWidth: "1320px", margin: "0 auto", padding: "44px 28px 60px", width: "100%", flex: 1 }}>
        <h1 style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)", margin: "0 0 8px" }}>
          Model Types
        </h1>
        <p style={{ fontSize: "14px", color: "var(--ink-3)", margin: "0 0 36px", maxWidth: "560px", lineHeight: 1.6 }}>
          InferenceIndexer tracks pricing across multiple model types. Not all are displayed on the homepage.
        </p>

        {/* Cards grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
            gap: "16px",
            maxWidth: "600px",
          }}
        >
          <Link
            href="/embeddings"
            style={{
              display: "block",
              background: "var(--bg-card)",
              border: "1px solid var(--ink-3)",
              borderRadius: "8px",
              padding: "24px 22px",
              textDecoration: "none",
              transition: "border-color 150ms, background 150ms",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div>
                <div style={{ fontSize: "16px", fontWeight: 600, color: "var(--ink)", marginBottom: "6px" }}>
                  Embedding Models
                </div>
                <div style={{ fontSize: "12.5px", color: "var(--ink-3)" }}>
                  Live pricing for text embedding APIs
                </div>
              </div>
              <span style={{ fontSize: "18px", color: "var(--accent)", fontWeight: 500, whiteSpace: "nowrap" }}>
                →
              </span>
            </div>
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
