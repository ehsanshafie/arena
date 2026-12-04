import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { computeDashboard, type RangeKey } from "@/infrastructure/mock/stats";
import { requireAuth } from "@/lib/server-auth";

const ALLOWED_RANGES = new Set<RangeKey>(["today", "yesterday", "7d", "30d"]);

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  if (auth.session.role === "visitor") return fail(403, "FORBIDDEN", "برای گزارش فروش مدیریتی دسترسی ندارید");
  const sp = req.nextUrl.searchParams;
  const requestedRange = sp.get("range") as RangeKey | null;
  const range = requestedRange && ALLOWED_RANGES.has(requestedRange) ? requestedRange : "30d";
  const d = computeDashboard(demoStore.data, { range, supervisorId: auth.session.role === "sales_supervisor" ? auth.session.userId : null });
  return ok({ salesByDay: d.salesByDay, visitsByDay: d.visitsByDay, territoryPerformance: d.territoryPerformance, topVisitors: d.topVisitors, orderStatusDist: d.orderStatusDist });
});
