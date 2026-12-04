// Server-side authorization boundary for the demo REST API.
// NOT a substitute for Laravel Sanctum — this only gates the demo deployment.
// Every mutating route must call one of these helpers. GET routes stay readable in the demo.
import { NextRequest, NextResponse } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { PERMISSION_MATRIX, type Permission } from "@/lib/permissions";
import type { Role } from "@/lib/types";

export interface ServerSession { userId: string; role: Role; name: string }

// ─── Demo token registry (process-local, in-memory) ───
// Tokens are random (128-bit) and only exist after a real login — they are NOT enumerable,
// unlike the old `demo-token-<userId>` scheme where any token could be forged by hand.
// Server restart ⇒ all sessions invalidated (re-login required). Production: Laravel Sanctum.
import crypto from "node:crypto";

type DemoAuthGlobal = typeof globalThis & { __cheraghestanDemoTokenRegistry?: Map<string, string> };
const authGlobal = globalThis as DemoAuthGlobal;
// Keep sessions stable through Next.js development HMR; a full server restart still expires them.
const tokenRegistry = authGlobal.__cheraghestanDemoTokenRegistry ??= new Map<string, string>(); // token → userId
const TOKEN_PREFIX = "demo-token-";

export function issueDemoToken(userId: string): string {
  const token = `${TOKEN_PREFIX}${crypto.randomBytes(16).toString("hex")}`;
  tokenRegistry.set(token, userId);
  return token;
}

export function revokeDemoToken(token: string): void { tokenRegistry.delete(token); }

/** TEST-ONLY: clears the registry between test runs. */
export function __clearDemoTokens(): void { tokenRegistry.clear(); }

/** Resolves the session from Authorization: Bearer <random demo token issued at login>. */
export function getSession(req: NextRequest): ServerSession | null {
  if (process.env.DEMO_AUTH_ENABLED === "false") return null; // demo auth explicitly disabled
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(demo-token-[a-f0-9]{32})$/.exec(h.trim());
  if (!m) return null;
  const id = tokenRegistry.get(m[1]);
  if (!id) return null;
  const u = demoStore.data.users.find(u => u.id === id);
  if (!u) return null;
  return { userId: u.id, role: u.role, name: u.name };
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
