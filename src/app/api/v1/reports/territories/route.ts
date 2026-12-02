import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (_req: NextRequest) => {
  const ds = demoStore.data;
  const territories = ds.territories.map(t => {
    const customers = ds.customers.filter(c => c.territoryId === t.id);
    const orders = ds.orders.filter(o => customers.some(c => c.id === o.customerId) && o.status !== "cancelled" && o.status !== "rejected");
    const visits = ds.visits.filter(v => customers.some(c => c.id === v.customerId));
    const completed = visits.filter(v => v.status === "completed").length;
    const located = customers.filter(c => c.lat != null).length;
    return {
      id: t.id, name: t.name, color: t.color, status: t.status,
      customers: customers.length, locatedCustomers: located,
      coveragePct: customers.length ? Math.round((located / customers.length) * 100) : 0,
      orders: orders.length, sales: orders.reduce((s, o) => s + o.total, 0),
      visits: visits.length, completedVisits: completed,
      visitCompletionRate: visits.length ? Math.round((completed / visits.length) * 100) : 0,
    };
  }).sort((a, b) => b.sales - a.sales);
  return ok({ territories });
});
