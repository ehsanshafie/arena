// Centralized permission matrix — ready for future Laravel server-side authorization.
// Static role baselines only; the *effective* level comes from lib/access-control.ts
// (Settings → سطح دسترسی‌ها can narrow or widen Supervisor/Visitor access at runtime).
import type { Role } from "./types";
import { PERMISSION_ACCESS, allows, resolveLevel, type AccessControlState } from "./access-control";

export type Permission =
  | "dashboard.view" | "map.view" | "visitors.view" | "visitors.manage"
  | "customers.view" | "customers.manage" | "visits.view" | "visits.manage"
  | "orders.view" | "orders.create" | "orders.approve" | "orders.accounting" | "orders.fulfill"
  | "products.manage" | "routes.view" | "routes.manage" | "territories.view" | "territories.manage"
  | "attendance.view" | "attendance.manage" | "tasks.view" | "tasks.manage"
  | "reports.view" | "notifications.view" | "settings.view" | "settings.manage" | "demo.reset";

const ALL: Permission[] = [
  "dashboard.view","map.view","visitors.view","visitors.manage","customers.view","customers.manage",
  "visits.view","visits.manage","orders.view","orders.create","orders.approve","orders.accounting","orders.fulfill","products.manage","routes.view","routes.manage",
  "territories.view","territories.manage","attendance.view","attendance.manage","tasks.view","tasks.manage",
  "reports.view","notifications.view","settings.view","settings.manage","demo.reset",
];

export const PERMISSION_MATRIX: Record<Role, Permission[]> = {
  general_manager: ALL,
  sales_supervisor: [
    "dashboard.view","map.view","visitors.view","customers.view","customers.manage",
    "visits.view","visits.manage","orders.view","orders.create","orders.approve","orders.accounting","orders.fulfill",
    "routes.view","attendance.view","tasks.view","tasks.manage","reports.view","notifications.view","settings.view",
  ],
  operations_manager: [
    "dashboard.view","map.view","visitors.view","visitors.manage","customers.view",
    "visits.view","orders.view","orders.fulfill","products.manage","routes.view","routes.manage","territories.view","territories.manage",
    "attendance.view","attendance.manage","tasks.view","tasks.manage","reports.view","notifications.view","settings.view",
  ],
  visitor: ["dashboard.view","map.view","customers.view","visits.view","orders.view","orders.create","attendance.view","tasks.view","notifications.view"],
};

export const can = (role: Role | null | undefined, perm: Permission): boolean =>
  !!role && PERMISSION_MATRIX[role]?.includes(perm);

/**
 * Effective permission check: the static matrix no longer decides alone — a feature
 * configured as «بدون دسترسی» in Settings denies the permission even if the matrix
 * grants it, and a feature raised to «ویرایش» grants manage-level permissions.
 */
export function hasAccess(
  role: Role | null | undefined,
  perm: Permission,
  userId?: string | null,
  state?: AccessControlState | null,
): boolean {
  if (!role) return false;
  const rule = PERMISSION_ACCESS[perm];
  // demo.reset is a destructive demo concern: only the GM ever sees it, and it can
  // never be widened for Supervisor/Visitor from Settings.
  if (perm === "demo.reset") return role === "general_manager";
  // Without a configuration the static matrix is the only source of truth.
  if (!rule || !state) return can(role, perm);
  return allows(resolveLevel(role, userId, rule.feature, state), rule.min);
}

// Demo accounts — NOT production security. Replace with Laravel Sanctum/Passport in production.
export const DEMO_ACCOUNTS = [
  { username: "gm@cheraghestan.ir", password: "demo1234", userId: "user-gm-01", label: "مدیر عامل (دسترسی کامل)" },
  { username: "supervisor@cheraghestan.ir", password: "demo1234", userId: "user-sup-01", label: "سرپرست فروش (تیم تحت پوشش)" },
  { username: "ops@cheraghestan.ir", password: "demo1234", userId: "user-ops-01", label: "مدیر عملیات (نقشه، مسیرها، حضور و غیاب)" },
  { username: "visitor@cheraghestan.ir", password: "demo1234", userId: "user-vis-01", label: "ویزیتور نمونه (ثبت حضور در مسیر)" },
] as const;
