import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { computeDashboard, type RangeKey } from "@/infrastructure/mock/stats";

export const GET = withErrors(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const result = computeDashboard(demoStore.data, {
    range: (sp.get("range") as RangeKey) || "today",
    visitorId: sp.get("visitor_id"),
    territoryId: sp.get("territory_id"),
    supervisorId: sp.get("supervisor_id"),
  });
  // Hydrate recent entities for the dashboard widgets
  const ds = demoStore.data;
  return ok({
    ...result,
    recentOrders: ds.orders.filter(o => result.recentOrders.includes(o.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    recentCustomers: ds.customers.filter(c => result.recentCustomers.includes(c.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    latestActivities: [...ds.activities].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8),
  });
});
