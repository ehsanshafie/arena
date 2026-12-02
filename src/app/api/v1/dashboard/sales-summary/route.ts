import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { computeDashboard, type RangeKey } from "@/infrastructure/mock/stats";

export const GET = withErrors(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const d = computeDashboard(demoStore.data, { range: (sp.get("range") as RangeKey) || "30d" });
  return ok({ salesByDay: d.salesByDay, visitsByDay: d.visitsByDay, territoryPerformance: d.territoryPerformance, topVisitors: d.topVisitors, orderStatusDist: d.orderStatusDist });
});
