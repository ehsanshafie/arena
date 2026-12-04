// ─── Access Levels API (سطح دسترسی‌ها) ───
// GET  /api/v1/access-levels  → config for the settings editor + effective levels of the caller
// PATCH /api/v1/access-levels → change role baselines (scope: "role") with optimistic versioning
// POST /api/v1/access-levels  → per-user override actions (set / reset / switch role, scope: "user")
// Only the general manager may read the full configuration or change it; other users
// receive their own effective levels (used by the UI to hide navigation & actions).
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { fail, notFound, ok, parseBody, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { accessState, requireAuth, sessionCanEdit } from "@/lib/server-auth";
import {
  ACCESS_FEATURE_KEYS, ACCESS_MODULES, ACCESS_SUBJECT_ROLES, defaultAccessControlState,
  effectiveLevels, normalizeLevels, overrideCount, roleBaseline, type AccessLevels, type AccessSubjectRole,
} from "@/lib/access-control";
import type { DemoDataset } from "@/lib/types";

const isManager = (role: string) => role === "general_manager";
// A partial patch only changes the keys it sends; everything else keeps the stored baseline.
const sanitize = (input: Record<string, unknown>, base: AccessLevels): AccessLevels => normalizeLevels(input as AccessLevels, base);

const audit = (ds: DemoDataset, message: string, actor: string) => {
  ds.activities.unshift({
    id: `act-${crypto.randomUUID()}`,
    type: "access.updated",
    message,
    visitorId: actor,
    customerId: null,
    lat: null,
    lng: null,
    createdAt: new Date().toISOString(),
    demo: true,
  });
  ds.activities = ds.activities.slice(0, 400);
};

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { session } = auth;
  const state = accessState();
  const self = effectiveLevels(session.role, session.userId, state);

  if (!isManager(session.role)) {
    // Everyone else only learns their own capability map (never other users' overrides).
    return ok({ scope: "self", self, canManage: false });
  }

  const ds = demoStore.data;
  const people = ds.users
    .filter(u => u.role === "sales_supervisor" || u.role === "visitor")
    .map(u => ({
      id: u.id, name: u.name, role: u.role, title: u.title, phone: u.phone,
      initials: u.initials, avatarColor: u.avatarColor,
      supervisorId: u.supervisorId,
      supervisorName: u.supervisorId ? ds.users.find(s => s.id === u.supervisorId)?.name ?? null : null,
      overrideCount: overrideCount(u.role as AccessSubjectRole, u.id, state),
      status: u.status,
    }))
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name, "fa"));

  return ok({
    scope: "full",
    canManage: true,
    modules: ACCESS_MODULES,
    featureKeys: ACCESS_FEATURE_KEYS,
    roles: ACCESS_SUBJECT_ROLES,
    state,
    people,
    self,
    actor: { id: session.userId, name: session.name },
  });
});

const patchSchema = z.object({
  scope: z.literal("role"),
  role: z.enum(["sales_supervisor", "visitor"]),
  levels: z.record(z.string(), z.enum(["none", "view", "edit"])),
  /** fingerprint of the state the client edited — prevents blind overwrite */
  version: z.string().max(80).nullable().optional(),
});

const versionOf = (updatedAt: string | null) => updatedAt ?? "seed";

export const PATCH = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { session } = auth;
  if (!isManager(session.role)) return fail(403, "FORBIDDEN", "تنها مدیر عامل می‌تواند سطح دسترسی نقش‌ها را تغییر دهد");
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const { role, levels, version } = parsed.data;

  const current = accessState();
  if (version && version !== versionOf(current.updatedAt)) {
    return fail(409, "STALE_ACCESS_STATE", "تنظیمات دسترسی توسط کاربر دیگری تغییر کرده است؛ صفحه را تازه‌سازی کنید");
  }
  const baseline = roleBaseline(role, current);
  const next = sanitize(levels, baseline);
  const now = new Date().toISOString();

  demoStore.mutate(ds => {
    if (!ds.accessControl) ds.accessControl = defaultAccessControlState();
    ds.accessControl.defaults[role] = next;
    ds.accessControl.updatedAt = now;
    ds.accessControl.updatedBy = session.name;
    const changed = ACCESS_FEATURE_KEYS.filter(k => baseline[k] !== next[k]).length;
    if (changed) audit(ds, `سطح دسترسی پیش‌فرض نقش «${role === "visitor" ? "ویزیتور" : "سرپرست فروش"}» به‌روزرسانی شد (${changed} مورد تغییر)`, session.userId);
  });

  const state = accessState();
  return ok({ scope: "role", role, levels: roleBaseline(role, state), state, savedAt: now });
});

const userSchema = z.object({
  scope: z.literal("user"),
  userId: z.string().min(1),
  action: z.enum(["set", "reset", "role"]),
  levels: z.record(z.string(), z.enum(["none", "view", "edit"])).optional(),
  role: z.enum(["sales_supervisor", "visitor"]).optional(),
});

export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { session } = auth;
  if (!isManager(session.role)) return fail(403, "FORBIDDEN", "تنها مدیر عامل می‌تواند دسترسی کاربران را تغییر دهد");
  const parsed = await parseBody(req, userSchema);
  if ("response" in parsed) return parsed.response;
  const { userId, action, levels, role } = parsed.data;
  const target = demoStore.data.users.find(u => u.id === userId);
  if (!target || (target.role !== "sales_supervisor" && target.role !== "visitor")) return notFound("کاربر");

  const state = accessState();
  const roleForUser = (role ?? target.role) as AccessSubjectRole;
  const now = new Date().toISOString();
  let message = "";

  const updated = demoStore.mutate(ds => {
    if (!ds.accessControl) ds.accessControl = defaultAccessControlState();
    if (action === "role" && role) {
      const row = ds.users.find(u => u.id === userId)!;
      row.role = role;
      if (role === "visitor" && !row.title.includes("ویزیتور")) row.title = "ویزیتور فروش";
      if (role === "sales_supervisor") row.title = "سرپرست فروش";
      // Role switch invalidates user-specific overrides — the new role baseline applies.
      delete ds.accessControl.overrides[userId];
      message = `نقش «${row.name}» به ${role === "visitor" ? "ویزیتور" : "سرپرست فروش"} تغییر کرد و بازنویسی‌های اختصاصی پاک شد`;
    } else if (action === "reset") {
      delete ds.accessControl.overrides[userId];
      message = `سطح دسترسی «${target.name}» به پیش‌فرض نقش بازگشت`;
    } else {
      const baseline = roleBaseline(roleForUser, state);
      ds.accessControl.overrides[userId] = sanitize(levels ?? {}, baseline);
      message = `سطح دسترسی اختصاصی «${target.name}» ذخیره شد`;
    }
    ds.accessControl.updatedAt = now;
    ds.accessControl.updatedBy = session.name;
    audit(ds, message, session.userId);
    return ds.users.find(u => u.id === userId)!;
  });

  const nextState = accessState();
  return ok({
    scope: "user",
    user: { id: updated.id, name: updated.name, role: updated.role },
    levels: effectiveLevels(updated.role, updated.id, nextState),
    overrides: nextState.overrides[updated.id] ?? {},
    state: nextState,
    savedAt: now,
  });
});

/** Convenience for tests/UI: effective levels of an arbitrary member (GM only). */
export const PUT = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!isManager(auth.session.role)) return fail(403, "FORBIDDEN", "دسترسی به سطح دسترسی سایر کاربران مجاز نیست");
  const body = await req.json().catch(() => ({})) as { userId?: string };
  const target = demoStore.data.users.find(u => u.id === body.userId);
  if (!target) return notFound("کاربر");
  const state = accessState();
  return ok({ userId: target.id, role: target.role, levels: effectiveLevels(target.role, target.id, state), canEditSettings: sessionCanEdit(auth.session, "settings_access") });
});
