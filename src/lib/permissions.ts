// Centralized permission matrix — ready for future Laravel server-side authorization.
import type { Role } from "./types";

export type Permission =
  | "dashboard.view" | "map.view" | "visitors.view" | "visitors.manage"
  | "customers.view" | "customers.manage" | "visits.view" | "visits.manage"
  | "orders.view" | "orders.create" | "orders.approve" | "orders.fulfill"
  | "products.manage" | "routes.view" | "routes.manage" | "territories.view" | "territories.manage"
  | "attendance.view" | "attendance.manage" | "tasks.view" | "tasks.manage"
  | "reports.view" | "notifications.view" | "settings.view" | "settings.manage" | "demo.reset";

const ALL: Permission[] = [
  "dashboard.view","map.view","visitors.view","visitors.manage","customers.view","customers.manage",
  "visits.view","visits.manage","orders.view","orders.create","orders.approve","orders.fulfill","products.manage","routes.view","routes.manage",
  "territories.view","territories.manage","attendance.view","attendance.manage","tasks.view","tasks.manage",
  "reports.view","notifications.view","settings.view","settings.manage","demo.reset",
];

export const PERMISSION_MATRIX: Record<Role, Permission[]> = {
  general_manager: ALL,
  sales_supervisor: [
    "dashboard.view","map.view","visitors.view","customers.view","customers.manage",
    "visits.view","visits.manage","orders.view","orders.create","orders.approve","orders.fulfill",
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

// Demo accounts — NOT production security. Replace with Laravel Sanctum/Passport in production.
export const DEMO_ACCOUNTS = [
  { username: "gm@cheraghestan.ir", password: "demo1234", userId: "user-gm-01", label: "مدیر عامل (دسترسی کامل)" },
  { username: "supervisor@cheraghestan.ir", password: "demo1234", userId: "user-sup-01", label: "سرپرست فروش (تیم تحت پوشش)" },
  { username: "ops@cheraghestan.ir", password: "demo1234", userId: "user-ops-01", label: "مدیر عملیات (نقشه، مسیرها، حضور و غیاب)" },
  { username: "visitor@cheraghestan.ir", password: "demo1234", userId: "user-vis-01", label: "ویزیتور نمونه (ثبت حضور در مسیر)" },
] as const;
