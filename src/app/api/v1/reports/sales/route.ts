import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/server-auth";
import { scopeReportData, isConfirmedSale } from "@/lib/report-scope";
import { tehranDateKey } from "@/lib/attendance";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "reports.view"); if ("response" in auth) return auth.response;
  const sp = req.nextUrl.searchParams;
  const days = Math.min(90, Math.max(7, Number(sp.get("days") ?? "30") || 30));
  const ds = scopeReportData(demoStore.data,auth.session);
  const now = new Date();
  const from = new Date(now.getTime() - days * 86400000);
  const inRange = (isoS: string) => new Date(isoS) >= from && new Date(isoS) <= now;
  const orders = ds.orders.filter(o => inRange(o.createdAt) && isConfirmedSale(o));

  const byDay: Record<string, number> = {};
  const byProduct: Record<string, { revenue: number; qty: number }> = {};
  for (const o of orders) {
    const d = tehranDateKey(new Date(o.createdAt));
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

  const completedVisits = ds.visits.filter(v => v.status === "completed" && inRange(v.plannedAt));
  const confirmedAll = ds.orders.filter(o => isConfirmedSale(o) && Date.parse(o.createdAt) <= now.getTime());
  const converted = completedVisits.filter(v => confirmedAll.some(o => o.visitId === v.id || o.id === v.orderId)).length;
  const conversion = {
    visitConversionRate: completedVisits.length ? Math.round(converted / completedVisits.length * 100) : null,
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
