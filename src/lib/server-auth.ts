// Server-side authorization boundary for the demo REST API.
// NOT a substitute for Laravel Sanctum — this only gates the demo deployment.
// Every mutating route must call one of these helpers. GET routes stay readable in the demo.
import { NextRequest, NextResponse } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { PERMISSION_MATRIX, type Permission } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import crypto from "node:crypto";

export interface ServerSession { userId: string; role: Role; name: string }

// ─── Stateless signed demo tokens ───
// API route bundles and serverless instances do not share process memory. Signed, expiring
// claims let a token issued by /auth/login be verified by any API route without a registry.
// This is demo-only; production authentication belongs in Laravel Sanctum.
const TOKEN_PREFIX = "demo-token-";
export const DEMO_AUTH_COOKIE = "cheraghestan-demo-session";
export const DEMO_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEMO_FALLBACK_SECRET = "cheraghestan-demo-token-signing-key-change-for-production";
interface DemoTokenClaims { sub: string; exp: number; nonce: string }

function signingSecret(): string {
  // Set the same DEMO_AUTH_SECRET on every hosted instance to keep login valid across workers.
  // The fallback only keeps this mock/demo app usable when no server secret is configured.
  return process.env.DEMO_AUTH_SECRET || DEMO_FALLBACK_SECRET;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

export function issueDemoToken(userId: string): string {
  const claims: DemoTokenClaims = {
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + DEMO_TOKEN_TTL_SECONDS,
    nonce: crypto.randomBytes(16).toString("base64url"),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${TOKEN_PREFIX}${payload}.${sign(payload)}`;
}

function demoAuthCookieOptions(req: NextRequest) {
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  const secure = process.env.NODE_ENV === "production" || req.nextUrl.protocol === "https:" || forwardedProto === "https";
  return { httpOnly: true, sameSite: secure ? "none" as const : "lax" as const, secure, path: "/" };
}

export function setDemoAuthCookie(response: NextResponse, token: string, req: NextRequest): NextResponse {
  response.cookies.set(DEMO_AUTH_COOKIE, token, { ...demoAuthCookieOptions(req), maxAge: DEMO_TOKEN_TTL_SECONDS });
  return response;
}

export function clearDemoAuthCookie(response: NextResponse, req: NextRequest): NextResponse {
  response.cookies.set(DEMO_AUTH_COOKIE, "", { ...demoAuthCookieOptions(req), maxAge: 0 });
  return response;
}

function decodeDemoToken(token: string): DemoTokenClaims | null {
  const match = /^demo-token-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!match) return null;
  const [, payload, signature] = match;
  const expected = Buffer.from(sign(payload), "base64url");
  let received: Buffer;
  try { received = Buffer.from(signature, "base64url"); } catch { return null; }
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<DemoTokenClaims>;
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number" || typeof claims.nonce !== "string") return null;
    if (!Number.isSafeInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    return claims as DemoTokenClaims;
  } catch {
    return null;
  }
}

/** Resolves the session from Authorization: Bearer <signed demo token issued at login>. */
export function getSession(req: NextRequest): ServerSession | null {
  if (process.env.DEMO_AUTH_ENABLED === "false") return null; // demo auth explicitly disabled
  const authorization = req.headers.get("authorization") ?? "";
  const bearerToken = /^Bearer\s+(demo-token-[A-Za-z0-9_.-]+)$/.exec(authorization.trim())?.[1];
  // Cookie auth avoids depending on client-side localStorage rehydration; retain Bearer for API clients.
  const tokens = [req.cookies.get(DEMO_AUTH_COOKIE)?.value, bearerToken].filter((token): token is string => Boolean(token));
  for (const token of tokens) {
    const claims = decodeDemoToken(token);
    if (!claims) continue;
    const user = demoStore.data.users.find(candidate => candidate.id === claims.sub);
    if (user) return { userId: user.id, role: user.role, name: user.name };
  }
  return null;
}

const unauthorized = () =>
  NextResponse.json({ success: false, error: { code: "UNAUTHENTICATED", message: "برای این عملیات باید وارد شوید" } }, { status: 401 });
const forbidden = (message = "شما اجازهٔ این عملیات را ندارید") =>
  NextResponse.json({ success: false, error: { code: "FORBIDDEN", message } }, { status: 403 });

/** Any authenticated demo user. */
export function requireAuth(req: NextRequest): { session: ServerSession } | { response: NextResponse } {
  const session = getSession(req);
  return session ? { session } : { response: unauthorized() };
}

/** Authenticated + role permission (server-enforced; the UI matrix is only for visibility). */
export function requirePermission(req: NextRequest, perm: Permission): { session: ServerSession } | { response: NextResponse } {
  const session = getSession(req);
  if (!session) return { response: unauthorized() };
  if (!PERMISSION_MATRIX[session.role]?.includes(perm)) {
    return { response: forbidden(`برای این عملیات نقش «${session.role}» مجاز نیست`) };
  }
  return { session };
}

export const hasPermission = (role: Role, perm: Permission) => PERMISSION_MATRIX[role]?.includes(perm) ?? false;

/** Mutating an entity owned by another user requires elevated role. */
export const isManager = (role: Role) => role === "general_manager" || role === "sales_supervisor";

// ─── Login throttling (demo-scale, in-process) ───
const attempts = new Map<string, { count: number; resetAt: number }>();
export interface ThrottleVerdict { allowed: boolean; retryAfterSec: number }
export function checkLoginThrottle(key: string, maxAttempts = 10, windowMs = 10 * 60_000): ThrottleVerdict {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || now >= rec.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  rec.count += 1;
  if (rec.count > maxAttempts) return { allowed: false, retryAfterSec: Math.ceil((rec.resetAt - now) / 1000) };
  return { allowed: true, retryAfterSec: 0 };
}
/** Visible for tests — resets throttle state. */
export function __resetLoginThrottle() { attempts.clear(); }

// ─── One-line gates for route handlers (return NextResponse on failure, null on success) ───
type GateResult = NextResponse | null;
export const authGate = (req: NextRequest): GateResult => {
  const r = requireAuth(req);
  return "response" in r ? r.response : null;
};
const gateFor = (perm: Permission) => (req: NextRequest): GateResult => {
  const r = requirePermission(req, perm);
  return "response" in r ? r.response : null;
};
export const settingsManageGate = gateFor("settings.manage");
export const visitorsManageGate = gateFor("visitors.manage");
export const productsManageGate = gateFor("products.manage");
export const territoriesManageGate = gateFor("territories.manage");
export const routesManageGate = gateFor("routes.manage");
export const tasksManageGate = gateFor("tasks.manage");
