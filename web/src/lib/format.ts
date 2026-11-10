// Pure formatting/display helpers shared by server pages AND client components.
// Split from lib/api.ts (B8, 2026-10-21): lib/api.ts is server-only (it builds
// the X-SSR-Secret header), so anything a "use client" file imports at runtime
// must live here instead.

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
