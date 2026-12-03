import { NextRequest, NextResponse } from "next/server";

// SSR proxy for POST /v1/alerts/subscribe (PRD-II-v2 Phase 1).
// Same-origin for the browser; server-side rate limiting comes from the API's
// anonymous key quota. No secrets involved: subscribe is a public endpoint.

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let res: Response;
    try {
      res = await fetch(`${API_URL}/v1/alerts/subscribe`, {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } finally {
      clearTimeout(timeout);
    }
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json(
      { error: { code: "upstream_error", message: "Could not subscribe right now. Please try again." } },
      { status: 502 }
    );
  }
}
