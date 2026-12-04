// ─── Analytics engine ────────────────────────────────────────────────────────
// One shared filter/aggregation core behind the Dashboard and the Reports pages.
// Everything is computed from the demo dataset on the server so that filters are
// applied to the *inputs* (not just the rendered rows) and so the numbers on both
// screens can never disagree with each other.
import type { DemoDataset, Order, Product } from "@/lib/types";
import { tehranDateKey } from "@/lib/attendance";
import {
  addJalaliMonths, formatJalaliDate, formatJalaliMonth, fromJalali, jalaliMonthLength, jalaliWeekdayIndex,
  startOfJalaliMonth, toJalali,
} from "@/lib/jalali";
import { isConfirmedSale } from "@/lib/report-scope";

// ── Time ranges ──
// Range presets follow the Iranian calendar where that makes sense: «این ماه» is the
// Jalali month, «این هفته» starts on Saturday, «امسال» starts on ۱ فروردین.
export type AnalyticsRange =
  | "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month" | "this_year"
  | "7d" | "14d" | "30d" | "90d" | "custom";
export const ANALYTICS_RANGES: Array<{ key: AnalyticsRange; label: string; days: number | null }> = [
  { key: "today", label: "امروز", days: 1 },
  { key: "yesterday", label: "دیروز", days: 1 },
  { key: "this_week", label: "این هفته", days: null },
  { key: "last_week", label: "هفتهٔ قبل", days: null },
  { key: "this_month", label: "این ماه", days: null },
  { key: "last_month", label: "ماه قبل", days: null },
  { key: "this_year", label: "امسال", days: null },
  { key: "7d", label: "۷ روز", days: 7 },
  { key: "14d", label: "۱۴ روز", days: 14 },
  { key: "30d", label: "۳۰ روز", days: 30 },
  { key: "90d", label: "۹۰ روز", days: 90 },
  { key: "custom", label: "بازهٔ دلخواه", days: null },
];
export type Granularity = "day" | "week" | "month";
export const GRANULARITY_LABELS: Record<Granularity, string> = { day: "روزانه", week: "هفتگی", month: "ماهانه" };
export type CompareMode = "none" | "previous" | "lastyear";

export interface AnalyticsFilter {
  range?: AnalyticsRange;
  from?: string | null;   // YYYY-MM-DD (business timezone)
  to?: string | null;
  granularity?: Granularity;
  compare?: CompareMode;
  visitorId?: string | null;
  supervisorId?: string | null;
  territoryId?: string | null;
  customerId?: string | null;
  customerStatus?: string | null;
  priceTier?: string | null;
  category?: string | null;      // product category
  brand?: string | null;
  productId?: string | null;
  paymentMethod?: string | null;
  orderStatus?: string | null;
  visitPurpose?: string | null;
  tag?: string | null;
}

export const shiftKey = (key: string, days: number): string => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/** Business-day window for a filter (from/to are inclusive date keys). */
export function resolveWindow(filter: AnalyticsFilter, now: Date = new Date()): { fromKey: string; toKey: string; days: number; range: AnalyticsRange } {
  const today = tehranDateKey(now);
  const range = filter.range ?? "30d";
  if (range === "custom" && filter.from && filter.to && filter.from <= filter.to) {
    return { fromKey: filter.from, toKey: filter.to, days: dayDiff(filter.to, filter.from) + 1, range };
  }
  if (range === "yesterday") return { fromKey: shiftKey(today, -1), toKey: shiftKey(today, -1), days: 1, range: "yesterday" };
  if (range === "today") return { fromKey: today, toKey: today, days: 1, range: "today" };
  // Jalali calendar windows (Saturday-first week, Jalali month/year boundaries).
  const weekStart = shiftKey(today, -jalaliWeekdayIndex(today));
  if (range === "this_week") return { fromKey: weekStart, toKey: shiftKey(weekStart, 6), days: 7, range };
  if (range === "last_week") return { fromKey: shiftKey(weekStart, -7), toKey: shiftKey(weekStart, -1), days: 7, range };
  const j = toJalali(today);
  if (range === "this_month") {
    const first = fromJalali(j.jy, j.jm, 1);
    return { fromKey: first, toKey: shiftKey(first, jalaliMonthLength(j.jy, j.jm) - 1), days: jalaliMonthLength(j.jy, j.jm), range };
  }
  if (range === "last_month") {
    const prev = addJalaliMonths(j.jy, j.jm, -1);
    const first = fromJalali(prev.jy, prev.jm, 1);
    const length = jalaliMonthLength(prev.jy, prev.jm);
    return { fromKey: first, toKey: shiftKey(first, length - 1), days: length, range };
  }
  if (range === "this_year") {
    const first = fromJalali(j.jy, 1, 1);
    return { fromKey: first, toKey: today, days: Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000) + 1, range };
  }
  const days = ANALYTICS_RANGES.find(r => r.key === range)?.days ?? 30;
  return { fromKey: shiftKey(today, -(days - 1)), toKey: today, days, range };
}

/** Same-length window immediately before the current one (for comparisons). */
export const previousWindow = (fromKey: string, days: number) => ({ fromKey: shiftKey(fromKey, -days), toKey: shiftKey(fromKey, -1) });

/** Bucket key for a date according to the chosen granularity (ISO week starts Monday). */
export function bucketKey(dateKey: string, granularity: Granularity): string {
  if (granularity === "day") return dateKey;
  if (granularity === "month") return startOfJalaliMonth(dateKey);
  // Iranian weeks start on Saturday, matching the Jalali calendars in the UI.
  const dow = jalaliWeekdayIndex(dateKey);
  return shiftKey(dateKey, -dow);
}

export function bucketLabel(key: string, granularity: Granularity): string {
  if (granularity === "month") return formatJalaliMonth(key);
  if (granularity === "week") return `هفتهٔ ${formatJalaliDate(key, { withYear: false })}`;
  return formatJalaliDate(key);
}

// ── Scope ──
export interface AnalyticsScope { visitorIds: Set<string>; customerIds: Set<string> | null }

export interface ResolvedFilters extends Required<Pick<AnalyticsFilter, "range" | "granularity" | "compare">> {
  fromKey: string; toKey: string; days: number;
  visitorId: string | null; supervisorId: string | null; territoryId: string | null; customerId: string | null;
  customerStatus: string | null; priceTier: string | null; category: string | null; brand: string | null;
  productId: string | null; paymentMethod: string | null; orderStatus: string | null; visitPurpose: string | null; tag: string | null;
  activeCount: number;
}

/** Everything the UI needs to show "what is filtered right now". */
export function resolveFilters(filter: AnalyticsFilter): ResolvedFilters {
  const win = resolveWindow(filter);
  const base = {
    range: win.range, granularity: filter.granularity ?? (win.days > 60 ? "week" : "day"), compare: filter.compare ?? "previous",
    fromKey: win.fromKey, toKey: win.toKey, days: win.days,
    visitorId: filter.visitorId || null, supervisorId: filter.supervisorId || null, territoryId: filter.territoryId || null,
    customerId: filter.customerId || null, customerStatus: filter.customerStatus || null, priceTier: filter.priceTier || null,
    category: filter.category || null, brand: filter.brand || null, productId: filter.productId || null,
    paymentMethod: filter.paymentMethod || null, orderStatus: filter.orderStatus || null,
    visitPurpose: filter.visitPurpose || null, tag: filter.tag || null,
  };
  const activeCount = [
    base.visitorId, base.territoryId, base.customerId, base.customerStatus, base.priceTier, base.category,
    base.brand, base.productId, base.paymentMethod, base.orderStatus, base.visitPurpose, base.tag,
  ].filter(Boolean).length;
  return { ...base, activeCount };
}

const customerFilters = (f: ResolvedFilters) => (c: DemoDataset["customers"][number]) =>
  (!f.territoryId || c.territoryId === f.territoryId) &&
  (!f.customerId || c.id === f.customerId) &&
  (!f.customerStatus || c.status === f.customerStatus) &&
  (!f.priceTier || c.priceTier === f.priceTier) &&
  (!f.tag || c.tags.includes(f.tag));

const productFilters = (f: ResolvedFilters) => (p: Product) =>
  (!f.category || p.category === f.category) &&
  (!f.brand || p.brand === f.brand) &&
  (!f.productId || p.id === f.productId);

const scopedVisitors = (ds: DemoDataset, f: ResolvedFilters) => ds.users.filter(u =>
  u.role === "visitor" &&
  (!f.visitorId || u.id === f.visitorId) &&
  (!f.supervisorId || u.supervisorId === f.supervisorId) &&
  (!f.territoryId || u.territoryIds.includes(f.territoryId)),
);

/** Apply dimension filters to orders / visits / customers of the dataset. */
export function applyFilters(ds: DemoDataset, f: ResolvedFilters) {
  const visitors = scopedVisitors(ds, f);
  const visitorIds = new Set(visitors.map(v => v.id));
  const customers = ds.customers.filter(customerFilters(f));
  const customerIds = new Set(customers.map(c => c.id));
  const products = ds.products.filter(productFilters(f));
  const productIds = new Set(products.map(p => p.id));
  const productDimActive = !!(f.category || f.brand || f.productId);
  const orders = ds.orders.filter(o =>
    visitorIds.has(o.visitorId) && customerIds.has(o.customerId) &&
    (!f.paymentMethod || o.paymentMethod === f.paymentMethod) &&
    (!f.orderStatus || o.status === f.orderStatus) &&
    (!productDimActive || o.items.some(it => productIds.has(it.productId))),
  );
  const orderCustomerIds = new Set(orders.filter(isConfirmedSale).map(o => o.customerId));
  const visits = ds.visits.filter(v =>
    visitorIds.has(v.visitorId) && customerIds.has(v.customerId) && (!f.visitPurpose || v.purpose === f.visitPurpose),
  );
  return { visitors, visitorIds, customers, customerIds, products, productIds, orders, visits, orderCustomerIds };
}

const inKeys = (iso: string | null | undefined, fromKey: string, toKey: string) => {
  if (!iso) return false;
  const key = tehranDateKey(new Date(iso));
  return key >= fromKey && key <= toKey;
};

export interface Totals {
  sales: number; orders: number; aov: number; items: number; qty: number;
  visits: number; completedVisits: number; missedVisits: number; plannedVisits: number;
  completionRate: number; conversionRate: number; discount: number; discountPct: number;
  newCustomers: number; activeCustomers: number;
}

export const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

export function computeTotals(ds: DemoDataset, f: ResolvedFilters, window: { fromKey: string; toKey: string }, scoped?: ReturnType<typeof applyFilters>): Totals {
  const s = scoped ?? applyFilters(ds, f);
  const orders = s.orders.filter(o => inKeys(o.createdAt, window.fromKey, window.toKey));
  const confirmed = orders.filter(isConfirmedSale);
  const sales = sum(confirmed.map(o => o.total));
  const visits = s.visits.filter(v => inKeys(v.plannedAt, window.fromKey, window.toKey));
  const completed = visits.filter(v => v.status === "completed");
  const convertedVisits = completed.filter(v => confirmed.some(o => (o.visitId && o.visitId === v.id) || o.id === v.orderId)).length;
  const items = confirmed.flatMap(o => o.items);
  const gross = sum(items.map(it => it.qty * it.unitPrice));
  const net = sum(items.map(it => it.qty * it.unitPrice * (1 - (it.discountPct ?? 0) / 100)));
  const newCustomers = s.customers.filter(c => inKeys(c.createdAt, window.fromKey, window.toKey)).length;
  const activeCustomers = new Set(confirmed.map(o => o.customerId)).size;
  return {
    sales, orders: confirmed.length, aov: confirmed.length ? Math.round(sales / confirmed.length) : 0,
    items: confirmed.length ? Math.round(items.length / confirmed.length * 10) / 10 : 0, qty: sum(items.map(it => it.qty)),
    visits: visits.length, completedVisits: completed.length,
    missedVisits: visits.filter(v => ["missed", "cancelled"].includes(v.status)).length,
    plannedVisits: visits.filter(v => ["planned", "assigned", "in_progress"].includes(v.status)).length,
    completionRate: visits.length ? Math.round(completed.length / visits.length * 100) : 0,
    conversionRate: completed.length ? Math.round(convertedVisits / completed.length * 100) : 0,
    discount: Math.max(0, Math.round(gross - net)), discountPct: gross ? Math.round((gross - net) / gross * 1000) / 10 : 0,
    newCustomers, activeCustomers,
  };
}

/** Lower-is-better metrics must not be painted green just because they grew. */
export const INVERSE_METRICS = new Set<keyof Totals>(["missedVisits", "discount", "discountPct"]);

export function delta(current: number, previous: number): { value: number; pct: number | null; direction: "up" | "down" | "flat" } {
  const value = current - previous;
  const pct = previous === 0 ? (current === 0 ? 0 : null) : Math.round((value / previous) * 1000) / 10;
  return { value, pct, direction: value > 0 ? "up" : value < 0 ? "down" : "flat" };
}

// ── Time series ──
export interface SeriesPoint {
  key: string; label: string; sales: number; orders: number; visits: number; completedVisits: number;
  missedVisits: number; qty: number; aov: number; conversionRate: number; prevSales: number; prevOrders: number;
}

export function buildSeries(ds: DemoDataset, f: ResolvedFilters, scoped?: ReturnType<typeof applyFilters>): SeriesPoint[] {
  const s = scoped ?? applyFilters(ds, f);
  const buckets = new Map<string, SeriesPoint>();
  const ensure = (key: string) => {
    let point = buckets.get(key);
    if (!point) {
      point = { key, label: bucketLabel(key, f.granularity), sales: 0, orders: 0, visits: 0, completedVisits: 0, missedVisits: 0, qty: 0, aov: 0, conversionRate: 0, prevSales: 0, prevOrders: 0 };
      buckets.set(key, point);
    }
    return point;
  };
  for (const o of s.orders) {
    if (!isConfirmedSale(o)) continue;
    const dayKey = tehranDateKey(new Date(o.createdAt));
    if (dayKey >= f.fromKey && dayKey <= f.toKey) {
      const point = ensure(bucketKey(dayKey, f.granularity));
      point.sales += o.total; point.orders += 1; point.qty += sum(o.items.map(it => it.qty));
    } else if (f.compare === "previous") {
      const prev = previousWindow(f.fromKey, f.days);
      if (dayKey >= prev.fromKey && dayKey <= prev.toKey) {
        const point = ensure(bucketKey(shiftKey(dayKey, f.days), f.granularity));
        point.prevSales += o.total; point.prevOrders += 1;
      }
    }
  }
  for (const v of s.visits) {
    const dayKey = tehranDateKey(new Date(v.plannedAt));
    if (dayKey < f.fromKey || dayKey > f.toKey) continue;
    const point = ensure(bucketKey(dayKey, f.granularity));
    point.visits += 1;
    if (v.status === "completed") point.completedVisits += 1;
    if (["missed", "cancelled"].includes(v.status)) point.missedVisits += 1;
  }
  for (const point of buckets.values()) {
    point.aov = point.orders ? Math.round(point.sales / point.orders) : 0;
    point.conversionRate = point.completedVisits ? Math.min(100, Math.round((point.orders / point.completedVisits) * 100)) : 0;
  }
  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// ── Breakdowns ──
export type BreakdownDimension =
  | "visitor" | "supervisor" | "territory" | "customer" | "customerCategory" | "priceTier" | "customerTag"
  | "product" | "productCategory" | "brand" | "orderStatus" | "paymentMethod" | "visitPurpose" | "visitResult" | "hour" | "weekday";

export interface BreakdownRow {
  key: string; label: string; sales: number; orders: number; qty: number; aov: number;
  visits: number; completedVisits: number; conversionRate: number; share: number; extra?: string | null;
}

/** Saturday-first: the Iranian week (شنبه … جمعه), matching the Jalali calendars in the UI. */
export const WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

export function buildBreakdown(ds: DemoDataset, f: ResolvedFilters, dimension: BreakdownDimension, scoped?: ReturnType<typeof applyFilters>): BreakdownRow[] {
  const s = scoped ?? applyFilters(ds, f);
  const orders = s.orders.filter(o => inKeys(o.createdAt, f.fromKey, f.toKey));
  const confirmed = orders.filter(isConfirmedSale);
  const visits = s.visits.filter(v => inKeys(v.plannedAt, f.fromKey, f.toKey));
  const productById = new Map(ds.products.map(p => [p.id, p]));
  const customerById = new Map(ds.customers.map(c => [c.id, c]));
  const visitorById = new Map(ds.users.map(u => [u.id, u]));
  const map = new Map<string, BreakdownRow>();
  const touch = (key: string, label: string, extra?: string | null) => {
    let bucket = map.get(key);
    if (!bucket) { bucket = { key, label, sales: 0, orders: 0, qty: 0, aov: 0, visits: 0, completedVisits: 0, conversionRate: 0, share: 0, extra: extra ?? null }; map.set(key, bucket); }
    return bucket;
  };
  const hourFormatter = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", hour: "2-digit", hourCycle: "h23" });

  for (const o of confirmed) {
    let key = "all", label = "همه";
    switch (dimension) {
      case "visitor": { const u = visitorById.get(o.visitorId); key = o.visitorId; label = u?.name ?? o.visitorId; break; }
      case "supervisor": { const u = visitorById.get(o.visitorId); key = u?.supervisorId ?? "none"; label = visitorById.get(u?.supervisorId ?? "")?.name ?? "بدون سرپرست"; break; }
      case "territory": { const c = customerById.get(o.customerId); const t = c?.territoryId ? ds.territories.find(t => t.id === c.territoryId) : null; key = t?.id ?? "none"; label = t?.name ?? "بدون قلمرو"; break; }
      case "customer": { const c = customerById.get(o.customerId); key = o.customerId; label = c?.name ?? o.customerId; break; }
      case "customerCategory": { const c = customerById.get(o.customerId); key = label = c?.category ?? "سایر"; break; }
      case "priceTier": { const c = customerById.get(o.customerId); key = label = c?.priceTier ?? "retail"; break; }
      case "customerTag": {
        const c = customerById.get(o.customerId);
        const tags = c?.tags.length ? c.tags : ["بدون برچسب"];
        for (const tag of tags) { const b = touch(`tag:${tag}`, tag); b.sales += o.total; b.orders += 1; b.qty += sum(o.items.map(it => it.qty)); }
        continue;
      }
      case "product": case "productCategory": case "brand": {
        for (const it of o.items) {
          const p = productById.get(it.productId);
          const k = dimension === "product" ? (p?.id ?? it.productId) : dimension === "productCategory" ? (p?.category ?? "سایر") : (p?.brand ?? "سایر");
          const l = dimension === "product" ? (p?.name ?? it.productId) : k;
          const b = touch(k, l, p?.sku ?? null);
          b.sales += Math.round(it.qty * it.unitPrice * (1 - (it.discountPct ?? 0) / 100)); b.qty += it.qty;
        }
        continue;
      }
      case "orderStatus": key = label = o.status; break;
      case "paymentMethod": key = label = o.paymentMethod; break;
      case "hour": { const h = hourFormatter.format(new Date(o.createdAt)).replace(/[^\d]/g, "").slice(0, 2) || "00"; key = label = h; break; }
      case "weekday": { const day = jalaliWeekdayIndex(tehranDateKey(new Date(o.createdAt))); key = String(day); label = WEEKDAYS[day]; break; }
      default: key = label = "همه";
    }
    const b = touch(key, label);
    b.sales += o.total; b.orders += 1; b.qty += sum(o.items.map(it => it.qty));
  }
  // distinct-order counting for product dimensions (an order can hit one bucket many times)
  if (dimension === "product" || dimension === "productCategory" || dimension === "brand") {
    for (const b of map.values()) b.orders = 0;
    const seen = new Map<string, Set<string>>();
    for (const o of confirmed) {
      for (const it of o.items) {
        const p = productById.get(it.productId);
        const k = dimension === "product" ? (p?.id ?? it.productId) : dimension === "productCategory" ? (p?.category ?? "سایر") : (p?.brand ?? "سایر");
        const set = seen.get(k) ?? new Set<string>();
        set.add(o.id); seen.set(k, set);
      }
    }
    for (const [k, set] of seen) { const b = map.get(k); if (b) b.orders = set.size; }
  }

  for (const v of visits) {
    let key: string | null = null, label = "";
    switch (dimension) {
      case "visitor": key = v.visitorId; label = visitorById.get(v.visitorId)?.name ?? v.visitorId; break;
      case "supervisor": { const u = visitorById.get(v.visitorId); key = u?.supervisorId ?? "none"; label = visitorById.get(u?.supervisorId ?? "")?.name ?? "بدون سرپرست"; break; }
      case "territory": { const c = customerById.get(v.customerId); const t = c?.territoryId ? ds.territories.find(t => t.id === c.territoryId) : null; key = t?.id ?? "none"; label = t?.name ?? "بدون قلمرو"; break; }
      case "customer": key = v.customerId; label = customerById.get(v.customerId)?.name ?? v.customerId; break;
      case "customerCategory": key = label = customerById.get(v.customerId)?.category ?? "سایر"; break;
      case "priceTier": key = label = customerById.get(v.customerId)?.priceTier ?? "retail"; break;
      case "visitPurpose": key = label = v.purpose; break;
      case "visitResult": key = label = v.result ?? "بدون نتیجه"; break;
      case "hour": { const h = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", hour: "2-digit", hourCycle: "h23" }).format(new Date(v.plannedAt)).replace(/[^\d]/g, "").slice(0, 2) || "00"; key = label = h; break; }
      case "weekday": { const day = jalaliWeekdayIndex(tehranDateKey(new Date(v.plannedAt))); key = String(day); label = WEEKDAYS[day]; break; }
      default: key = null;
    }
    if (!key) continue;
    const b = touch(key, label);
    b.visits += 1;
    if (v.status === "completed") b.completedVisits += 1;
  }

  const rows = [...map.values()].map(b => ({
    ...b,
    aov: b.orders ? Math.round(b.sales / b.orders) : 0,
    conversionRate: b.completedVisits ? Math.min(100, Math.round((b.orders / b.completedVisits) * 100)) : 0,
  }));
  const totalSales = sum(rows.map(r => r.sales));
  for (const r of rows) r.share = totalSales ? Math.round((r.sales / totalSales) * 1000) / 10 : 0;
  const hourOrWeekday = dimension === "hour" || dimension === "weekday";
  rows.sort((a, b) => hourOrWeekday ? a.key.localeCompare(b.key) : b.sales - a.sales || b.visits - a.visits);
  return rows;
}

// ── Matrix (dimension × dimension heat table) ──
export type MatrixColumnDimension = "orderStatus" | "paymentMethod" | "priceTier";
export interface MatrixResult { rows: Array<{ key: string; label: string; total: number; cells: Record<string, number> }>; columns: Array<{ key: string; label: string }> }

export function buildMatrix(ds: DemoDataset, f: ResolvedFilters, rowDim: BreakdownDimension, colDim: MatrixColumnDimension, scoped?: ReturnType<typeof applyFilters>): MatrixResult {
  const s = scoped ?? applyFilters(ds, f);
  const orders = s.orders.filter(o => inKeys(o.createdAt, f.fromKey, f.toKey));
  const rows = buildBreakdown(ds, f, rowDim, s).slice(0, 14);
  const colSet = new Set<string>();
  const cells: Record<string, Record<string, number>> = {};
  const customerById = new Map(s.customers.map(c => [c.id, c]));
  const visitorById = new Map(ds.users.map(u => [u.id, u]));
  const keyOf = (o: Order): string => {
    switch (rowDim) {
      case "visitor": return o.visitorId;
      case "supervisor": return visitorById.get(o.visitorId)?.supervisorId ?? "none";
      case "territory": { const c = customerById.get(o.customerId); return c?.territoryId ?? "none"; }
      case "customer": return o.customerId;
      case "customerCategory": return customerById.get(o.customerId)?.category ?? "سایر";
      default: return "all";
    }
  };
  for (const o of orders) {
    const col = colDim === "orderStatus" ? o.status : colDim === "paymentMethod" ? o.paymentMethod : customerById.get(o.customerId)?.priceTier ?? "retail";
    colSet.add(col);
    const r = keyOf(o);
    cells[r] = cells[r] ?? {};
    cells[r][col] = (cells[r][col] ?? 0) + o.total;
  }
  return {
    rows: rows.map(r => ({ key: r.key, label: r.label, total: r.sales, cells: cells[r.key] ?? {} })),
    columns: [...colSet].map(key => ({ key, label: key })),
  };
}

// ── Insights (rule-based narrative the UI shows as cards) ──
export interface Insight { id: string; tone: "positive" | "warning" | "critical" | "neutral"; title: string; detail: string; metric?: string; href?: string }

export function buildInsights(ds: DemoDataset, f: ResolvedFilters, totals: Totals, prev: Totals, series: SeriesPoint[], territoryRows: BreakdownRow[], visitorRows: BreakdownRow[]): Insight[] {
  const out: Insight[] = [];
  const salesDelta = delta(totals.sales, prev.sales);
  if (prev.sales > 0 && salesDelta.pct != null) {
    const up = salesDelta.direction === "up";
    out.push({
      id: "sales-trend", tone: up ? "positive" : "warning",
      title: up ? `فروش ${Math.abs(salesDelta.pct)}٪ رشد کرد` : `فروش ${Math.abs(salesDelta.pct)}٪ کاهش یافت`,
      detail: `در دورهٔ جاری ${totals.orders} سفارش تأییدشده با میانگین ${Math.round(totals.aov / 1000)} هزار تومان ثبت شد؛ دورهٔ قبل ${prev.sales.toLocaleString("en-US")} ریال بود.`,
      metric: "sales",
    });
  }
  if (totals.visits > 0 && totals.completionRate < 70) {
    out.push({
      id: "visit-completion", tone: totals.completionRate < 50 ? "critical" : "warning",
      title: `نرخ تکمیل ویزیت ${totals.completionRate}٪ است`,
      detail: `${totals.missedVisits} ویزیت انجام‌نشده در این دوره ثبت شده؛ بررسی علل (عدم دسترسی، لغو مشتری، فاصلهٔ مسیر) نرخ تبدیل را بالا می‌برد.`,
      metric: "completionRate",
    });
  }
  const sharpest = [...series].filter(p => p.orders > 0).sort((a, b) => b.sales - a.sales)[0];
  if (sharpest && series.length > 2) {
    const avg = totals.sales / Math.max(1, series.length);
    if (sharpest.sales > avg * 1.7) {
      out.push({
        id: "best-bucket", tone: "neutral",
        title: `اوج فروش در «${sharpest.label}»`,
        detail: `این بازه ${Math.round((sharpest.sales / Math.max(1, totals.sales)) * 100)}٪ از کل فروش دوره را ساخته است؛ ظرفیت تیم و موجودی انبار را برای تکرار این الگو بررسی کنید.`,
        metric: "sales",
      });
    }
  }
  const underServed = territoryRows.filter(r => r.visits >= 3 && r.orders === 0);
  if (underServed.length) {
    out.push({
      id: "territory-gap", tone: "warning",
      title: `${underServed.length} قلمرو بدون فروش تأییدشده`,
      detail: `در ${underServed.slice(0, 3).map(r => r.label).join("، ")} ویزیت انجام شده اما سفارشی تأیید نشده؛ ارزیابی نیازسنجی و موجودی کالا پیشنهاد می‌شود.`,
      metric: "territory",
    });
  }
  const topVisitor = visitorRows[0];
  if (topVisitor && topVisitor.share >= 40 && visitorRows.length > 1) {
    out.push({
      id: "visitor-concentration", tone: "warning",
      title: `تمرکز ${topVisitor.share}٪ فروش روی یک ویزیتور`,
      detail: `${topVisitor.label} بیشترین سهم فروش را دارد؛ ریسک وابستگی با توزیع مشتریان کلیدی میان ویزیتورها کاهش می‌یابد.`,
      metric: "visitor",
    });
  }
  if (totals.discountPct >= 5) {
    out.push({
      id: "discount", tone: "warning",
      title: `تخفیف ${totals.discountPct}٪ از فروش ناخالص`,
      detail: `مجموع تخفیف این دوره ${Math.round(totals.discount / 1_000_000)} میلیون ریال است؛ بررسی سقف تخفیف نقش سرپرست زیان حاشیه سود را کنترل می‌کند.`,
      metric: "discount",
    });
  }
  const pending = ds.orders.filter(o => o.status === "pending_approval").length;
  if (pending > 0) {
    out.push({ id: "approvals", tone: "critical", title: `${pending} سفارش در انتظار تأیید`, detail: "تأخیر در تأیید، چرخهٔ تحویل و وصول وجه را عقب می‌اندازد.", metric: "orders", href: "/orders?status=pending_approval" });
  }
  if (!out.length) out.push({ id: "steady", tone: "neutral", title: "روند پایدار است", detail: "در دورهٔ انتخاب‌شده انحراف قابل توجهی نسبت به دورهٔ قبل شناسایی نشد." });
  return out.slice(0, 6);
}

// ── Filter options (for the filter bar) ──
export interface FilterOptions {
  visitors: Array<{ id: string; name: string; supervisorId: string | null; initials: string; avatarColor: string }>;
  supervisors: Array<{ id: string; name: string }>;
  territories: Array<{ id: string; name: string; color: string }>;
  customers: Array<{ id: string; name: string; territoryId: string | null }>;
  categories: string[];
  brands: string[];
  products: Array<{ id: string; name: string; sku: string; category: string; brand: string; price: number; stock: number }>;
  tags: string[];
  purposes: string[];
  paymentMethods: string[];
  priceTiers: string[];
  customerStatuses: string[];
}

export function buildFilterOptions(ds: DemoDataset, supervisorId: string | null): FilterOptions {
  const customers = supervisorId ? ds.customers.filter(c => c.assignedVisitorId && ds.users.some(u => u.id === c.assignedVisitorId && u.supervisorId === supervisorId)) : ds.customers;
  const products = [...ds.products].sort((a, b) => b.price - a.price);
  return {
    visitors: ds.users.filter(u => u.role === "visitor" && (!supervisorId || u.supervisorId === supervisorId))
      .map(u => ({ id: u.id, name: u.name, supervisorId: u.supervisorId, initials: u.initials, avatarColor: u.avatarColor })),
    supervisors: ds.users.filter(u => u.role === "sales_supervisor").map(u => ({ id: u.id, name: u.name })),
    territories: ds.territories.map(t => ({ id: t.id, name: t.name, color: t.color })),
    customers: customers.map(c => ({ id: c.id, name: c.name, territoryId: c.territoryId })),
    categories: [...new Set(ds.products.map(p => p.category))].sort(),
    brands: [...new Set(ds.products.map(p => p.brand).filter(Boolean))].sort(),
    products: products.map(p => ({ id: p.id, name: p.name, sku: p.sku, category: p.category, brand: p.brand, price: p.price, stock: p.stock })),
    tags: [...new Set(customers.flatMap(c => c.tags))].sort(),
    purposes: [...new Set(ds.visits.map(v => v.purpose))].sort(),
    paymentMethods: [...new Set(ds.orders.map(o => o.paymentMethod))],
    priceTiers: [...new Set(customers.map(c => c.priceTier))],
    customerStatuses: ["active", "prospect", "inactive"],
  };
}

// ── Inventory + customer intelligence ──
export interface ProductIntel {
  id: string; name: string; sku: string; category: string; brand: string; price: number; stock: number;
  soldQty: number; revenue: number; orders: number; margin: number; monthsOfStock: number | null;
  lowStock: boolean; dead: boolean; stockValue: number; trend: number; discountPct: number;
}

export function buildProductIntel(ds: DemoDataset, f: ResolvedFilters, scoped?: ReturnType<typeof applyFilters>): ProductIntel[] {
  const s = scoped ?? applyFilters(ds, f);
  const confirmed = s.orders.filter(o => inKeys(o.createdAt, f.fromKey, f.toKey) && isConfirmedSale(o));
  const prev = previousWindow(f.fromKey, f.days);
  const prevItems = s.orders.filter(o => isConfirmedSale(o) && inKeys(o.createdAt, prev.fromKey, prev.toKey)).flatMap(o => o.items);
  const monthsWindow = Math.max(1, f.days / 30);
  const productDimActive = !!(f.category || f.brand || f.productId);
  return s.products.filter(p => !productDimActive || s.productIds.has(p.id)).map(p => {
    let revenue = 0, soldQty = 0, gross = 0;
    const orderIds = new Set<string>();
    for (const o of confirmed) for (const it of o.items) if (it.productId === p.id) {
      revenue += it.qty * it.unitPrice * (1 - (it.discountPct ?? 0) / 100);
      gross += it.qty * it.unitPrice;
      soldQty += it.qty; orderIds.add(o.id);
    }
    const prevQty = sum(prevItems.filter(it => it.productId === p.id).map(it => it.qty));
    const monthlyQty = soldQty / monthsWindow;
    return {
      id: p.id, name: p.name, sku: p.sku, category: p.category, brand: p.brand, price: p.price, stock: p.stock,
      soldQty, revenue: Math.round(revenue), orders: orderIds.size,
      margin: Math.round(((p.price - (p.wholesalePrice ?? Math.round(p.price * 0.92))) / Math.max(1, p.price)) * 1000) / 10,
      monthsOfStock: monthlyQty > 0 ? Math.round((p.stock / monthlyQty) * 10) / 10 : null,
      lowStock: monthlyQty > 0 && p.stock / monthlyQty < 1,
      dead: soldQty === 0,
      stockValue: p.stock * (p.wholesalePrice ?? Math.round(p.price * 0.92)),
      trend: prevQty === 0 ? (soldQty > 0 ? 100 : 0) : Math.round(((soldQty - prevQty) / prevQty) * 100),
      discountPct: gross ? Math.round(((gross - revenue) / gross) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.revenue - a.revenue);
}

export interface CustomerIntel {
  id: string; name: string; category: string; territoryId: string | null; territoryName: string;
  status: string; priceTier: string; orders: number; sales: number; aov: number;
  lastOrderAt: string | null; daysSinceOrder: number | null; visits: number; outstandingBalance: number; creditLimit: number;
  creditUsagePct: number; tags: string[]; health: "excellent" | "good" | "at_risk" | "dormant";
  trend: number;
}

export function buildCustomerIntel(ds: DemoDataset, f: ResolvedFilters, scoped?: ReturnType<typeof applyFilters>): CustomerIntel[] {
  const s = scoped ?? applyFilters(ds, f);
  const confirmed = s.orders.filter(isConfirmedSale);
  const nowKey = f.toKey;
  const prev = previousWindow(f.fromKey, f.days);
  return s.customers.map(c => {
    const history = confirmed.filter(o => o.customerId === c.id);
    const inWindow = history.filter(o => inKeys(o.createdAt, f.fromKey, f.toKey));
    const inPrev = history.filter(o => inKeys(o.createdAt, prev.fromKey, prev.toKey));
    const sales = sum(inWindow.map(o => o.total));
    const prevSales = sum(inPrev.map(o => o.total));
    const lastOrderAt = history.length ? [...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0].createdAt : null;
    const daysSinceOrder = lastOrderAt ? dayDiff(nowKey, tehranDateKey(new Date(lastOrderAt))) : null;
    const visits = s.visits.filter(v => v.customerId === c.id && inKeys(v.plannedAt, f.fromKey, f.toKey)).length;
    const creditUsagePct = c.creditLimit > 0 ? Math.round((c.outstandingBalance / c.creditLimit) * 100) : 0;
    const health: CustomerIntel["health"] =
      sales === 0 && (daysSinceOrder ?? 999) > 45 ? "dormant"
      : daysSinceOrder != null && daysSinceOrder > 30 ? "at_risk"
      : sales > prevSales && sales > 0 ? "excellent"
      : "good";
    return {
      id: c.id, name: c.name, category: c.category, territoryId: c.territoryId,
      territoryName: ds.territories.find(t => t.id === c.territoryId)?.name ?? "بدون قلمرو",
      status: c.status, priceTier: c.priceTier, orders: inWindow.length, sales,
      aov: inWindow.length ? Math.round(sales / inWindow.length) : 0,
      lastOrderAt, daysSinceOrder, visits, outstandingBalance: c.outstandingBalance, creditLimit: c.creditLimit,
      creditUsagePct: Math.min(999, creditUsagePct), tags: c.tags,
      health, trend: prevSales === 0 ? (sales > 0 ? 100 : 0) : Math.round(((sales - prevSales) / prevSales) * 100),
    };
  }).sort((a, b) => b.sales - a.sales || (b.visits - a.visits));
}

// ── Visit & team analytics ──
export interface TeamIntel {
  id: string; name: string; initials: string; avatarColor: string; status: string; supervisorName: string | null;
  sales: number; orders: number; aov: number; visits: number; completedVisits: number; missedVisits: number;
  completionRate: number; conversionRate: number; productivity: number; newCustomers: number;
  target: number; targetProgress: number; daysActive: number; trend: number;
}

export function buildTeamIntel(ds: DemoDataset, f: ResolvedFilters, scoped?: ReturnType<typeof applyFilters>): TeamIntel[] {
  const s = scoped ?? applyFilters(ds, f);
  const prev = previousWindow(f.fromKey, f.days);
  return s.visitors.map(v => {
    const orders = s.orders.filter(o => o.visitorId === v.id && inKeys(o.createdAt, f.fromKey, f.toKey));
    const confirmed = orders.filter(isConfirmedSale);
    const prevConfirmed = s.orders.filter(o => o.visitorId === v.id && isConfirmedSale(o) && inKeys(o.createdAt, prev.fromKey, prev.toKey));
    const visits = s.visits.filter(x => x.visitorId === v.id && inKeys(x.plannedAt, f.fromKey, f.toKey));
    const completed = visits.filter(x => x.status === "completed");
    const sales = sum(confirmed.map(o => o.total));
    const prevSales = sum(prevConfirmed.map(o => o.total));
    const converted = completed.filter(x => confirmed.some(o => o.visitId === x.id || o.id === x.orderId)).length;
    const target = v.dailyTarget * f.days;
    return {
      id: v.id, name: v.name, initials: v.initials, avatarColor: v.avatarColor, status: v.status,
      supervisorName: ds.users.find(u => u.id === v.supervisorId)?.name ?? null,
      sales, orders: confirmed.length, aov: confirmed.length ? Math.round(sales / confirmed.length) : 0,
      visits: visits.length, completedVisits: completed.length, missedVisits: visits.filter(x => ["missed", "cancelled"].includes(x.status)).length,
      completionRate: visits.length ? Math.round((completed.length / visits.length) * 100) : 0,
      conversionRate: completed.length ? Math.min(100, Math.round((converted / completed.length) * 100)) : 0,
      productivity: Math.round(sales / Math.max(1, completed.length)),
      newCustomers: s.customers.filter(c => c.createdBy === v.id && inKeys(c.createdAt, f.fromKey, f.toKey)).length,
      target, targetProgress: target ? Math.min(150, Math.round((completed.length / target) * 100)) : 0,
      daysActive: new Set(visits.map(x => tehranDateKey(new Date(x.plannedAt)))).size,
      trend: prevSales === 0 ? (sales > 0 ? 100 : 0) : Math.round(((sales - prevSales) / prevSales) * 100),
    };
  }).sort((a, b) => b.sales - a.sales);
}

// ── Operational rhythm (orders by hour / weekday) ──
export function buildRhythm(ds: DemoDataset, f: ResolvedFilters, scoped?: ReturnType<typeof applyFilters>) {
  const s = scoped ?? applyFilters(ds, f);
  const orders = s.orders.filter(o => inKeys(o.createdAt, f.fromKey, f.toKey) && isConfirmedSale(o));
  const hourFmt = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", hour: "2-digit", hourCycle: "h23" });
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${h}:00`, orders: 0, sales: 0 }));
  const weekdays = WEEKDAYS.map((label, index) => ({ key: index, label, orders: 0, sales: 0 }));
  // weekday × hour matrix for the operational heatmap (7 rows × business hours 9–19)
  const businessHours = Array.from({ length: 11 }, (_, i) => 9 + i);
  const matrix = WEEKDAYS.map(() => businessHours.map(() => 0));
  for (const o of orders) {
    const hour = Number(hourFmt.format(new Date(o.createdAt)).replace(/[^\d]/g, "").slice(0, 2));
    if (Number.isFinite(hour) && hours[hour]) { hours[hour].orders += 1; hours[hour].sales += o.total; }
    const day = jalaliWeekdayIndex(tehranDateKey(new Date(o.createdAt)));
    weekdays[day].orders += 1; weekdays[day].sales += o.total;
    const slot = businessHours.indexOf(hour);
    if (slot >= 0) matrix[day][slot] += 1;
  }
  return { hours, weekdays, matrix, businessHours };
}

export { inKeys as inAnalyticsWindow };
