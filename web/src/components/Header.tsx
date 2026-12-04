"use client";

// Site header + footer (PRD-II-v2 section 9.3, locked 2 Dec 2026).
//
// Header: 5 top-level links (Models, Providers, API & MCP, Methodology, About),
// the Slate/Daylight theme toggle, and the DPA-alerts CTA. Kept deliberately
// scannable: the complete page directory lives in the footer so crawlers,
// agents, and repeat users reach every page in one click.
//
// Theme: Slate is the default (html[data-theme="slate"], set in layout.tsx);
// the toggle writes localStorage "ii_theme" and flips the attribute. The
// pre-paint bootstrap script in layout.tsx applies the saved choice before
// first paint, so there is no dark flash.

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useModelCount, useProviderCount } from "@/lib/use-model-count";
import { CURRENT_MODEL_COUNT, CURRENT_PROVIDER_COUNT } from "@/lib/counts";

const NAV_LINKS: { href: string; label: string; key: string }[] = [
  { href: "/models", label: "Models", key: "models" },
  { href: "/providers", label: "Providers", key: "providers" },
  { href: "/api-docs", label: "API & MCP", key: "api" },
  { href: "/methodology", label: "Methodology", key: "methodology" },
  { href: "/about", label: "About", key: "about" },
];

function ThemeToggle() {
  const [theme, setTheme] = useState<"slate" | "daylight">("slate");

  // The pre-paint bootstrap in layout.tsx may already have applied a saved
  // preference; read it after mount and mirror it in the toggle UI.
  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme");
    if (current === "daylight" || current === "slate") setTheme(current);
  }, []);

  const applyTheme = (next: "slate" | "daylight") => {
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("ii_theme", next);
    } catch {}
  };

  return (
    <div className="theme-switch" role="group" aria-label="Color theme">
      <button
        type="button"
        className={`theme-btn${theme === "slate" ? " active" : ""}`}
        aria-pressed={theme === "slate"}
        onClick={() => applyTheme("slate")}
      >
        Slate
      </button>
      <button
        type="button"
        className={`theme-btn${theme === "daylight" ? " active" : ""}`}
        aria-pressed={theme === "daylight"}
        onClick={() => applyTheme("daylight")}
      >
        Daylight
      </button>
    </div>
  );
}

export function Header({ activePage = "" }: { activePage?: string }) {
  const [loggedIn, setLoggedIn] = useState(false);

  // Check auth state
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      setLoggedIn(!!session);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setLoggedIn(!!session);
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <header className="site-header">
      <div className="ii-container header-inner">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/profile-icon.png" alt="InferenceIndexer" width={20} height={20} style={{ borderRadius: "3px" }} />
          <span>
            {"InferenceIndexer"}
            <span className="brand-tld">{".ai"}</span>
          </span>
        </Link>
        <nav className="main-nav" aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.key}
              href={l.href}
              style={activePage === l.key ? { color: "var(--accent)" } : undefined}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="header-right">
          <ThemeToggle />
          <Link href="/reports/zdr-audit-dec-2026" className="btn btn-primary">
            Get DPA Alerts
          </Link>
          {loggedIn ? (
            <Link
              href="/dashboard"
              style={{ fontSize: "13.5px", fontWeight: 500, color: "var(--accent)" }}
            >
              Dashboard
            </Link>
          ) : (
            <Link
              href="/login"
              style={{ fontSize: "13.5px", fontWeight: 500, color: "var(--ink-2)" }}
            >
              Login
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

const FOOTER_GROUPS: { caption: string; links: { href: string; label: string }[] }[] = [
  {
    caption: "Core",
    links: [
      { href: "/models", label: "Models" },
      { href: "/providers", label: "Providers" },
      { href: "/compare/eu-sovereign-inference-providers", label: "EU Sovereign Providers" },
      { href: "/reports/zdr-audit-dec-2026", label: "ZDR Audit Report" },
      { href: "/methodology", label: "Methodology" },
    ],
  },
  {
    caption: "Developers & Agents",
    links: [
      { href: "/api-docs", label: "API & MCP" },
      { href: "/for-agents", label: "For Agents" },
      { href: "/embed-docs", label: "Embed" },
      { href: "/harnesses", label: "Harnesses" },
      { href: "/llms.txt", label: "llms.txt" },
    ],
  },
  {
    caption: "Indexes & Quality",
    links: [
      { href: "/embeddings", label: "Embeddings" },
      { href: "/model-type", label: "Model Type" },
      { href: "/data-quality", label: "Data Quality" },
      { href: "/providers/submit", label: "Dispute or Submit DPA Evidence" },
    ],
  },
  {
    caption: "Company & Legal",
    links: [
      { href: "/about", label: "About" },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
    ],
  },
];

export function Footer({ models, providers, updatedAt = "" }: { models?: number; providers?: number; updatedAt?: string }) {
  // Single source of truth: the live model count comes from the API hook.
  // Any explicit `models` prop is a fallback override (e.g. homepage passing
  // its already-fetched count to avoid a duplicate fetch).
  const liveModels = useModelCount(models ?? CURRENT_MODEL_COUNT);
  // Live registered-provider count, cached at module scope. Any explicit
  // `providers` prop is only a fallback override (so pages can't drift the
  // number); the API's registered count is the source of truth.
  const liveProviders = useProviderCount(providers ?? CURRENT_PROVIDER_COUNT);
  // Updated timestamp must be data-driven and stable. A render-time new Date()
  // here made every ISR regeneration produce different HTML, which Vercel
  // charges as an ISR Write even when no data changed. Pages without an
  // explicit updatedAt simply omit the "Last updated" segment.
  const updated = updatedAt;

  return (
    <footer className="site-footer">
      <div className="ii-container">
        <div className="footer-inner">
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: "220px" }}>
            <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--ink)" }}>
              InferenceIndexer<span style={{ color: "var(--accent)" }}>.ai</span>
            </span>
            <span style={{ fontSize: "13px", color: "var(--ink-2)" }}>
              Independent Inference Trust & Effective-Cost Engine
            </span>
          </div>
          <div style={{ display: "flex", gap: "32px", flexWrap: "wrap" }}>
            {FOOTER_GROUPS.map((group) => (
              <div key={group.caption} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "var(--ink-3)",
                  }}
                >
                  {group.caption}
                </span>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {group.links.map((l) => (
                    <Link key={l.href + l.label} href={l.href} style={{ fontSize: "13px" }}>
                      {l.label}
                    </Link>
                  ))}
                  {group.caption === "Company & Legal" && (
                    <a
                      href="https://x.com/inferenceindex"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "5px" }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style={{ opacity: 0.7 }} aria-hidden="true">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                      </svg>
                      @inferenceindex
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="footer-meta">
          {liveModels} models · {liveProviders} providers{updated ? ` · Last updated: ${updated}` : ""}
        </div>
      </div>
    </footer>
  );
}
