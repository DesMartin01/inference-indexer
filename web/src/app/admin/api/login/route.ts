import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

// Server-side only. Never expose ADMIN_SECRET to the client.
const ADMIN_SECRET = process.env.ADMIN_SECRET || "";
// Signing key for the session cookie. Derived from ADMIN_SECRET so we don't
// need a second env var.
const COOKIE_NAME = "ii_admin_session";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days (owner-only internal area)

function sign(value: string): string {
  return crypto
    .createHmac("sha256", ADMIN_SECRET)
    .update(value)
    .digest("base64url");
}

export async function GET() {
  return NextResponse.json({ ok: true });
}

let lastAttempt: number | null = null;

function issueCookie(): string {
  const issued = Date.now().toString();
  const payload = `v1.${issued}`;
  const signature = sign(payload);
  return `${payload}.${signature}`;
}

function setSessionCookie(res: NextResponse) {
  res.cookies.set({
    name: COOKIE_NAME,
    value: issueCookie(),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") || "";
  let password = "";
  let isForm = false;

  try {
    if (contentType.includes("application/json")) {
      const body = await request.json();
      password = (body?.password || "") as string;
    } else {
      // Native browser form POST (most robust cookie path - no fetch involved)
      isForm = true;
      const form = await request.formData();
      password = (form.get("password") || "") as string;
    }
  } catch {
    return NextResponse.json({ success: false, error: "Invalid request." }, { status: 400 });
  }

  const now = Date.now();
  if (lastAttempt && now - lastAttempt < 2000 && password !== ADMIN_SECRET) {
    if (isForm) return NextResponse.redirect(new URL("/admin/login?e=rate", request.url), 303);
    return NextResponse.json(
      { success: false, error: "Too many attempts. Try again in a moment." },
      { status: 429 }
    );
  }
  lastAttempt = now;

  if (!ADMIN_SECRET) {
    return NextResponse.json({ success: false, error: "Admin auth not configured." }, { status: 500 });
  }

  if (password !== ADMIN_SECRET) {
    if (isForm) return NextResponse.redirect(new URL("/admin/login?e=wrong", request.url), 303);
    return NextResponse.json({ success: false, error: "Incorrect password." }, { status: 401 });
  }

  if (isForm) {
    // 303: browser navigates to /admin WITH the fresh cookie attached.
    const res = NextResponse.redirect(new URL("/admin", request.url), 303);
    setSessionCookie(res);
    return res;
  }

  const res = NextResponse.json({ success: true });
  setSessionCookie(res);
  return res;
}
