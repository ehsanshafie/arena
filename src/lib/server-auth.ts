// Server-side authorization boundary for the demo REST API.
// This deliberately lightweight identity header is permitted ONLY for the mock demo provider.
// Never use it as production authentication; production sessions belong in Laravel Sanctum.
import { NextRequest, NextResponse } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { PERMISSION_MATRIX, type Permission } from "@/lib/permissions";
import {
  PERMISSION_ACCESS, allows, defaultAccessControlState, resolveLevel,
  type AccessControlState, type AccessLevel,
} from "@/lib/access-control";
import type { Role } from "@/lib/types";

export interface ServerSession { userId: string; role: Role; name: string }

/** Resolve the client-selected account for the demo UI; API instances need no shared session store. */
export function getSession(req: NextRequest): ServerSession | null {
  if (process.env.DEMO_AUTH_ENABLED === "false") return null;
  if ((process.env.DATA_PROVIDER ?? "mock").toLowerCase() !== "mock") return null;
  const userId = req.headers.get("x-demo-user-id")?.trim();
  if (!userId) return null;
  const user = demoStore.data.users.find(candidate => candidate.id === userId);
  return user ? { userId: user.id, role: user.role, name: user.name } : null;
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

// ─── Configurable access levels (Settings → سطح دسترسی‌ها) ───
/** Stored access-level configuration; tolerates old snapshots that predate the feature. */
export function accessState(): AccessControlState {
  const stored = (demoStore.data as { accessControl?: AccessControlState }).accessControl;
  return stored ?? defaultAccessControlState();
}

/** Effective level of one feature for a session (role baseline + per-user override). */
export function sessionLevel(session: ServerSession, feature: string): AccessLevel {
  return resolveLevel(session.role, session.userId, feature, accessState());
}

/** True when the session may at least view the feature. */
export function sessionCanView(session: ServerSession, feature: string): boolean {
  return allows(sessionLevel(session, feature), "view");
}

/** True when the session may create/update/delete inside the feature. */
export function sessionCanEdit(session: ServerSession, feature: string): boolean {
  return allows(sessionLevel(session, feature), "edit");
}

/** Authenticated + effective permission (static matrix ∧ configured level). */
export function requirePermission(req: NextRequest, perm: Permission): { session: ServerSession } | { response: NextResponse } {
  const session = getSession(req);
  if (!session) return { response: unauthorized() };
  if (perm === "demo.reset") {
    // Destructive demo operation — never delegated to Supervisor/Visitor.
    if (session.role !== "general_manager") return { response: forbidden("بازنشانی داده فقط برای مدیر عامل مجاز است") };
    return { session };
  }
  const rule = PERMISSION_ACCESS[perm];
  if (!rule) return PERMISSION_MATRIX[session.role]?.includes(perm) ? { session } : { response: forbidden("شما اجازهٔ این عملیات را ندارید") };
  if (!allows(sessionLevel(session, rule.feature), rule.min)) {
    const needed = rule.min === "edit" ? "ویرایش" : "نمایش";
    return { response: forbidden(`دسترسی «${needed}» برای این بخش توسط مدیر سامانه محدود شده است`) };
  }
  return { session };
}

/**
 * Guard that also requires a minimum level on a *second* feature — e.g. approvals need
 * both the orders area and the approval action.
 */
export function requireLevel(req: NextRequest, feature: string, min: AccessLevel = "view"): { session: ServerSession } | { response: NextResponse } {
  const session = getSession(req);
  if (!session) return { response: unauthorized() };
  if (!allows(sessionLevel(session, feature), min)) {
    return { response: forbidden(`سطح دسترسی شما برای این بخش «${min === "edit" ? "ویرایش" : "نمایش"}» را پوشش نمی‌دهد`) };
  }
  return { session };
}

export const hasPermission = (role: Role, perm: Permission, userId?: string | null, state?: AccessControlState) => {
  if (!role) return false;
  const rule = PERMISSION_ACCESS[perm];
  if (!rule) return PERMISSION_MATRIX[role]?.includes(perm) ?? false;
  if (perm === "demo.reset" && role !== "general_manager") return false;
  return allows(resolveLevel(role, userId, rule.feature, state ?? accessState()), rule.min);
};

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
export const settingsViewGate = gateFor("settings.view");
/** Configuring access levels is limited to the general manager, like settings.manage. */
export const accessLevelsManageGate = gateFor("settings.manage");
export const visitorsManageGate = gateFor("visitors.manage");
export const productsManageGate = gateFor("products.manage");
export const territoriesManageGate = gateFor("territories.manage");
export const routesManageGate = gateFor("routes.manage");
export const tasksManageGate = gateFor("tasks.manage");
export const customersManageGate = gateFor("customers.manage");
export const customersViewGate = gateFor("customers.view");
export const visitsManageGate = gateFor("visits.manage");
export const visitsViewGate = gateFor("visits.view");
export const ordersViewGate = gateFor("orders.view");
export const ordersCreateGate = gateFor("orders.create");
export const ordersApproveGate = gateFor("orders.approve");
export const ordersFulfillGate = gateFor("orders.fulfill");
export const visitorsViewGate = gateFor("visitors.view");
export const productsViewGate = gateFor("products.manage");
export const routesViewGate = gateFor("routes.view");
export const territoriesViewGate = gateFor("territories.view");
export const attendanceViewGate = gateFor("attendance.view");
export const attendanceManageGate = gateFor("attendance.manage");
export const tasksViewGate = gateFor("tasks.view");
export const reportsViewGate = gateFor("reports.view");
export const promotionsViewGate = gateFor("settings.view");
export const mapViewGate = gateFor("map.view");

/**
 * Feature-level gates that read the configurable access matrix (Settings → سطح دسترسی‌ها).
 * Use `featureViewGate` on read endpoints and `featureEditGate` on writes so a section
 * configured as «فقط نمایش» genuinely rejects mutations server-side.
 */
export const featureViewGate = (feature: string) => (req: NextRequest): GateResult => {
  const result = requireAuth(req);
  if ("response" in result) return result.response;
  if (!sessionCanView(result.session, feature)) {
    return forbidden("دسترسی این بخش توسط مدیر سامانه بسته شده است");
  }
  return null;
};
export const featureEditGate = (feature: string) => (req: NextRequest): GateResult => {
  const result = requireAuth(req);
  if ("response" in result) return result.response;
  if (!sessionCanEdit(result.session, feature)) {
    return forbidden("سطح دسترسی شما برای این بخش «فقط نمایش» است؛ امکان ثبت یا ویرایش وجود ندارد");
  }
  return null;
};
