// ─── Sales compensation engine — «گرید پورسانت، تارگت و طرح» ───
// Pure, deterministic, unit-tested. The server computes money with exactly these
// functions and the UI only *previews* with them, so a visitor never sees a number the
// payroll job would disagree with.
//
// Rules (deliberate, documented in docs/COMMISSIONS.md):
//  1. Every confirmed sale line (approved → completed) is priced independently.
//  2. Resolution order is **product → brand → category**: the most specific live grade wins.
//     Within one scope, a grade that explicitly names the visitor beats a general one, then
//     the higher `priority`, then the higher `ratePct`.
//  3. A product with no matching grade falls back to the visitor's **base rate**.
//  4. `ratePct = 0` is a real grade: the sale counts towards the target but earns nothing.
//  5. Commission is a percentage of the **net line total** (after line discount, excluding gifts).
//  6. Periods are Tehran calendar months; an order booked in a previous month but confirmed
//     in the current one is marked `transferred` so nobody is accused of double counting.
import { CONFIRMED_SALE_STATUSES } from "./order-workflow";
import { tehranDateKey } from "./attendance";
import type {
  CommissionGrade, CommissionLine, Customer, DemoDataset, Order, SalesTarget, VisitorCompensation,
} from "./types";

export const COMMISSION_SCOPE_LABELS: Record<CommissionGrade["scope"], string> = {
  product: "کالا",
  brand: "برند",
  category: "دسته‌بندی",
};

/** Highest real rate the admin UI allows; keeps a typo from paying 500%. */
export const MAX_RATE_PCT = 60;

/** `YYYY-MM` key of an instant in the Tehran business calendar. */
export const periodKeyOf = (iso: string | Date): string => tehranDateKey(iso instanceof Date ? iso : new Date(iso)).slice(0, 7);

/** First and last day (`YYYY-MM-DD`) of a `YYYY-MM` period. */
export function periodBounds(periodKey: string): { fromKey: string; toKey: string; days: number } {
  const [year, month] = periodKey.split("-").map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { fromKey: `${periodKey}-01`, toKey: `${periodKey}-${String(days).padStart(2, "0")}`, days };
}

/** Persian label for a `YYYY-MM` period, e.g. «آذر ۱۴۰۵». */
export function periodLabel(periodKey: string): string {
  const [year, month] = periodKey.split("-").map(Number);
  if (!year || !month) return periodKey;
  // 1 Farvardin of the Jalali year that contains this Gregorian date is approximated by
  // formatting the mid-month instant with the Persian calendar — exact enough for a label.
  const mid = new Date(Date.UTC(year, month - 1, 15, 12));
  const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", timeZone: "UTC" }).formatToParts(mid);
  const jMonth = parts.find(part => part.type === "month")?.value ?? "";
  const jYear = (parts.find(part => part.type === "year")?.value ?? "").replace(/[^\d۰-۹]/g, "");
  const fa = (value: string) => value.replace(/\d/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
  return `${jMonth} ${fa(jYear)}`.trim() || periodKey;
}

/** Current Tehran period key. */
export const currentPeriodKey = (now: Date = new Date()): string => periodKeyOf(now);

/** `YYYY-MM` shifted by n months (negative = earlier). */
export function shiftPeriod(periodKey: string, months: number): string {
  const [year, month] = periodKey.split("-").map(Number);
  const total = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12 + 12) % 12 + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

const isLive = (grade: CommissionGrade, at: Date) =>
  grade.active
  && (!grade.startsAt || Date.parse(grade.startsAt) <= at.getTime())
  && (!grade.endsAt || Date.parse(grade.endsAt) >= at.getTime());

const appliesToVisitor = (grade: CommissionGrade, visitorId: string) =>
  !grade.visitorIds?.length || grade.visitorIds.includes(visitorId);

export interface GradeMatch {
  grade: CommissionGrade | null;
  ratePct: number;
  source: string;
  /** specificity rank used for debugging/tests: 3=product, 2=brand, 1=category, 0=base */
  level: number;
}

/**
 * Resolve which grade applies to one product for one visitor at one instant.
 * `fallbackRatePct` is the visitor's base rate.
 */
export function resolveGrade(
  grades: CommissionGrade[],
  input: { productId: string; productCategory: string; productBrand: string; visitorId: string; at?: Date },
  fallbackRatePct = 0,
): GradeMatch {
  const at = input.at ?? new Date();
  const pool = (grades ?? []).filter(grade => isLive(grade, at) && appliesToVisitor(grade, input.visitorId));

  const ranked = (scope: CommissionGrade["scope"]) => {
    const candidates = pool.filter(grade => {
      if (grade.scope !== scope) return false;
      if (scope === "product") return grade.target === input.productId;
      if (scope === "brand") return grade.target === input.productBrand;
      return grade.target === input.productCategory;
    });
    candidates.sort((a, b) =>
      Number(b.visitorIds?.length > 0) - Number(a.visitorIds?.length > 0)
      || b.priority - a.priority
      || b.ratePct - a.ratePct
      || a.target.localeCompare(b.target, "fa"));
    return candidates[0] ?? null;
  };

  const product = ranked("product");
  if (product) return { grade: product, ratePct: product.ratePct, source: `گرید کالا${product.note ? ` · ${product.note}` : ""}`, level: 3 };
  const brand = ranked("brand");
  if (brand) return { grade: brand, ratePct: brand.ratePct, source: `گرید برند «${brand.target}»`, level: 2 };
  const category = ranked("category");
  if (category) return { grade: category, ratePct: category.ratePct, source: `گرید دستهٔ «${category.target}»`, level: 1 };
  return { grade: null, ratePct: fallbackRatePct, source: `نرخ پایه ${fallbackRatePct}٪`, level: 0 };
}

const netLine = (order: Order, item: Order["items"][number]) =>
  Math.max(0, Math.round(item.unitPrice * item.qty * (1 - (item.discountPct ?? 0) / 100)));

const fallbackComp = (visitorId: string): VisitorCompensation => ({
  visitorId, baseRatePct: 0, monthlyTargetAmount: null, bonusTiers: [], active: true, note: "", updatedAt: new Date(0).toISOString(),
});

const compensationFor = (ds: DemoDataset, visitorId: string): VisitorCompensation =>
  (ds.visitorCompensation ?? []).find(entry => entry.visitorId === visitorId) ?? fallbackComp(visitorId);

export interface CommissionOptions {
  /** restrict to one visitor */
  visitorId?: string | null;
  /** restrict to this `YYYY-MM` booking period */
  periodKey?: string | null;
}

/** `YYYY-MM` of the month in which an order became a confirmed sale. */
export const confirmedPeriodOf = (order: Pick<Order, "createdAt" | "approvedAt">): string =>
  periodKeyOf(order.approvedAt ?? order.createdAt);

/** All commission lines for the dataset, filtered by visitor/period. */
export function buildCommissionLines(ds: DemoDataset, options: CommissionOptions = {}): CommissionLine[] {
  const products = new Map(ds.products.map(product => [product.id, product]));
  const customers = new Map(ds.customers.map(customer => [customer.id, customer]));
  const lines: CommissionLine[] = [];
  for (const order of ds.orders) {
    if (!CONFIRMED_SALE_STATUSES.includes(order.status)) continue;
    if (options.visitorId && order.visitorId !== options.visitorId) continue;
    const bookedPeriod = periodKeyOf(order.createdAt);
    // A commission belongs to the month the sale was *confirmed* in — not the month the
    // order was booked. An order booked on the 30th and approved on the 2nd is paid with
    // the second month and flagged `transferred`, so nothing is ever counted twice.
    const confirmedPeriod = confirmedPeriodOf(order);
    if (options.periodKey && confirmedPeriod !== options.periodKey) continue;
    const customer = customers.get(order.customerId);
    const comp = compensationFor(ds, order.visitorId);
    const at = new Date(order.approvedAt ?? order.createdAt);
    for (const item of order.items) {
      const product = products.get(item.productId);
      if (!product) continue;
      const net = netLine(order, item);
      const match = resolveGrade(ds.commissionGrades ?? [], {
        productId: product.id, productCategory: product.category, productBrand: product.brand,
        visitorId: order.visitorId, at,
      }, comp.baseRatePct);
      lines.push({
        orderId: order.id, orderCode: order.code, customerId: order.customerId,
        customerName: customer?.name ?? "—",
        productId: product.id, productName: product.name, qty: item.qty, net,
        gradeId: match.grade?.id ?? null,
        gradeLabel: match.grade ? `${match.ratePct}٪` : "نرخ پایه",
        source: match.source,
        ratePct: match.ratePct,
        commission: Math.round(net * (match.ratePct / 100)),
        periodKey: options.periodKey ?? confirmedPeriod,
        originalPeriodKey: bookedPeriod,
        transferred: bookedPeriod !== confirmedPeriod,
      });
    }
  }
  return lines;
}

export interface CommissionSummary {
  periodKey: string;
  periodLabel: string;
  visitorId: string;
  sales: number;
  lines: number;
  commission: number;
  /** the part of the sales that came from grade-0 products (counts for target, earns nothing) */
  zeroRatedSales: number;
  baseRatePct: number;
  targetAmount: number | null;
  targetAchievedPct: number | null;
  targetRemaining: number;
  bySource: Array<{ key: string; label: string; sales: number; commission: number; ratePct: number; level: number }>;
  byProduct: Array<{ productId: string; label: string; sales: number; qty: number; commission: number; ratePct: number; source: string }>;
  byCategory: Array<{ key: string; label: string; sales: number; commission: number; ratePct: number }>;
  bonus: { earned: number; label: string | null; tiers: VisitorCompensation["bonusTiers"] };
  /** commission actually earned in each month of the trailing window (for the chart) */
  trend: Array<{ periodKey: string; label: string; sales: number; commission: number }>;
}

const averageRate = (sales: number, commission: number) =>
  sales > 0 ? Number(((commission / sales) * 100).toFixed(2)) : 0;

/** Full monthly compensation picture for one visitor. */
export function buildCommissionSummary(
  ds: DemoDataset,
  visitorId: string,
  periodKey: string = currentPeriodKey(),
  options: { trendMonths?: number } = {},
): CommissionSummary {
  const comp = compensationFor(ds, visitorId);
  const lines = buildCommissionLines(ds, { visitorId, periodKey });
  const sales = lines.reduce((sum, line) => sum + line.net, 0);
  const commission = lines.reduce((sum, line) => sum + line.commission, 0);
  const zeroRatedSales = lines.filter(line => line.ratePct === 0).reduce((sum, line) => sum + line.net, 0);

  const target = (ds.salesTargets ?? []).find(entry =>
    entry.ownerType === "visitor" && entry.ownerId === visitorId && entry.periodKey === periodKey);
  const targetAmount = target?.amount ?? comp.monthlyTargetAmount ?? null;

  // Group by *source* so the UI can show why each rial was paid or not paid.
  const sourceMap = new Map<string, { key: string; label: string; sales: number; commission: number; ratePct: number; level: number }>();
  for (const line of lines) {
    const key = line.gradeId ?? `base:${line.ratePct}`;
    const previous = sourceMap.get(key);
    const level = line.gradeId ? (line.source.startsWith("گرید کالا") ? 3 : line.source.startsWith("گرید برند") ? 2 : 1) : 0;
    if (previous) { previous.sales += line.net; previous.commission += line.commission; }
    else sourceMap.set(key, { key, label: line.source, sales: line.net, commission: line.commission, ratePct: line.ratePct, level });
  }

  const productMap = new Map<string, { productId: string; label: string; sales: number; qty: number; commission: number; ratePct: number; source: string }>();
  for (const line of lines) {
    const previous = productMap.get(line.productId);
    if (previous) { previous.sales += line.net; previous.qty += line.qty; previous.commission += line.commission; }
    else productMap.set(line.productId, { productId: line.productId, label: line.productName, sales: line.net, qty: line.qty, commission: line.commission, ratePct: line.ratePct, source: line.source });
  }

  const categoryOf = new Map(ds.products.map(product => [product.id, product.category]));
  const categoryMap = new Map<string, { key: string; label: string; sales: number; commission: number; ratePct: number }>();
  for (const line of lines) {
    const category = categoryOf.get(line.productId) ?? "سایر";
    const previous = categoryMap.get(category);
    if (previous) { previous.sales += line.net; previous.commission += line.commission; }
    else categoryMap.set(category, { key: category, label: category, sales: line.net, commission: line.commission, ratePct: 0 });
  }
  for (const entry of categoryMap.values()) entry.ratePct = averageRate(entry.sales, entry.commission);

  const achievedPct = targetAmount ? Number(((sales / targetAmount) * 100).toFixed(1)) : null;
  const tiers = [...(comp.bonusTiers ?? [])].sort((a, b) => b.minAchievedPct - a.minAchievedPct);
  const earnedTier = achievedPct == null ? null : tiers.find(tier => achievedPct >= tier.minAchievedPct) ?? null;

  const months = Math.max(0, options.trendMonths ?? 6);
  const trend = Array.from({ length: months }, (_, index) => {
    const key = shiftPeriod(periodKey, index - (months - 1));
    const monthLines = buildCommissionLines(ds, { visitorId, periodKey: key });
    return {
      periodKey: key, label: periodLabel(key),
      sales: monthLines.reduce((sum, line) => sum + line.net, 0),
      commission: monthLines.reduce((sum, line) => sum + line.commission, 0),
    };
  });

  return {
    periodKey, periodLabel: periodLabel(periodKey), visitorId,
    sales, lines: lines.length, commission,
    zeroRatedSales, baseRatePct: comp.baseRatePct,
    targetAmount, targetAchievedPct: achievedPct,
    targetRemaining: targetAmount ? Math.max(0, targetAmount - sales) : 0,
    bySource: [...sourceMap.values()].sort((a, b) => b.commission - a.commission || b.sales - a.sales),
    byProduct: [...productMap.values()].sort((a, b) => b.commission - a.commission || b.sales - a.sales).slice(0, 12),
    byCategory: [...categoryMap.values()].sort((a, b) => b.sales - a.sales),
    bonus: { earned: earnedTier?.bonusAmount ?? 0, label: earnedTier?.label ?? null, tiers: comp.bonusTiers ?? [] },
    trend,
  };
}

export type CommissionBoardRow = {
  visitorId: string; name: string; initials: string; avatarColor: string;
  supervisorName: string | null; territoryIds: string[];
  sales: number; commission: number; ratePct: number;
  targetAmount: number | null; targetAchievedPct: number | null;
  targetSource: "assigned" | "default" | "none";
  bonus: number; zeroRatedSales: number; lines: number;
};

/** Team-wide payroll view for supervisors/managers, one row per visitor. */
export function buildCommissionBoard(ds: DemoDataset, periodKey: string = currentPeriodKey()): {
  periodKey: string; periodLabel: string; rows: CommissionBoardRow[];
  totals: { sales: number; commission: number; bonus: number; visitors: number; withTarget: number };
  ratePct: number;
} {
  const visitors = ds.users.filter(user => user.role === "visitor");
  const rows = visitors.map(visitor => {
    const summary = buildCommissionSummary(ds, visitor.id, periodKey, { trendMonths: 0 });
    const target = (ds.salesTargets ?? []).find(entry => entry.ownerType === "visitor" && entry.ownerId === visitor.id && entry.periodKey === periodKey);
    return {
      visitorId: visitor.id, name: visitor.name, initials: visitor.initials, avatarColor: visitor.avatarColor,
      supervisorName: ds.users.find(user => user.id === visitor.supervisorId)?.name ?? null,
      territoryIds: visitor.territoryIds,
      sales: summary.sales, commission: summary.commission,
      ratePct: averageRate(summary.sales, summary.commission),
      targetAmount: summary.targetAmount, targetAchievedPct: summary.targetAchievedPct,
      targetSource: target ? "assigned" as const : summary.targetAmount != null ? "default" as const : "none" as const,
      bonus: summary.bonus.earned,
      zeroRatedSales: summary.zeroRatedSales,
      lines: summary.lines,
    };
  }).sort((a, b) => b.commission - a.commission);
  const totals = {
    sales: rows.reduce((sum, row) => sum + row.sales, 0),
    commission: rows.reduce((sum, row) => sum + row.commission, 0),
    bonus: rows.reduce((sum, row) => sum + row.bonus, 0),
    visitors: rows.length,
    withTarget: rows.filter(row => row.targetAmount != null).length,
  };
  return { periodKey, periodLabel: periodLabel(periodKey), rows, totals, ratePct: averageRate(totals.sales, totals.commission) };
}

/** Grade coverage: which products are graded 0 / normal / ungraded, and what that costs. */
export function buildGradeCoverage(ds: DemoDataset, periodKey: string = currentPeriodKey()) {
  const lines = buildCommissionLines(ds, { periodKey });
  const byProduct = new Map<string, { productId: string; name: string; category: string; brand: string; sales: number; ratePct: number; source: string; level: number; commission: number }>();
  for (const line of lines) {
    const product = ds.products.find(item => item.id === line.productId);
    if (!product) continue;
    const previous = byProduct.get(product.id);
    const level = line.gradeId ? (line.source.startsWith("گرید کالا") ? 3 : line.source.startsWith("گرید برند") ? 2 : 1) : 0;
    if (previous) { previous.sales += line.net; previous.commission += line.commission; }
    else byProduct.set(product.id, { productId: product.id, name: product.name, category: product.category, brand: product.brand, sales: line.net, ratePct: line.ratePct, source: line.source, level, commission: line.commission });
  }
  const sold = [...byProduct.values()];
  const gradedProducts = new Set((ds.commissionGrades ?? []).filter(grade => grade.active && grade.scope === "product").map(grade => grade.target));
  const campaigns = (ds.commissionGrades ?? []).filter(grade => grade.active);
  return {
    periodKey,
    // Three disjoint buckets, so the UI can show them side by side without double counting.
    zeroRated: sold.filter(row => row.level > 0 && row.ratePct === 0),
    baseRated: sold.filter(row => row.level === 0),
    graded: sold.filter(row => row.level > 0 && row.ratePct > 0),
    unsold: ds.products.filter(product => !byProduct.has(product.id) && !gradedProducts.has(product.id)).map(product => ({ productId: product.id, name: product.name, category: product.category, brand: product.brand })),
    grades: campaigns,
  };
}

/** Targets for a shop: how much this customer bought in the period vs. its target. */
export function buildCustomerTargets(ds: DemoDataset, periodKey: string, customerIds?: string[]) {
  const bounds = periodBounds(periodKey);
  const targets = (ds.salesTargets ?? []).filter(target => target.ownerType === "customer" && target.periodKey === periodKey);
  const allowed = customerIds ? new Set(customerIds) : null;
  return targets
    .filter(target => !allowed || allowed.has(target.ownerId))
    .map(target => {
      const customer = ds.customers.find(item => item.id === target.ownerId);
      const orders = ds.orders.filter(order =>
        order.customerId === target.ownerId
        && CONFIRMED_SALE_STATUSES.includes(order.status)
        && confirmedPeriodOf(order) === bounds.fromKey.slice(0, 7));
      const sales = orders.reduce((sum, order) => sum + order.total, 0);
      return {
        target, customerName: customer?.name ?? "—",
        assignedVisitorId: customer?.assignedVisitorId ?? null,
        sales, achievedPct: target.amount > 0 ? Number(((sales / target.amount) * 100).toFixed(1)) : null,
        remaining: Math.max(0, target.amount - sales), orders: orders.length,
      };
    })
    .sort((a, b) => (b.achievedPct ?? 0) - (a.achievedPct ?? 0));
}

/** Small helper used by the admin form: label of a grade target. */
export function gradeTargetLabel(ds: Pick<DemoDataset, "products" | "customers">, grade: Pick<CommissionGrade, "scope" | "target">): string {
  if (grade.scope === "product") return ds.products.find(product => product.id === grade.target)?.name ?? grade.target;
  return grade.target;
}

/** Which customers belong to a visitor (for the "shop targets" view). */
export const customersOfVisitor = (ds: DemoDataset, visitorId: string): Customer[] =>
  ds.customers.filter(customer => customer.assignedVisitorId === visitorId);

export type { SalesTarget };
