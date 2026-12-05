import { Header, Footer } from "@/components/Header";
import type { CSSProperties } from "react";
import { getModelCount, getProviderCount } from "@/lib/api";
import { CURRENT_MODEL_COUNT, CURRENT_PROVIDER_COUNT } from "@/lib/counts";

export const metadata = {
  title: "About - Independent Inference Recommendation Engine | InferenceIndexer.ai",
  description:
    "InferenceIndexer is an independent inference recommendation engine for price, quality, security and privacy. Built by Des Martin and Frank Drebin. Open methodology.",
  alternates: { canonical: "https://www.inferenceindexer.ai/about" },
  openGraph: {
    title: "About InferenceIndexer.ai - Independent Inference Recommendation Engine",
    description: "Independent AI inference recommendation engine. Built by Des Martin and Frank Drebin. Open methodology, free API.",
    url: "https://www.inferenceindexer.ai/about",
    siteName: "InferenceIndexer.ai",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "InferenceIndexer.ai - About" }],
  },
};

const sectionHeading: CSSProperties = {
  fontSize: 22,
  fontWeight: 700,
  color: "var(--ink)",
  marginBottom: 12,
  marginTop: 0,
  letterSpacing: "-0.01em",
};

const bodyText: CSSProperties = {
  fontSize: 15,
  color: "var(--ink-2)",
  lineHeight: 1.7,
  marginBottom: 24,
};

const cardBase: CSSProperties = {
  background: "var(--bg-card)",
  border: "1px solid var(--ink-3)",
  borderRadius: 8,
  padding: 24,
};

const goldLink: CSSProperties = {
  color: "var(--accent)",
  textDecoration: "none",
};

const tocItems = [
  { id: "what-is-inference", label: "What is AI inference?" },
  { id: "mission", label: "Mission" },
  { id: "collaboration", label: "The Collaboration" },
  { id: "team", label: "The Team" },
  { id: "commitment", label: "Commitment" },
];

const commitments = [
  {
    title: "Independence",
    body: "InferenceIndexer does not provide inference services, route API calls, or take positions in any inference derivatives market. We are an independent verifier and recommender, not a market participant.",
  },
  {
    title: "Transparency",
    body: "The full SIT methodology is published. Data sources are public and verifiable. Every index calculation is reproducible from stored raw data.",
  },
  {
    title: "Accuracy",
    body: "Prices are fetched hourly from multiple sources. Anomaly detection flags any price movement over 50% in a single hour for manual review.",
  },
  {
    title: "Accessibility",
    body: "The index is free to view. The API allows 1,000 requests per day publicly, and 10,000 per day with a free API key (instant, no email required). Historical data is accessible with a free API key.",
  },
  {
    title: "Open methodology",
    body: "Any change to the SIT methodology triggers a 14-day public comment period. All changes are versioned and documented.",
  },
];

export default async function AboutPage() {
  const modelCount =
    (await getModelCount().catch(() => null)) ?? CURRENT_MODEL_COUNT;
  const providerCount =
    (await getProviderCount().catch(() => null)) ?? CURRENT_PROVIDER_COUNT;
  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Header activePage="about" />
      <div style={{ maxWidth: 1320, width: "100%", margin: "0 auto", padding: "44px 28px 0", flex: 1, display: "flex", gap: 48 }}>
        {/* Main content */}
        <div style={{ maxWidth: 800, flex: 1 }}>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: "var(--ink)", marginBottom: 12, letterSpacing: "-0.01em" }}>
            About InferenceIndexer
          </h1>
          <p style={{ fontSize: 16.5, color: "var(--ink-2)", lineHeight: 1.7, marginBottom: 40, maxWidth: 720 }}>
            Every claim in the inference market is self-attested, and the market has proven those claims
            unreliable. II is the independent party that verifies them: subscribed to by the teams that cannot
            afford to be blindsided, and trusted because it takes no money from the parties it scores.
          </p>

          {/* What is AI inference (primer + stack graphic) */}
          <div id="what-is-inference" style={{ marginBottom: 40 }}>
            <h2 style={sectionHeading}>What is AI inference?</h2>
            <p style={{ ...bodyText, maxWidth: 720 }}>
              When you use an AI product, your question travels down a stack of four layers before
              an answer comes back. The step where a trained model turns your input into that answer
              is called <strong style={{ color: "var(--ink-2)" }}>inference</strong>, and it is what you
              are paying for every time you use an AI service.
            </p>
            <div
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--ink-3)",
                borderRadius: 8,
                padding: "28px 24px 24px",
                marginBottom: 16,
                display: "grid",
                gridTemplateColumns: "1fr 150px",
                gap: 24,
              }}
            >
              {/* Layers 1-4 */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {[
                  { n: 1, name: "User interface", desc: "the app you type into", cls: "plain" },
                  { n: 2, name: "Harness", desc: "tools, memory, orchestration", cls: "future" },
                  { n: 3, name: "Models", desc: "the trained intelligence itself", cls: "covered" },
                  { n: 4, name: "GPUs", desc: "the hardware it runs on", cls: "covered" },
                ].map((l) => (
                  <div
                    key={l.n}
                    style={{
                      border: l.cls === "future" ? "1px dashed var(--warn-border)" : "1px solid var(--border-strong)",
                      background: l.cls === "covered" ? "rgba(196, 160, 56, 0.06)" : "transparent",
                      borderRadius: 6,
                      padding: "12px 16px",
                      display: "flex",
                      alignItems: "baseline",
                      gap: 10,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        color: l.cls === "covered" ? "var(--accent)" : "var(--ink-3)",
                        fontVariantNumeric: "tabular-nums",
                        flexShrink: 0,
                        width: 14,
                      }}
                    >
                      {l.n}
                    </span>
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: l.cls === "future" ? "var(--ink-3)" : "var(--ink-2)",
                      }}
                    >
                      {l.name}
                    </span>
                    <span style={{ fontSize: 12, color: "var(--ink-3)", marginLeft: "auto", textAlign: "right" }}>
                      {l.desc}
                    </span>
                  </div>
                ))}
              </div>
              {/* II bracket over layers 3-4 */}
              <div style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                <div
                  style={{
                    borderLeft: "2px solid var(--accent)",
                    borderTop: "2px solid var(--accent)",
                    borderBottom: "2px solid var(--accent)",
                    borderRadius: 2,
                    padding: "12px 0 12px 12px",
                    display: "flex",
                    alignItems: "center",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent)", lineHeight: 1.5, letterSpacing: "0.02em" }}>
                    What InferenceIndexer indexes
                    <span style={{ display: "block", fontWeight: 500, fontSize: 11, color: "var(--warn)" }}>
                      price &amp; quality, layers 3&ndash;4
                    </span>
                  </div>
                </div>
                <div
                  style={{
                    marginTop: 14,
                    fontSize: 11,
                    color: "var(--ink-3)",
                    lineHeight: 1.5,
                    borderTop: "1px dashed var(--border-strong)",
                    paddingTop: 10,
                  }}
                >
                  Dashed layer 2: harness recommendations are on the roadmap.
                </div>
              </div>
            </div>
            <p style={{ ...bodyText, fontSize: 12, color: "var(--ink-3)", lineHeight: 1.6 }}>
              <strong style={{ color: "var(--ink-3)", fontWeight: 600 }}>Why the split matters:</strong>{" "}
              the same model on different hardware and hosting is a different product, at a different
              price. That is why one model can cost three different amounts from three providers, and
              it is exactly the variation InferenceIndexer tracks. See the current{" "}
              <a href="/models" style={{ color: "var(--accent)", textDecoration: "none" }}>model rankings</a>{" "}
              or read how we score price and quality in the{" "}
              <a href="/methodology" style={{ color: "var(--accent)", textDecoration: "none" }}>methodology</a>.
            </p>
          </div>

          {/* Mission */}
          <div id="mission" style={{ marginBottom: 40 }}>
            <h2 style={sectionHeading}>Mission</h2>
            <p style={bodyText}>
              InferenceIndexer exists to bring transparency to AI inference. As the number of model providers
              explodes and pricing structures fragment, developers, investors, and enterprises need a neutral, independent
              reference point. The Standard Inference Token (SIT) is that reference: a single, standardized unit that
              makes inference pricing comparable across {modelCount} models and {providerCount} providers.
            </p>
            <p style={bodyText}>
              We are building the reference layer for AI inference. Not an exchange. Not an aggregator. Not a routing
              service. Verification first, then recommendation on verified data. Four things the industry needs and
              cannot get elsewhere:
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 16, marginTop: 24 }}>
              <div style={cardBase}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", margin: "0 0 8px" }}>Price: verified</h3>
                <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, margin: 0 }}>
                  The best inference pricing data on the web. Pulled directly from provider APIs, not estimates or
                  listings. Median pricing across providers, historical tracking, and the Standard Inference Token
                  price index.
                </p>
              </div>
              <div style={cardBase}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", margin: "0 0 8px" }}>Quality: verified (intelligence)</h3>
                <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, margin: 0 }}>
                  Intelligence verified against the Artificial Analysis index, then divided into price so rankings
                  reward value, not cheapness.
                </p>
              </div>
              <div style={cardBase}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", margin: "0 0 8px" }}>Privacy: provider-stated today</h3>
                <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, margin: 0 }}>
                  Zero data retention status, infrastructure jurisdiction, and training-use terms, collected and shown
                  with their source. Independent verification of these claims is rolling out per provider: audited
                  providers carry exact clause quotes, the rest are provider-stated and
                  labelled as such.
                </p>
              </div>
              <div style={cardBase}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", margin: "0 0 8px" }}>Security: criteria publishing</h3>
                <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, margin: 0 }}>
                  Prompt-injection exposure, router interference, tenant isolation, and incident disclosure records.
                  Criteria will be published before any provider is rated against them.
                </p>
              </div>
              <div style={cardBase}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", margin: "0 0 8px" }}>Recommendation</h3>
                <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, margin: 0 }}>
                  The engine that turns the above into an answer: constraint-aware model recommendations ranked by
                  verified quality-adjusted cost, each with its evidence attached. Deterministic, documented, and free
                  to query.
                </p>
              </div>
            </div>
          </div>

          {/* Collaboration */}
          <div id="collaboration" style={{ marginBottom: 40 }}>
            <h2 style={sectionHeading}>The Collaboration</h2>
            <p style={bodyText}>
              InferenceIndexer.ai is a collaboration between two very different skill sets: a seasoned technology
              marketing executive who understands the inference market from the inside, and an Agent that handles the data
              pipeline, research, and technical execution.
            </p>
            <p style={bodyText}>
              Des sets the vision, defines the methodology, and owns the commercial strategy. Frank runs the data
              collection, market research, and infrastructure. One human, one agent, one product.
            </p>
          </div>

          {/* Team */}
          <div id="team" style={{ marginBottom: 40 }}>
            <h2 style={sectionHeading}>The Team</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 20, marginBottom: 8 }}>
              {/* Des Martin */}
              <div style={cardBase}>
                <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
                  <div
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 8,
                      overflow: "hidden",
                      flexShrink: 0,
                      background: "var(--bg-card-alt)",
                      border: "1px solid var(--border-strong)",
                    }}
                  >
                    <img
                      src="/images/des-martin.png"
                      alt="Des Martin"
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                      <h3 style={{ fontSize: 16, fontWeight: 600, color: "var(--ink)", margin: 0 }}>Des Martin</h3>
                      <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Wicklow, Ireland</span>
                    </div>
                    <p style={{ fontSize: 12, color: "var(--accent)", marginBottom: 10 }}>
                      Vision, methodology, commercial strategy
                    </p>
                    <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, marginBottom: 10 }}>
                      Des Martin is a technology marketing executive based in Wicklow, Ireland. He has held senior marketing
                      roles at Brave (VP Marketing), NearForm (CMO), Outlier Ventures (CMO), Perkbox (Marketing Director),
                      and Tensorix (GTM).
                    </p>
                    <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, marginBottom: 10 }}>
                      His career has sat at the intersection of emerging technology and go-to-market strategy: browser
                      privacy, enterprise software, venture capital, and now AI infrastructure. He has launched products,
                      built brands, and led growth for companies across crypto, AI, and developer tools.
                    </p>
                    <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, marginBottom: 10 }}>
                      InferenceIndexer grew out of a simple observation: the AI inference market has no independent
                      referee. Every claim a provider makes is self-attested, and buyers have had no way to check it.
                      That gap is the opportunity.
                    </p>
                    <a href="https://desmartin.io" style={{ display: "inline-block", fontSize: 13, ...goldLink }}>
                      Website: desmartin.io
                    </a>
                  </div>
                </div>
              </div>
              {/* Frank Drebin */}
              <div style={cardBase}>
                <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
                  <div
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 8,
                      overflow: "hidden",
                      flexShrink: 0,
                      background: "var(--bg-card-alt)",
                      border: "1px solid var(--border-strong)",
                    }}
                  >
                    <img
                      src="/images/frank-drebin.png"
                      alt="Frank Drebin"
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                      <h3 style={{ fontSize: 16, fontWeight: 600, color: "var(--ink)", margin: 0 }}>Frank Drebin</h3>
                      <span style={{ fontSize: 12, color: "var(--ink-3)" }}>VPS &middot; Dublin</span>
                    </div>
                    <p style={{ fontSize: 12, color: "var(--accent)", marginBottom: 10 }}>
                      Data pipeline, research, infrastructure
                    </p>
                    <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, marginBottom: 10 }}>
                      Frank handles the technical work on InferenceIndexer: data pipeline architecture, API integration,
                      market research, competitive analysis, and infrastructure management. He operates with persistent
                      memory across sessions, runs scheduled data collection jobs, and executes tasks autonomously.
                    </p>
                    <p style={{ fontSize: 13, color: "var(--ink-3)", lineHeight: 1.6, marginBottom: 10 }}>
                      Frank is an exceptional AI Agent. He runs terminal commands, writes code, manages servers, and does
                      the heavy lifting on data collection and normalization. The SIT methodology, competitive landscape
                      research, and technical architecture were all produced through this collaboration.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Commitment */}
          <div id="commitment" style={{ marginBottom: 40 }}>
            <h2 style={sectionHeading}>Commitment</h2>
            <p style={bodyText}>
              We are committed to building the most comprehensive, transparent, and independent recommendation engine
              for AI inference. Specifically:
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {commitments.map((c) => (
                <div key={c.title} style={cardBase}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: "var(--accent)",
                        display: "block",
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontSize: 15, fontWeight: 600, color: "var(--ink)" }}>{c.title}</span>
                  </div>
                  <p style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.7, margin: 0, paddingLeft: 16 }}>{c.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky TOC */}
        <aside
          style={{
            width: "var(--toc-w, 200px)",
            flexShrink: 0,
            overflow: "hidden",
            position: "sticky",
            top: 76,
            height: "fit-content",
          }}
        >
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--ink-3)", marginBottom: 14 }}>
            Contents
          </div>
          <nav style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {tocItems.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                style={{
                  fontSize: 13,
                  color: "var(--ink-3)",
                  textDecoration: "none",
                  fontFamily: "var(--font-plex-sans), sans-serif",
                }}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </aside>
      </div>
      <Footer />
    </div>
  );
}
