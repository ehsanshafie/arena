// Report builder — pure aggregation over the demo dataset (deterministic, unit-tested).
// A metric × dimension cube with a time window. Not a general OLAP engine and never a
// substitute for server-side SQL in production — Laravel should compute these with GROUP BY.
import { tehranDateKey } from "@/lib/attendance";
import { isConfirmedSale } from "@/lib/report-scope";
import type { DemoDataset } from "./types";

export type ReportMetric = "sales" | "orders" | "avgOrderValue" | "items" | "visits" | "visitCompletionRate";
export type ReportDimension = "day" | "visitor" | "customer" | "territory" | "productCategory" | "brand" | "orderStatus" | "paymentMethod" | "priceTier";

export const REPORT_METRIC_LABELS: Record<ReportMetric, string> = {
  sales: "فروش (تومان)", orders: "تعداد سفارش", avgOrderValue: "میانگین مبلغ سفارش",
  items: "تعداد قلم", visits: "تعداد ویزیت", visitCompletionRate: "نرخ تکمیل ویزیت (٪)",
};
export const REPORT_DIMENSION_LABELS: Record<ReportDimension, string> = {
  day: "روز", visitor: "ویزیتور", customer: "مشتری", territory: "قلمرو",
  productCategory: "رده کالا", brand: "برند", orderStatus: "وضعیت سفارش",
  paymentMethod: "روش پرداخت", priceTier: "لیست قیمت مشتری",
};

export interface ReportRow { key: string; label: string; value: number; orders: number; }

const dayKey = (iso: string) => tehranDateKey(new Date(iso));

/** Aggregated custom report. `now` injectable for tests; window = trailing `days` days. */
export function buildCustomReport(
  ds: DemoDataset,
  opts: { metric: ReportMetric; dimension: ReportDimension; days: number },
  now: Date = new Date(),
): ReportRow[] {
  const since = new Date(now.getTime() - opts.days * 86_400_000);
  const inWindow = (iso: string) => Date.parse(iso) >= since.getTime() && Date.parse(iso) <= now.getTime();
  const { metric, dimension } = opts;

  if (metric === "visits" || metric === "visitCompletionRate") {
    const visits = ds.visits.filter(v => inWindow(v.plannedAt));
    const bucket = new Map<string, { label: string; total: number; done: number }>();
    const keyOf = (v: typeof visits[number]): [string, string] => {
      switch (dimension) {
        case "day": return [dayKey(v.plannedAt), dayKey(v.plannedAt)];
        case "visitor": { const u = ds.users.find(u => u.id === v.visitorId); return [v.visitorId, u?.name ?? v.visitorId]; }
        case "customer": { const c = ds.customers.find(c => c.id === v.customerId); return [v.customerId, c?.name ?? v.customerId]; }
        case "territory": {
          const c = ds.customers.find(c => c.id === v.customerId);
          const t = c?.territoryId ? ds.territories.find(t => t.id === c.territoryId) : null;
          return [t?.id ?? "none", t?.name ?? "بدون قلمرو"];
        }
        case "priceTier": { const c = ds.customers.find(c => c.id === v.customerId); return [c?.priceTier ?? "retail", c?.priceTier ?? "retail"]; }
        default: return ["all", "همه"]; // order-only dimensions degrade to a single bucket
      }
    };
    for (const v of visits) {
      const [k, label] = keyOf(v);
      const b = bucket.get(k) ?? { label, total: 0, done: 0 };
      b.total += 1;
      if (v.status === "completed") b.done += 1;
      bucket.set(k, b);
    }
    return [...bucket.entries()].map(([key, b]) => ({
      key, label: b.label, orders: b.total,
      value: metric === "visits" ? b.total : (b.total === 0 ? 0 : Math.round((b.done / b.total) * 100)),
    })).sort((a, b) => dimension === "day" ? a.key.localeCompare(b.key) : b.value - a.value);
  }

  const orders = ds.orders.filter(o => inWindow(o.createdAt) && (metric !== "sales" && metric !== "avgOrderValue" || isConfirmedSale(o)));
  const productById = new Map(ds.products.map(p => [p.id, p]));
  const customerById = new Map(ds.customers.map(c => [c.id, c]));

  // order-aware dimensions: one bucket per order, product dims bucket per (order × item-group) with distinct-order counting
  const isProductDim = dimension === "productCategory" || dimension === "brand";
  const buckets = new Map<string, { label: string; sales: number; items: number; orderIds: Set<string> }>();
  const touch = (k: string, label: string) => {
    const b = buckets.get(k) ?? { label, sales: 0, items: 0, orderIds: new Set<string>() };
    buckets.set(k, b);
    return b;
  };

  for (const o of orders) {
    if (!isProductDim) {
      let k = "all", label = "همه";
      switch (dimension) {
        case "day": k = label = dayKey(o.createdAt); break;
        case "visitor": { const u = ds.users.find(u => u.id === o.visitorId); k = o.visitorId; label = u?.name ?? o.visitorId; break; }
        case "customer": { const c = customerById.get(o.customerId); k = o.customerId; label = c?.name ?? o.customerId; break; }
        case "territory": {
          const c = customerById.get(o.customerId); const t = c?.territoryId ? ds.territories.find(t => t.id === c.territoryId) : null;
          k = t?.id ?? "none"; label = t?.name ?? "بدون قلمرو"; break;
        }
        case "orderStatus": k = label = o.status; break;
        case "paymentMethod": k = label = o.paymentMethod; break;
        case "priceTier": { const c = customerById.get(o.customerId); k = label = c?.priceTier ?? "retail"; break; }
      }
      const b = touch(k, label);
      b.sales += o.total;
      b.items += o.items.reduce((s, it) => s + it.qty, 0);
      b.orderIds.add(o.id);
    } else {
      for (const it of o.items) {
        const p = productById.get(it.productId);
        const k = dimension === "productCategory" ? (p?.category ?? "سایر") : (p?.brand ?? "سایر");
        const b = touch(k, k);
        b.sales += Math.round(it.qty * it.unitPrice * (1 - (it.discountPct ?? 0) / 100));
        b.items += it.qty;
        b.orderIds.add(o.id);
      }
    }
  }

  const rows: ReportRow[] = [...buckets.entries()].map(([key, b]) => ({
    key, label: b.label, orders: b.orderIds.size,
    value: metric === "sales" ? b.sales
      : metric === "orders" ? b.orderIds.size
      : metric === "avgOrderValue" ? (b.orderIds.size === 0 ? 0 : Math.round(b.sales / b.orderIds.size))
      : b.items,
  }));
  rows.sort((a, b) => dimension === "day" ? a.key.localeCompare(b.key) : b.value - a.value);
  return rows;
}
