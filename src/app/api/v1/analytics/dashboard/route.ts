import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth } from "@/lib/server-auth";
import { scopeReportData } from "@/lib/report-scope";
import { buildDashboard, filtersFromParams } from "@/lib/analytics-service";

/**
 * GET /api/v1/analytics/dashboard
 * Single payload for the management dashboard: totals, compare-to-previous,
 * time series + forecast, breakdowns, funnel, team, inventory, rhythm and insights.
 * Every filter (time / place / visitor / customer / product / brand / payment …) is
 * applied on the server to the inputs, not just to the rendered numbers.
 */
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  if (auth.session.role === "visitor") return fail(403, "FORBIDDEN", "داشبورد تحلیلی برای نقش ویزیتور ارائه نشده است");

  const supervisorId = auth.session.role === "sales_supervisor" ? auth.session.userId : null;
  const filter = filtersFromParams(req.nextUrl.searchParams, supervisorId);
  const ds = scopeReportData(demoStore.data, auth.session);
  return ok(buildDashboard(ds, filter));
});
