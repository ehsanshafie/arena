// ─── سطوح دسترسی (Access Levels) ───────────────────────────────────────────
// A single, exhaustive catalog of every configurable area of the product with a
// three-step restriction level (بدون دسترسی / نمایش / ویرایش).
//
// Design:
//  • Every screen, action and settings panel is a *feature* inside a *module*.
//  • Level is resolved as: per-user override → role baseline (سرپرست/ویزیتور) → built-in default.
//  • «ویرایش» implies «نمایش»; comparisons always use levelRank().
//  • This module is isomorphic (no server imports) so the UI can render the same
//    catalog it is enforced by on the API (see lib/server-auth.ts).
import type { Role } from "./types";
import type { Permission } from "./permissions";

export type AccessLevel = "none" | "view" | "edit";
export const ACCESS_LEVELS: readonly AccessLevel[] = ["none", "view", "edit"] as const;

export const ACCESS_LEVEL_META: Record<AccessLevel, { label: string; short: string; hint: string; rank: number }> = {
  none: { label: "بدون دسترسی", short: "بدون", hint: "بخش در منو و صفحات پنهان می‌شود و درخواست‌های API رد می‌شوند", rank: 0 },
  view: { label: "فقط نمایش", short: "نمایش", hint: "مشاهده و جست‌وجو مجاز است؛ هیچ تغییری ذخیره نمی‌شود", rank: 1 },
  edit: { label: "نمایش و ویرایش", short: "ویرایش", hint: "مشاهده به‌همراه ثبت، ویرایش و حذف (کامل)", rank: 2 },
};

export const levelRank = (level: AccessLevel | undefined): number => ACCESS_LEVEL_META[level ?? "none"].rank;
export const allows = (level: AccessLevel | undefined, min: AccessLevel): boolean => levelRank(level) >= levelRank(min);

/** Smallest of two levels — used when an action must satisfy several features at once. */
export const minLevel = (a: AccessLevel, b: AccessLevel): AccessLevel => (levelRank(a) <= levelRank(b) ? a : b);

/** Roles whose access is configurable from Settings → Access Levels. */
export type AccessSubjectRole = "sales_supervisor" | "visitor";
export const ACCESS_SUBJECT_ROLES: readonly AccessSubjectRole[] = ["sales_supervisor", "visitor"] as const;
export const isAccessSubject = (role: Role | null | undefined): role is AccessSubjectRole =>
  role === "sales_supervisor" || role === "visitor";

export interface AccessFeature {
  key: string;
  label: string;
  description: string;
  /** true when the feature is an action/layer rather than a standalone screen */
  action?: boolean;
  /** sensitive areas get a visual warning in the editor */
  sensitive?: boolean;
  /** route prefix this feature covers — used for page-level guards */
  routes?: string[];
}
export interface AccessModule {
  key: string;
  label: string;
  description: string;
  icon: string;
  features: AccessFeature[];
}

export const ACCESS_MODULES: AccessModule[] = [
  {
    key: "overview", label: "نمای کلی و داشبورد", icon: "layout", description: "داشبوردها، نمای روز ویزیتور و نقشهٔ زنده",
    features: [
      { key: "operations_dashboard", label: "داشبورد مدیریتی", description: "شاخص‌های فروش، صف تأیید و هشدارهای عملیاتی", routes: ["/dashboard"] },
      { key: "my_day", label: "نمای «امروز من»", description: "برنامه، تارگت و مسیر روزِ ویزیتور", routes: ["/my-route"] },
      { key: "live_map", label: "نقشهٔ ۳۶۰ درجه", description: "موقعیت زندهٔ ویزیتورها، لایه‌های مشتری و قلمرو", routes: ["/map"] },
    ],
  },
  {
    key: "crm", label: "مشتریان (CRM)", icon: "customers", description: "پروندهٔ مشتری، اطلاعات تماس و مانده‌حساب",
    features: [
      { key: "customers_list", label: "فهرست مشتریان", description: "جست‌وجو و مشاهدهٔ فهرست مشتریان مجاز", routes: ["/customers"] },
      { key: "customer_profile", label: "پروندهٔ کامل مشتری", description: "اطلاعات پایه، دسته‌بندی و فیلدهای سفارشی", routes: ["/customers"] },
      { key: "customer_contacts", label: "اطلاعات تماس و آدرس", description: "شماره تماس، آدرس و موقعیت مکانی مشتری", action: true },
      { key: "customer_ledger", label: "مانده‌حساب و سقف اعتبار", description: "اطلاعات مالی مشتری — پیش‌فرض ویزیتور: بدون دسترسی", action: true, sensitive: true },
      { key: "customer_create", label: "ثبت مشتری جدید", description: "افزودن مشتری به قلمرو", action: true },
      { key: "customer_edit", label: "ویرایش و غیرفعال‌سازی مشتری", description: "تغییر پرونده، واگذاری ویزیتور و آرشیو", action: true },
      { key: "customer_market", label: "سبد برند و کالای فروشگاه", description: "ثبت برندها و کالاهایی که فروشگاه می‌فروشد (پایهٔ گزارش بازار)", action: true },
    ],
  },
  {
    key: "sales", label: "فروش و برنامه‌ریزی ویزیت", icon: "sales", description: "ویزیت‌ها، تقویم، سفارش‌ها و چرخهٔ تأیید",
    features: [
      { key: "visits", label: "ویزیت‌ها و فعالیت‌ها", description: "ثبت، تکمیل و پیگیری ویزیت‌ها", routes: ["/visits"] },
      { key: "visit_planner", label: "تقویم جامع و برنامه‌ریزی", description: "برنامه‌ریزی ویزیت روی تقویم", routes: ["/visit-planner"] },
      { key: "visit_reports", label: "گزارش فرم ویزیت", description: "تکمیل و ارسال فرم گزارش میدانی", routes: ["/form-responses", "/forms"], action: true },
      { key: "orders", label: "سفارشات", description: "مشاهدهٔ سفارش، اقلام و تاریخچهٔ وضعیت", routes: ["/orders"] },
      { key: "order_create", label: "ثبت سفارش", description: "ایجاد سفارش جدید برای مشتری مجاز", action: true },
      { key: "order_approve", label: "تأیید / رد سفارش", description: "تصمیم مدیریتی روی سفارش‌های در انتظار", action: true, sensitive: true },
      { key: "order_accounting", label: "حسابداری سفارش و اسناد دریافت", description: "تأیید مالی، ثبت چک/واریز/تسویه و بررسی اسناد", action: true, sensitive: true },
      { key: "order_fulfill", label: "انبار، ارسال و تحویل", description: "صدور از انبار، آماده‌سازی، ارسال با ماشین/پیک/باربری و ثبت تحویل", action: true },
    ],
  },
  {
    key: "logistics", label: "مسیر، قلمرو و کالا", icon: "logistics", description: "برنامه‌ریزی مسیر، مرز قلمروها و کاتالوگ کالا",
    features: [
      { key: "routes", label: "برنامه‌ریزی مسیر", description: "مسیرهای روزانه، ترتیب مقصد و بهینه‌سازی", routes: ["/routes"] },
      { key: "territories", label: "قلمروهای فروش", description: "مرز قلمرو، اولویت و تخصیص سرپرست", routes: ["/territories"] },
      { key: "products", label: "کالاها و موجودی", description: "کاتالوگ، قیمت‌ها و موجودی انبار", routes: ["/products"] },
    ],
  },
  {
    key: "people", label: "تیم، حضور و وظایف", icon: "people", description: "ویزیتورها، حضور و غیاب و پیگیری وظایف",
    features: [
      { key: "visitors", label: "مدیریت ویزیتورها", description: "پرونده، تارگت و تخصیص قلمروی ویزیتور", routes: ["/visitors"] },
      { key: "attendance", label: "حضور و غیاب", description: "شیفت، تأخیر و گزارش حضور تیم", routes: ["/attendance"] },
      { key: "tasks", label: "وظایف و پیگیری‌ها", description: "ایجاد، تخصیص و بستن وظایف", routes: ["/tasks"] },
    ],
  },
  {
    key: "insight", label: "تحلیل و ارتباطات", icon: "insight", description: "گزارش‌ها، پروموشن‌ها و اعلان‌ها",
    features: [
      { key: "reports", label: "گزارش‌ها و تحلیل", description: "گزارش فروش، ویزیتور و قلمرو", routes: ["/reports"] },
      { key: "promotions", label: "هدایا و پروموشن‌ها", description: "قواعد هدیه و کمپین‌های فروش", routes: ["/promotions"] },
      { key: "commissions", label: "پورسانت، تارگت و طرح فروش", description: "گریدهای پورسانت، تارگت ویزیتور و فروشگاه، اجرت و پاداش", routes: ["/commissions"], action: true, sensitive: true },
      { key: "notifications", label: "مرکز اعلان‌ها", description: "اعلان‌های عملیاتی و هشدارها", routes: ["/notifications"] },
    ],
  },
  {
    key: "admin", label: "تنظیمات و پیکربندی سامانه", icon: "admin", description: "پیکربندی سامانه، سطح دسترسی و داده‌ها",
    features: [
      { key: "settings", label: "صفحهٔ تنظیمات", description: "دسترسی به تنظیمات سامانه (اطلاعات شرکت، نقشه، اعلان)", routes: ["/settings"] },
      { key: "settings_access", label: "سطح دسترسی‌ها", description: "تعیین نمایش/ویرایش برای نقش‌ها و کاربران", action: true, sensitive: true },
      { key: "settings_rules", label: "قواعد و هشدارها", description: "قانون‌گذاری خودکار روی رویدادهای میدانی", action: true },
      { key: "settings_forms", label: "فرم گزارش ویزیت", description: "ساخت و نسخه‌بندی فرم میدانی", action: true },
      { key: "settings_fields", label: "فیلدهای سفارشی مشتری", description: "تعریف فیلد بدون تغییر کد", action: true },
      { key: "settings_sync", label: "مرکز همگام‌سازی", description: "وضعیت همگام‌سازی آفلاین و صف ارسال", action: true },
      { key: "data_reset", label: "بازنشانی دادهٔ نمایشی", description: "پاک‌کردن کامل داده‌های دمو — عملیات پرخطر", action: true, sensitive: true },
    ],
  },
];

export const ACCESS_FEATURES: AccessFeature[] = ACCESS_MODULES.flatMap(module => module.features);
export const ACCESS_FEATURE_KEYS: string[] = ACCESS_FEATURES.map(feature => feature.key);
export const ACCESS_FEATURE_MAP: Record<string, AccessFeature> = Object.fromEntries(ACCESS_FEATURES.map(f => [f.key, f]));

export type AccessLevels = Record<string, AccessLevel>;
type RoleAccessLevels = Record<Role, AccessLevels>;

/** Built-in baselines. Supervisor/Visitor baselines are editable; the other two are fixed. */
export const ROLE_DEFAULT_LEVELS: RoleAccessLevels = {
  general_manager: Object.fromEntries(ACCESS_FEATURE_KEYS.map(key => [key, key === "my_day" ? "none" : "edit"])),
  operations_manager: {
    operations_dashboard: "edit", my_day: "none", live_map: "edit",
    customers_list: "view", customer_profile: "view", customer_contacts: "view", customer_ledger: "none",
    customer_create: "none", customer_edit: "none", customer_market: "view",
    visits: "view", visit_planner: "view", visit_reports: "view",
    orders: "view", order_create: "none", order_approve: "none",
    order_accounting: "none", order_fulfill: "edit",
    routes: "edit", territories: "edit", products: "edit",
    visitors: "edit", attendance: "edit", tasks: "edit",
    reports: "view", promotions: "none", notifications: "view", commissions: "view",
    settings: "view", settings_access: "none", settings_rules: "none", settings_forms: "none",
    settings_fields: "none", settings_sync: "none", data_reset: "none",
  },
  sales_supervisor: {
    operations_dashboard: "view", my_day: "none", live_map: "view",
    customers_list: "view", customer_profile: "view", customer_contacts: "view", customer_ledger: "view",
    customer_create: "edit", customer_edit: "edit", customer_market: "edit",
    visits: "edit", visit_planner: "edit", visit_reports: "edit",
    orders: "view", order_create: "edit", order_approve: "edit",
    order_accounting: "edit", order_fulfill: "edit",
    routes: "view", territories: "none", products: "view",
    visitors: "view", attendance: "view", tasks: "edit",
    reports: "view", promotions: "none", notifications: "view", commissions: "view",
    settings: "view", settings_access: "none", settings_rules: "none", settings_forms: "none",
    settings_fields: "none", settings_sync: "none", data_reset: "none",
  },
  visitor: {
    operations_dashboard: "none", my_day: "view", live_map: "view",
    customers_list: "view", customer_profile: "view", customer_contacts: "view", customer_ledger: "none",
    customer_create: "none", customer_edit: "none", customer_market: "edit",
    visits: "edit", visit_planner: "view", visit_reports: "edit",
    orders: "view", order_create: "edit", order_approve: "none",
    order_accounting: "none", order_fulfill: "none",
    routes: "view", territories: "none", products: "view",
    visitors: "none", attendance: "view", tasks: "edit",
    reports: "none", promotions: "none", notifications: "view", commissions: "view",
    settings: "none", settings_access: "none", settings_rules: "none", settings_forms: "none",
    settings_fields: "none", settings_sync: "none", data_reset: "none",
  },
};

export interface AccessControlState {
  /** role baselines for configurable roles */
  defaults: Record<AccessSubjectRole, AccessLevels>;
  /** sparse per-user overrides; absent key inherits the role baseline */
  overrides: Record<string, Partial<AccessLevels>>;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Deterministic factory — also used by the demo seed. */
export function defaultAccessControlState(): AccessControlState {
  return {
    defaults: {
      sales_supervisor: { ...ROLE_DEFAULT_LEVELS.sales_supervisor },
      visitor: { ...ROLE_DEFAULT_LEVELS.visitor },
    },
    overrides: {},
    updatedAt: null,
    updatedBy: null,
  };
}

const isLevel = (v: unknown): v is AccessLevel => v === "none" || v === "view" || v === "edit";

/** Keep only known features, drop invalid values — the API trusts nothing from the client. */
export function sanitizeLevels(input: unknown, base: AccessLevels = {}): AccessLevels {
  const source = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const result: AccessLevels = { ...base };
  for (const key of ACCESS_FEATURE_KEYS) {
    const value = source[key];
    if (isLevel(value)) result[key] = value;
  }
  return result;
}

/** Fills every catalog key so a stored baseline is always complete. */
export function normalizeLevels(levels: Partial<AccessLevels> | undefined, fallback: AccessLevels): AccessLevels {
  const result: AccessLevels = { ...fallback };
  if (!levels) return result;
  for (const key of ACCESS_FEATURE_KEYS) if (isLevel(levels[key])) result[key] = levels[key] as AccessLevel;
  return result;
}

const emptyState = defaultAccessControlState();

/** Baseline for a role — falls back to built-ins when state is missing (old snapshots, tests). */
export function roleBaseline(role: Role, state?: AccessControlState | null): AccessLevels {
  const builtin = ROLE_DEFAULT_LEVELS[role] ?? {};
  if (!isAccessSubject(role)) return { ...builtin };
  return normalizeLevels(state?.defaults?.[role], builtin);
}

/** Level for one feature considering role baseline + per-user override. */
export function resolveLevel(
  role: Role | null | undefined,
  userId: string | null | undefined,
  feature: string,
  state?: AccessControlState | null,
): AccessLevel {
  if (!role) return "none";
  const baseline = roleBaseline(role, state)[feature] ?? "none";
  if (!isAccessSubject(role) || !userId) return baseline;
  const override = state?.overrides?.[userId]?.[feature];
  return isLevel(override) ? override : baseline;
}

/** Complete effective level map for a user (what the UI and API agree on). */
export function effectiveLevels(
  role: Role | null | undefined,
  userId: string | null | undefined,
  state?: AccessControlState | null,
): AccessLevels {
  const base = role ? roleBaseline(role, state) : {};
  if (!role || !isAccessSubject(role) || !userId) return base;
  const own = state?.overrides?.[userId];
  if (!own) return base;
  const result = { ...base };
  for (const key of ACCESS_FEATURE_KEYS) if (isLevel(own[key])) result[key] = own[key] as AccessLevel;
  return result;
}

/** Number of catalog features whose effective level differs from the role baseline. */
export function overrideCount(role: AccessSubjectRole, userId: string, state?: AccessControlState | null): number {
  const baseline = roleBaseline(role, state);
  const own = state?.overrides?.[userId];
  if (!own) return 0;
  return ACCESS_FEATURE_KEYS.filter(key => isLevel(own[key]) && own[key] !== baseline[key]).length;
}

export const hasOverrides = (userId: string, state?: AccessControlState | null): boolean =>
  !!state?.overrides?.[userId] && Object.keys(state.overrides[userId]).length > 0;

// ─── Legacy permission bridge ───────────────────────────────────────────────
// Existing routes are gated with `requirePermission(perm)`; each permission maps to
// one feature + the minimum level it requires, so those gates automatically become
// configurable instead of role-hardcoded.
export interface PermissionAccessRule { feature: string; min: AccessLevel }

export const PERMISSION_ACCESS: Record<Permission, PermissionAccessRule> = {
  "dashboard.view": { feature: "operations_dashboard", min: "view" },
  "map.view": { feature: "live_map", min: "view" },
  "visitors.view": { feature: "visitors", min: "view" },
  "visitors.manage": { feature: "visitors", min: "edit" },
  "customers.view": { feature: "customers_list", min: "view" },
  "customers.manage": { feature: "customer_edit", min: "edit" },
  "visits.view": { feature: "visits", min: "view" },
  "visits.manage": { feature: "visits", min: "edit" },
  "orders.view": { feature: "orders", min: "view" },
  "orders.create": { feature: "order_create", min: "edit" },
  "orders.approve": { feature: "order_approve", min: "edit" },
  "orders.accounting": { feature: "order_accounting", min: "edit" },
  "orders.fulfill": { feature: "order_fulfill", min: "edit" },
  "products.manage": { feature: "products", min: "edit" },
  "routes.view": { feature: "routes", min: "view" },
  "routes.manage": { feature: "routes", min: "edit" },
  "territories.view": { feature: "territories", min: "view" },
  "territories.manage": { feature: "territories", min: "edit" },
  "attendance.view": { feature: "attendance", min: "view" },
  "attendance.manage": { feature: "attendance", min: "edit" },
  "tasks.view": { feature: "tasks", min: "view" },
  "tasks.manage": { feature: "tasks", min: "edit" },
  "reports.view": { feature: "reports", min: "view" },
  "notifications.view": { feature: "notifications", min: "view" },
  "settings.view": { feature: "settings", min: "view" },
  "settings.manage": { feature: "settings", min: "edit" },
  "demo.reset": { feature: "data_reset", min: "edit" },
};

/** Which feature guards a route prefix (longest prefix wins). */
const ROUTE_FEATURES: Array<{ prefix: string; feature: string; visitorFeature?: string }> = [
  { prefix: "/dashboard", feature: "operations_dashboard", visitorFeature: "my_day" },
  { prefix: "/my-route", feature: "my_day" },
  { prefix: "/map", feature: "live_map" },
  { prefix: "/visitors", feature: "visitors" },
  { prefix: "/customers", feature: "customers_list" },
  { prefix: "/visit-planner", feature: "visit_planner" },
  { prefix: "/visits", feature: "visits" },
  { prefix: "/orders", feature: "orders" },
  { prefix: "/products", feature: "products" },
  { prefix: "/routes", feature: "routes" },
  { prefix: "/territories", feature: "territories" },
  { prefix: "/attendance", feature: "attendance" },
  { prefix: "/tasks", feature: "tasks" },
  { prefix: "/reports", feature: "reports" },
  { prefix: "/promotions", feature: "promotions" },
  { prefix: "/commissions", feature: "commissions" },
  { prefix: "/commission-grades", feature: "commissions" },
  { prefix: "/notifications", feature: "notifications" },
  { prefix: "/settings", feature: "settings" },
  { prefix: "/form-responses", feature: "visit_reports" },
  { prefix: "/forms", feature: "visit_reports" },
];

export function featureForPath(pathname: string, role?: Role | null): string | null {
  const path = `/${pathname.split("?")[0].split("#")[0].replace(/^\/+/, "")}`;
  let match: { prefix: string; feature: string; visitorFeature?: string } | null = null;
  for (const entry of ROUTE_FEATURES) {
    if (path === entry.prefix || path.startsWith(`${entry.prefix}/`)) {
      if (!match || entry.prefix.length > match.prefix.length) match = entry;
    }
  }
  if (!match) return null;
  return role === "visitor" && match.visitorFeature ? match.visitorFeature : match.feature;
}

/** Ready-made matrices so an admin can configure a role in one click. */
export type AccessPresetKey = "standard" | "field_only" | "view_only" | "full";
export const ACCESS_PRESETS: Array<{ key: AccessPresetKey; label: string; hint: string; tone: "slate" | "sky" | "green" | "amber" }> = [
  { key: "standard", label: "استاندارد سازمان", hint: "پیش‌فرض پیشنهادی چراغستان برای این نقش", tone: "slate" },
  { key: "field_only", label: "فقط کار میدانی", hint: "ویزیت و سفارش؛ بدون گزارش، تنظیمات و اطلاعات مالی", tone: "sky" },
  { key: "view_only", label: "فقط نمایش همه بخش‌ها", hint: "همه قابلیت‌ها خواندنی، بدون هیچ ثبت یا ویرایش", tone: "amber" },
  { key: "full", label: "دسترسی کامل", hint: "همه قابلیت‌ها با ویرایش (به‌جز بازنشانی داده)", tone: "green" },
];

const FIELD_FEATURES = new Set([
  "my_day", "live_map", "customers_list", "customer_profile", "customer_contacts", "customer_market", "visits",
  "visit_planner", "visit_reports", "orders", "order_create", "routes", "attendance", "tasks", "notifications",
]);

/** Builds a preset matrix; always keeps the destructive demo reset closed. */
export function presetLevels(role: AccessSubjectRole, preset: AccessPresetKey): AccessLevels {
  const standard = roleBaseline(role);
  if (preset === "standard") return { ...standard };
  const levels: AccessLevels = {};
  for (const key of ACCESS_FEATURE_KEYS) {
    if (key === "data_reset") { levels[key] = "none"; continue; }
    if (preset === "view_only") levels[key] = "view";
    else if (preset === "full") levels[key] = "edit";
    else levels[key] = FIELD_FEATURES.has(key) ? (standard[key] === "none" ? "view" : standard[key]) : "none";
  }
  if (preset === "field_only") {
    levels.visits = standard.visits === "edit" ? "edit" : "view";
    levels.order_create = standard.order_create === "edit" ? "edit" : "view";
    levels.tasks = standard.tasks === "edit" ? "edit" : "view";
    levels.visit_reports = standard.visit_reports === "edit" ? "edit" : "view";
  }
  return levels;
}

/** Persian summary used in audit lines and tooltips. */
export function describeLevels(levels: AccessLevels): { total: number; hidden: number; view: number; edit: number } {
  let hidden = 0, view = 0, edit = 0;
  for (const feature of ACCESS_FEATURES) {
    const level = levels[feature.key] ?? "none";
    if (level === "none") hidden += 1;
    else if (level === "view") view += 1;
    else edit += 1;
  }
  return { total: ACCESS_FEATURES.length, hidden, view, edit };
}

/** Diff helper for the confirmation panel. */
export function diffLevels(before: AccessLevels, after: AccessLevels): Array<{ key: string; label: string; from: AccessLevel; to: AccessLevel }> {
  return ACCESS_FEATURES
    .filter(feature => (before[feature.key] ?? "none") !== (after[feature.key] ?? "none"))
    .map(feature => ({ key: feature.key, label: feature.label, from: before[feature.key] ?? "none", to: after[feature.key] ?? "none" }));
}

export { emptyState as EMPTY_ACCESS_STATE };
