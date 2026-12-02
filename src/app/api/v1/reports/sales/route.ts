import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const days = Math.min(90, Math.max(7, Number(sp.get("days") ?? "30") || 30));
  const ds = demoStore.data;
  const now = new Date();
  const from = new Date(now); from.setDate(from.getDate() - days);
  const inRange = (isoS: string) => new Date(isoS) >= from;
  const orders = ds.orders.filter(o => inRange(o.createdAt) && o.status !== "cancelled" && o.status !== "rejected");

  const byDay: Record<string, number> = {};
  const byProduct: Record<string, { revenue: number; qty: number }> = {};
  for (const o of orders) {
    const d = o.createdAt.slice(0, 10);
    byDay[d] = (byDay[d] ?? 0) + o.total;
    for (const it of o.items) {
      const p = ds.products.find(p => p.id === it.productId);
      const key = p?.category ?? "سایر";
      const cur = byProduct[key] ?? { revenue: 0, qty: 0 };
      cur.revenue += it.qty * it.unitPrice * (1 - it.discountPct / 100); cur.qty += it.qty;
      byProduct[key] = cur;
    }
  }
  const productBreakdown = Object.entries(byProduct).map(([category, v]) => ({ category, revenue: Math.round(v.revenue), qty: v.qty })).sort((a, b) => b.revenue - a.revenue);

  const byVisitor = ds.users.filter(u => u.role === "visitor").map(v => {
    const vo = orders.filter(o => o.visitorId === v.id);
    return { visitorId: v.id, name: v.name, orders: vo.length, sales: vo.reduce((s, o) => s + o.total, 0) };
  }).sort((a, b) => b.sales - a.sales);

  const byCustomer = ds.customers.map(c => {
    const co = orders.filter(o => o.customerId === c.id);
    return { customerId: c.id, name: c.name, orders: co.length, sales: co.reduce((s, o) => s + o.total, 0) };
  }).filter(x => x.orders > 0).sort((a, b) => b.sales - a.sales).slice(0, 12);

  const conversion = {
    totalOrders: orders.length,
    avgOrderValue: orders.length ? Math.round(orders.reduce((s, o) => s + o.total, 0) / orders.length) : 0,
  };

  return ok({
    days,
    totalSales: orders.reduce((s, o) => s + o.total, 0),
    totalOrders: orders.length,
    byDay: Object.entries(byDay).map(([date, sales]) => ({ date, sales })).sort((a, b) => a.date.localeCompare(b.date)),
    byVisitor, byCustomer, productBreakdown, conversion,
  });
});
