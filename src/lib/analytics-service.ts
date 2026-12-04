// ─── Analytics service ───────────────────────────────────────────────────────
// Turns a filter object into complete payloads for the Dashboard and Reports pages.
// Both pages share this module, so a filter means exactly the same thing everywhere.
import type { DemoDataset } from "@/lib/types";
import { ORDER_STATUS_LABELS, ORDER_PAYMENT_METHOD_LABELS } from "@/lib/types";
import { ATTENDANCE_TIMEZONE, tehranDateKey } from "@/lib/attendance";
import { isConfirmedSale } from "@/lib/report-scope";
import {
  applyFilters, buildBreakdown, buildCustomerIntel, buildFilterOptions, buildInsights,
  buildMatrix, buildProductIntel, buildRhythm, buildSeries, buildTeamIntel, computeTotals, delta,
  previousWindow, resolveFilters, resolveWindow,
  type AnalyticsFilter, type BreakdownDimension, type BreakdownRow, type MatrixColumnDimension, type SeriesPoint, type Totals,
} from "@/lib/analytics";

const PRICE_TIER_LABELS: Record<string, string> = { retail: "خرده‌فروشی", wholesale: "عمده", key_account: "مشتری کلیدی" };
const CUSTOMER_STATUS_LABELS: Record<string, string> = { active: "فعال", prospect: "بالقوه", inactive: "غیرفعال" };

export const ANALYTICS_TIMEZONE = ATTENDANCE_TIMEZONE;

export function filtersFromParams(sp: URLSearchParams, supervisorId: string | null): AnalyticsFilter {
  const pick = (key: string) => sp.get(key)?.trim() || null;
  return {
    range: (pick("range") as AnalyticsFilter["range"]) ?? "30d",
    from: pick("from"), to: pick("to"),
    granularity: (pick("granularity") as AnalyticsFilter["granularity"]) ?? undefined,
    compare: (pick("compare") as AnalyticsFilter["compare"]) ?? "previous",
    visitorId: pick("visitor_id"), supervisorId: supervisorId ?? pick("supervisor_id"),
    territoryId: pick("territory_id"), customerId: pick("customer_id"),
    customerStatus: pick("customer_status"), priceTier: pick("price_tier"),
    category: pick("category"), brand: pick("brand"), productId: pick("product_id"),
    paymentMethod: pick("payment_method"), orderStatus: pick("order_status"),
    visitPurpose: pick("visit_purpose"), tag: pick("tag"),
  };
}

/** Least-squares daily run-rate projection for the next `days` business days. */
export function forecastSeries(series: SeriesPoint[], horizon = 7) {
  const points = series.filter(p => p.orders > 0 || p.sales > 0);
  if (points.length < 2) return { slope: 0, projected: 0, confidence: 0, direction: "flat" as const, history: series };
  const xs = points.map((_, i) => i);
  const ys = points.map(p => p.sales);
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  const denom = xs.reduce((a, x) => a + (x - meanX) ** 2, 0);
  const slope = denom ? xs.reduce((a, x, i) => a + (x - meanX) * (ys[i] - meanY), 0) / denom : 0;
  const intercept = meanY - slope * meanX;
  const fitted = xs.map(x => intercept + slope * x);
  const ssTot = ys.reduce((a, y) => a + (y - meanY) ** 2, 0);
  const ssRes = ys.reduce((a, y, i) => a + (y - fitted[i]) ** 2, 0);
  const r2 = ssTot === 0 ? 0 : Math.max(0, Math.min(1, 1 - ssRes / ssTot));
  const projected = Math.max(0, Math.round(intercept + slope * (n - 1 + horizon)));
  return { slope: Math.round(slope), projected, confidence: Math.round(r2 * 100), direction: slope > 0 ? "up" as const : slope < 0 ? "down" as const : "flat" as const, history: series };
}

const labelise = (rows: BreakdownRow[], map: Record<string, string> = {}) => rows.map(r => ({ ...r, label: map[r.label] ?? r.label }));

export interface DashboardPayload {
  generatedAt: string;
  timezone: string;
  filters: ReturnType<typeof resolveFilters>;
  windowLabel: string;
  previousLabel: string;
  compareEnabled: boolean;
  options: ReturnType<typeof buildFilterOptions>;
  totals: Totals;
  previous: Totals;
  series: SeriesPoint[];
  forecast: ReturnType<typeof forecastSeries>;
  kpis: Array<{ key: string; label: string; value: number; format: "toman" | "number" | "percent"; previous: number; delta: number | null; inverse?: boolean; hint: string }>;
  territories: BreakdownRow[];
  visitors: BreakdownRow[];
  customers: BreakdownRow[];
  categories: BreakdownRow[];
  brands: BreakdownRow[];
  payments: BreakdownRow[];
  funnel: Array<{ key: string; label: string; value: number; rate: number; tone: string }>;
  team: ReturnType<typeof buildTeamIntel>;
  products: ReturnType<typeof buildProductIntel>;
  rhythm: ReturnType<typeof buildRhythm>;
  insights: ReturnType<typeof buildInsights>;
  alerts: Array<{ id: string; tone: "critical" | "warning" | "info"; title: string; detail: string; href: string }>;
  recentOrders: Array<{ id: string; code: string; total: number; status: string; customerName: string; visitorName: string; createdAt: string }>;
  activities: Array<{ id: string; message: string; createdAt: string; visitorName: string | null }>;
}

export function buildDashboard(ds: DemoDataset, filter: AnalyticsFilter, now: Date = new Date()): DashboardPayload {
  const f = resolveFilters(filter);
  const scoped = applyFilters(ds, f);
  const totals = computeTotals(ds, f, { fromKey: f.fromKey, toKey: f.toKey }, scoped);
  const prevWin = previousWindow(f.fromKey, f.days);
  const previous = computeTotals(ds, f, prevWin, scoped);
  const series = buildSeries(ds, f, scoped);
  const forecast = forecastSeries(series, 7);
  const territories = buildBreakdown(ds, f, "territory", scoped);
  const visitors = buildBreakdown(ds, f, "visitor", scoped);
  const customers = buildBreakdown(ds, f, "customer", scoped).slice(0, 12);
  const categories = buildBreakdown(ds, f, "productCategory", scoped).slice(0, 10);
  const brands = buildBreakdown(ds, f, "brand", scoped).slice(0, 10);
  const payments = labelise(buildBreakdown(ds, f, "paymentMethod", scoped), ORDER_PAYMENT_METHOD_LABELS as Record<string, string>);
  const team = buildTeamIntel(ds, f, scoped);
  const products = buildProductIntel(ds, f, scoped);
  const rhythm = buildRhythm(ds, f, scoped);
  const insights = buildInsights(ds, f, totals, previous, series, territories, visitors);

  const kpi = (key: string, label: string, value: number, prev: number, format: "toman" | "number" | "percent", hint: string, inverse = false) => {
    const d = delta(value, prev);
    return { key, label, value, format, previous: prev, delta: d.pct, inverse, hint };
  };
  const kpis = [
    kpi("sales", "فروش تأییدشده", totals.sales, previous.sales, "toman", "سفارش‌های تأییدشده، در آماده‌سازی و تحویل‌شده (به‌تاریخ ثبت)"),
    kpi("orders", "سفارش تأییدشده", totals.orders, previous.orders, "number", "تعداد سفارش در همین دسته‌های وضعیت"),
    kpi("aov", "میانگین ارزش سفارش", totals.aov, previous.aov, "toman", "فروش تقسیم بر تعداد سفارش تأییدشده"),
    kpi("visits", "ویزیت انجام‌شده", totals.completedVisits, previous.completedVisits, "number", "ویزیت با وضعیت تکمیل‌شده در بازه"),
    kpi("conversion", "نرخ تبدیل ویزیت", totals.conversionRate, previous.conversionRate, "percent", "ویزیت‌های منجر به سفارش تأییدشده"),
    kpi("discount", "تخفیف اعطاشده", totals.discount, previous.discount, "toman", "اختلاف فروش ناخالص و خالص اقلام", true),
  ];

  // Funnel: planned → completed → ordered → confirmed
  const funnelBase = Math.max(1, totals.visits);
  const ordered = scoped.visits.filter(v => v.status === "completed" && v.orderId && inWin(ds, v.orderId, f.fromKey, f.toKey)).length;
  const funnel = [
    { key: "planned", label: "ویزیت برنامه‌ریزی‌شده", value: totals.visits, rate: 100, tone: "#94a3b8" },
    { key: "completed", label: "ویزیت تکمیل‌شده", value: totals.completedVisits, rate: Math.round((totals.completedVisits / funnelBase) * 100), tone: "#1d6fb8" },
    { key: "ordered", label: "ویزیت منجر به سفارش", value: ordered, rate: Math.round((ordered / funnelBase) * 100), tone: "#c97f10" },
    { key: "confirmed", label: "سفارش تأییدشده", value: totals.orders, rate: Math.round((totals.orders / funnelBase) * 100), tone: "#276e54" },
  ];

  const alerts: DashboardPayload["alerts"] = [];
  const lowStock = products.filter(p => p.lowStock).slice(0, 3);
  if (lowStock.length) alerts.push({ id: "stock", tone: "critical", title: `${lowStock.length} کالا با موجودی کمتر از یک ماه فروش`, detail: lowStock.map(p => p.name).join("، "), href: "/products" });
  const creditRisk = scoped.customers.filter(c => c.creditLimit > 0 && c.outstandingBalance / c.creditLimit > 0.8).length;
  if (creditRisk) alerts.push({ id: "credit", tone: "warning", title: `${creditRisk} مشتری نزدیک سقف اعتبار`, detail: "بیش از ۸۰٪ سقف اعتبار مصرف شده است", href: "/customers" });
  const dormant = buildCustomerIntel(ds, f, scoped).filter(c => c.health === "dormant").length;
  if (dormant) alerts.push({ id: "dormant", tone: "warning", title: `${dormant} مشتری راکد`, detail: "بیش از ۴۵ روز بدون سفارش تأییدشده", href: "/customers" });
  const pendingApproval = scoped.orders.filter(o => o.status === "pending_approval").length;
  if (pendingApproval) alerts.push({ id: "approval", tone: "critical", title: `${pendingApproval} سفارش در انتظار تأیید`, detail: "تأیید نشده‌ها چرخهٔ تحویل را متوقف می‌کنند", href: "/orders?status=pending_approval" });
  const missed = totals.missedVisits;
  if (missed) alerts.push({ id: "missed", tone: "warning", title: `${missed} ویزیت انجام‌نشده در بازه`, detail: "ویزیت لغوشده یا ازدست‌رفته", href: "/visits?status=missed" });

  const recentOrders = scoped.orders
    .filter(o => inKeys(o.createdAt, f.fromKey, f.toKey))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)
    .map(o => ({
      id: o.id, code: o.code, total: o.total, status: ORDER_STATUS_LABELS[o.status],
      customerName: ds.customers.find(c => c.id === o.customerId)?.name ?? "—",
      visitorName: ds.users.find(u => u.id === o.visitorId)?.name ?? "—",
      createdAt: o.createdAt,
    }));
  const visitorIds = scoped.visitorIds;
  const activities = ds.activities
    .filter(a => !a.visitorId || visitorIds.has(a.visitorId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 7)
    .map(a => ({ id: a.id, message: a.message, createdAt: a.createdAt, visitorName: a.visitorId ? ds.users.find(u => u.id === a.visitorId)?.name ?? null : null }));

  const faRange = new Intl.DateTimeFormat("fa-IR", { timeZone: "UTC", day: "numeric", month: "long" });
  const windowLabel = f.fromKey === f.toKey
    ? faRange.format(new Date(`${f.fromKey}T12:00:00Z`))
    : `${faRange.format(new Date(`${f.fromKey}T12:00:00Z`))} تا ${faRange.format(new Date(`${f.toKey}T12:00:00Z`))}`;
  const prev = previousWindow(f.fromKey, f.days);
  const previousLabel = `${faRange.format(new Date(`${prev.fromKey}T12:00:00Z`))} تا ${faRange.format(new Date(`${prev.toKey}T12:00:00Z`))}`;

  return {
    generatedAt: now.toISOString(), timezone: ATTENDANCE_TIMEZONE,
    filters: f, windowLabel, previousLabel, compareEnabled: f.compare !== "none",
    options: buildFilterOptions(ds, f.supervisorId), totals, previous, series, forecast,
    kpis, territories, visitors, customers, categories, brands, payments, funnel,
    team, products, rhythm, insights, alerts, recentOrders, activities,
  };
}

const inKeys = (iso: string, fromKey: string, toKey: string) => {
  const key = tehranDateKey(new Date(iso));
  return key >= fromKey && key <= toKey;
};
const inWin = (ds: DemoDataset, orderId: string, fromKey: string, toKey: string) => {
  const order = ds.orders.find(o => o.id === orderId);
  return !!order && inKeys(order.createdAt, fromKey, toKey);
};

// ── Reports payload ──
export interface ReportsPayload {
  generatedAt: string; timezone: string;
  filters: ReturnType<typeof resolveFilters>;
  windowLabel: string; previousLabel: string;
  options: ReturnType<typeof buildFilterOptions>;
  totals: Totals; previous: Totals; series: SeriesPoint[]; forecast: ReturnType<typeof forecastSeries>;
  breakdown: BreakdownRow[];
  matrix: ReturnType<typeof buildMatrix>;
  team: ReturnType<typeof buildTeamIntel>;
  customers: ReturnType<typeof buildCustomerIntel>;
  products: ReturnType<typeof buildProductIntel>;
  territories: BreakdownRow[];
  categories: BreakdownRow[];
  brands: BreakdownRow[];
  purposes: BreakdownRow[];
  payments: BreakdownRow[];
  rhythm: ReturnType<typeof buildRhythm>;
  insights: ReturnType<typeof buildInsights>;
  retention: { newCustomers: number; returningCustomers: number; newSales: number; returningSales: number; repeatRate: number };
  pareto: { products: number; revenueShare: number };
  weekdayBest: { label: string; sales: number } | null;
  hourBest: { label: string; orders: number } | null;
}

export const REPORT_DIMENSIONS: Array<{ key: BreakdownDimension; label: string }> = [
  { key: "visitor", label: "ویزیتور" },
  { key: "supervisor", label: "سرپرست" },
  { key: "territory", label: "قلمرو" },
  { key: "customer", label: "مشتری" },
  { key: "customerCategory", label: "دستهٔ مشتری" },
  { key: "priceTier", label: "لیست قیمت" },
  { key: "customerTag", label: "برچسب مشتری" },
  { key: "product", label: "کالا" },
  { key: "productCategory", label: "ردهٔ کالا" },
  { key: "brand", label: "برند" },
  { key: "orderStatus", label: "وضعیت سفارش" },
  { key: "paymentMethod", label: "روش پرداخت" },
  { key: "visitPurpose", label: "هدف ویزیت" },
  { key: "visitResult", label: "نتیجهٔ ویزیت" },
  { key: "weekday", label: "روز هفته" },
  { key: "hour", label: "ساعت" },
];

export function buildReports(ds: DemoDataset, filter: AnalyticsFilter, dimension: BreakdownDimension, columnDimension: MatrixColumnDimension, now: Date = new Date()): ReportsPayload {
  const f = resolveFilters(filter);
  const scoped = applyFilters(ds, f);
  const totals = computeTotals(ds, f, { fromKey: f.fromKey, toKey: f.toKey }, scoped);
  const prevWin = previousWindow(f.fromKey, f.days);
  const previous = computeTotals(ds, f, prevWin, scoped);
  const series = buildSeries(ds, f, scoped);
  const breakdown = labelise(buildBreakdown(ds, f, dimension, scoped), { ...ORDER_PAYMENT_METHOD_LABELS, ...PRICE_TIER_LABELS, ...CUSTOMER_STATUS_LABELS } as Record<string, string>);
  const matrix = buildMatrix(ds, f, dimension, columnDimension, scoped);
  const team = buildTeamIntel(ds, f, scoped);
  const customers = buildCustomerIntel(ds, f, scoped);
  const products = buildProductIntel(ds, f, scoped);
  const territories = buildBreakdown(ds, f, "territory", scoped);
  const categories = buildBreakdown(ds, f, "productCategory", scoped);
  const brands = buildBreakdown(ds, f, "brand", scoped);
  const purposes = buildBreakdown(ds, f, "visitPurpose", scoped);
  const payments = labelise(buildBreakdown(ds, f, "paymentMethod", scoped), ORDER_PAYMENT_METHOD_LABELS as Record<string, string>);
  const rhythm = buildRhythm(ds, f, scoped);
  const insights = buildInsights(ds, f, totals, previous, series, territories, team.map(t => ({ ...t, label: t.name, share: 0 } as unknown as BreakdownRow)));

  const firstOrder = new Map<string, string>();
  for (const o of scoped.orders.filter(isConfirmedSale).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (!firstOrder.has(o.customerId)) firstOrder.set(o.customerId, o.createdAt);
  }
  const confirmedInWindow = scoped.orders.filter(o => isConfirmedSale(o) && inKeys(o.createdAt, f.fromKey, f.toKey));
  const newIds = new Set([...firstOrder.entries()].filter(([, iso]) => inKeys(iso, f.fromKey, f.toKey)).map(([id]) => id));
  const newSales = confirmedInWindow.filter(o => newIds.has(o.customerId)).reduce((s, o) => s + o.total, 0);
  const returningSales = totals.sales - newSales;
  const customersWithOrders = new Set(confirmedInWindow.map(o => o.customerId));
  const repeat = [...customersWithOrders].filter(id => confirmedInWindow.filter(o => o.customerId === id).length > 1).length;
  const sortedProducts = [...products].filter(p => p.revenue > 0);
  const totalRevenue = sortedProducts.reduce((s, p) => s + p.revenue, 0);
  let acc = 0, paretoCount = 0;
  for (const p of sortedProducts) { acc += p.revenue; paretoCount += 1; if (acc >= totalRevenue * 0.8) break; }
  const weekdayBest = [...rhythm.weekdays].sort((a, b) => b.sales - a.sales)[0] ?? null;
  const hourBest = [...rhythm.hours].sort((a, b) => b.orders - a.orders)[0] ?? null;
  const faRange = new Intl.DateTimeFormat("fa-IR", { timeZone: "UTC", day: "numeric", month: "long" });
  const windowLabel = f.fromKey === f.toKey
    ? faRange.format(new Date(`${f.fromKey}T12:00:00Z`))
    : `${faRange.format(new Date(`${f.fromKey}T12:00:00Z`))} تا ${faRange.format(new Date(`${f.toKey}T12:00:00Z`))}`;
  const previousLabel = `${faRange.format(new Date(`${prevWin.fromKey}T12:00:00Z`))} تا ${faRange.format(new Date(`${prevWin.toKey}T12:00:00Z`))}`;

  return {
    generatedAt: now.toISOString(), timezone: ATTENDANCE_TIMEZONE, filters: f, windowLabel, previousLabel,
    options: buildFilterOptions(ds, f.supervisorId), totals, previous, series, forecast: forecastSeries(series, 7),
    breakdown, matrix, team, customers, products, territories, categories, brands, purposes, payments, rhythm, insights,
    retention: {
      newCustomers: newIds.size, returningCustomers: Math.max(0, customersWithOrders.size - newIds.size),
      newSales, returningSales, repeatRate: customersWithOrders.size ? Math.round((repeat / customersWithOrders.size) * 100) : 0,
    },
    pareto: { products: paretoCount, revenueShare: 80 },
    weekdayBest: weekdayBest ? { label: weekdayBest.label, sales: weekdayBest.sales } : null,
    hourBest: hourBest ? { label: hourBest.label, orders: hourBest.orders } : null,
  };
}

export { resolveWindow, previousWindow };
