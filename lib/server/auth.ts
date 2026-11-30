/**
 * Server-side API protection.
 *
 * - `requireUser` verifies a Firebase ID token ("Authorization: Bearer <idToken>")
 *   through Google's Identity Toolkit REST endpoint (no firebase-admin needed) and
 *   caches the verdict for 5 minutes.
 * - `rateLimit` is a small in-memory sliding-window limiter. It is per server
 *   instance (fine for a prototype / single instance; use Redis/Upstash for a
 *   multi-instance deployment).
 *
 * Local development without Firebase credentials: set DPR_IQ_DEV_AUTH_BYPASS=1.
 * The bypass is ignored when NODE_ENV === "production".
 */
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export interface AuthedUser {
  uid: string;
  email?: string;
}

type Verdict = { user: AuthedUser; exp: number };
const verdictCache = new Map<string, Verdict>();
const CACHE_MS = 5 * 60 * 1000;

function unauthorized(message: string, status = 401) {
  return NextResponse.json({ error: message }, { status });
}

export async function requireUser(
  req: NextRequest
): Promise<{ user: AuthedUser; response?: undefined } | { user?: undefined; response: NextResponse }> {
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.DPR_IQ_DEV_AUTH_BYPASS === "1"
  ) {
    return { user: { uid: "dev-user" } };
  }

  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return { response: unauthorized("Authentication required") };

  const key = crypto.createHash("sha256").update(token).digest("hex");
  const hit = verdictCache.get(key);
  if (hit && hit.exp > Date.now()) return { user: hit.user };

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    return { response: unauthorized("Server auth is not configured", 500) };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return { response: unauthorized("Invalid or expired session") };
    const json = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string }>;
    };
    const u = json.users?.[0];
    if (!u?.localId) return { response: unauthorized("Invalid session") };

    const user: AuthedUser = { uid: u.localId, email: u.email };
    verdictCache.set(key, { user, exp: Date.now() + CACHE_MS });
    if (verdictCache.size > 500) {
      const now = Date.now();
      for (const [k, v] of verdictCache) if (v.exp < now) verdictCache.delete(k);
    }
    return { user };
  } catch {
    return { response: unauthorized("Could not verify session", 503) };
  }
}

const buckets = new Map<string, number[]>();

/** Returns a 429 response when the caller exceeded `limit` hits per `windowMs`. */
export function rateLimit(
  uid: string,
  bucket: string,
  limit: number,
  windowMs: number
): NextResponse | null {
  const key = `${bucket}:${uid}`;
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    const retry = Math.ceil((windowMs - (now - hits[0])) / 1000);
    const res = NextResponse.json(
      { error: "Too many requests. Please slow down." },
      { status: 429 }
    );
    res.headers.set("Retry-After", String(retry));
    return res;
  }
  hits.push(now);
  buckets.set(key, hits);
  return null;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/** requireUser + per-user rate limit in one call. */
export async function guard(
  req: NextRequest,
  bucket: string,
  limit: number,
  windowMs: number
): Promise<{ user: AuthedUser; response?: undefined } | { user?: undefined; response: NextResponse }> {
  const auth = await requireUser(req);
  if (auth.response) return { response: auth.response };
  const limited = rateLimit(auth.user.uid, bucket, limit, windowMs);
  if (limited) return { response: limited };
  return { user: auth.user };
}

/** Parse a JSON body, refusing anything larger than `maxBytes` (413). */
export async function readJsonLimited<T>(
  req: NextRequest,
  maxBytes: number
): Promise<{ data: T; response?: undefined } | { data?: undefined; response: NextResponse }> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { response: NextResponse.json({ error: "Request too large" }, { status: 413 }) };
  }
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { response: NextResponse.json({ error: "Could not read request body" }, { status: 400 }) };
  }
  if (text.length > maxBytes) {
    return { response: NextResponse.json({ error: "Request too large" }, { status: 413 }) };
  }
  try {
    return { data: JSON.parse(text) as T };
  } catch {
    return { response: NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 }) };
  }
}
