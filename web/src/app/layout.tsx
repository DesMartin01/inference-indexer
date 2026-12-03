import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { getModelCount } from "@/lib/api";
import { CURRENT_MODEL_COUNT } from "@/lib/counts";

// PRD-II-v2 section 9 (locked 2 Dec 2026): IBM Plex Sans carries UI and all
// numbers (tabular-nums preserved), IBM Plex Mono is code-only. Replaces the
// previous Inter / JetBrains Mono pairing site-wide via the CSS aliases in
// globals.css (--font-inter / --font-jetbrains-mono point at these).
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const count = (await getModelCount().catch(() => 0)) || CURRENT_MODEL_COUNT;
  return {
  title: "InferenceIndexer.ai: Inference Recommendation Engine",
  description:
    `The Standard Inference Token (SIT) is a standardized unit for tracking AI inference prices across providers. ${count} models, updated hourly.`,
  };
}

// Theme bootstrap: Slate is the default; a saved Daylight preference is
// applied BEFORE first paint so there is no dark flash. Runs inline in <head>,
// wrapped in try/catch (localStorage can throw in private-mode browsers).
const themeScript = `try{var t=localStorage.getItem("ii_theme");if(t==="daylight"||t==="slate"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}`;

// Google Analytics
const GA_ID = "G-8L4MLB262D";
const gaScript = `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${GA_ID}');
`;

// Site-wide structured data (WebSite + Organization) for search engines & AI agents.
const siteSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://www.inferenceindexer.ai/#website",
      url: "https://www.inferenceindexer.ai/",
      name: "InferenceIndexer",
      description:
        "Inference Recommendation Engine for price, quality, security and privacy. Live and historical inference pricing across providers.",
      publisher: { "@id": "https://www.inferenceindexer.ai/#organization" },
    },
    {
      "@type": "Organization",
      "@id": "https://www.inferenceindexer.ai/#organization",
      name: "InferenceIndexer.ai",
      url: "https://www.inferenceindexer.ai/",
      logo: "https://www.inferenceindexer.ai/profile-icon.png",
      sameAs: ["https://x.com/inferenceindex"],
      description:
        "AI inference recommendation engine for price, quality, security and privacy. Live and historical pricing, direct from providers.",
    },
  ],
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline theme bootstrap may switch
    // data-theme to a saved Daylight preference before React hydrates.
    <html
      lang="en"
      data-theme="slate"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
    >
      <head>
        {/* Theme bootstrap must run before first paint */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Google Analytics */}
        <script async src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} />
        <script dangerouslySetInnerHTML={{ __html: gaScript }} />
        {/* Structured data for search engines & AI agents */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteSchema) }}
        />
      </head>
      <body className="min-h-full">
        <Suspense fallback={null}>{children}</Suspense>
      </body>
    </html>
  );
}
