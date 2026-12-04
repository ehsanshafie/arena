import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { computeDashboard, type RangeKey } from "@/infrastructure/mock/stats";
import { requireAuth } from "@/lib/server-auth";

const ALLOWED_RANGES = new Set<RangeKey>(["today", "yesterday", "7d", "30d"]);

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  if (auth.session.role === "visitor") return fail(403, "FORBIDDEN", "برای اطلاعات مدیریتی دسترسی ندارید");

  const sp = req.nextUrl.searchParams;
  const requestedRange = sp.get("range") as RangeKey | null;
  const result = computeDashboard(demoStore.data, {
    range: requestedRange && ALLOWED_RANGES.has(requestedRange) ? requestedRange : "today",
    visitorId: sp.get("visitor_id"),
    territoryId: sp.get("territory_id"),
    supervisorId: auth.session.role === "sales_supervisor" ? auth.session.userId : sp.get("supervisor_id"),
  });
  // Hydrate recent entities for the dashboard widgets
  const ds = demoStore.data;
  return ok({
    ...result,
    recentOrders: ds.orders.filter(o => result.recentOrders.includes(o.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    recentCustomers: ds.customers.filter(c => result.recentCustomers.includes(c.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    latestActivities: result.latestActivities,
  });
});
