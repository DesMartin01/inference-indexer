import crypto from "crypto";

const ADMIN_SECRET = process.env.ADMIN_SECRET || "";
const COOKIE_NAME = "ii_admin_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7d, must match COOKIE_MAX_AGE in login route

function sign(value: string): string {
  return crypto
    .createHmac("sha256", ADMIN_SECRET)
    .update(value)
    .digest("base64url");
}

function checkOne(value: string): { valid: boolean; reason: string; age_minutes: number | null } {
  const parts = value.split(".");
  if (parts.length !== 3) return { valid: false, reason: "malformed", age_minutes: null };
  if (parts[0] !== "v1") return { valid: false, reason: "bad_version", age_minutes: null };
  const issuedMs = Number(parts[1]);
  if (!Number.isFinite(issuedMs)) return { valid: false, reason: "bad_issued", age_minutes: null };
  const ageMinutes = Math.round((Date.now() - issuedMs) / 60000);
  if (Date.now() - issuedMs > MAX_AGE_MS) return { valid: false, reason: "expired", age_minutes: ageMinutes };
  const expected = sign(`v1.${parts[1]}`);
  const a = Buffer.from(expected);
  const b = Buffer.from(parts[2]);
  if (a.length !== b.length) return { valid: false, reason: "bad_sig_len", age_minutes: ageMinutes };
  if (!crypto.timingSafeEqual(a, b)) return { valid: false, reason: "bad_sig", age_minutes: ageMinutes };
  return { valid: true, reason: "ok", age_minutes: ageMinutes };
}

/**
 * Verify the admin session cookie. True if ANY cookie with our name is present,
 * correctly signed, and not expired. (Some browsers can accumulate two cookies
 * for the same name across apex/www scopes; checking only the first broke auth.)
 */
export function isAdminCookie(cookieHeader: string | null | undefined): boolean {
  return adminCookieStatus(cookieHeader).valid;
}

export interface CookieStatus {
  valid: boolean;
  count: number;
  cookies: Array<{ index: number; valid: boolean; reason: string; age_minutes: number | null }>;
}

/** Diagnostics: status of every ii_admin_session cookie in the header. No values exposed. */
export function adminCookieStatus(cookieHeader: string | null | undefined): CookieStatus {
  if (!cookieHeader || !ADMIN_SECRET) {
    return { valid: false, count: 0, cookies: [] };
  }
  const re = new RegExp(`${COOKIE_NAME}=([^;]+)`, "g");
  const out: CookieStatus["cookies"] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(cookieHeader)) !== null) {
    const res = checkOne(m[1]);
    out.push({ index: out.length, valid: res.valid, reason: res.reason, age_minutes: res.age_minutes });
  }
  return { valid: out.some((c) => c.valid), count: out.length, cookies: out };
}

export function adminLogoutPath(): string {
  return "/admin/logout";
}
