import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth } from "@/lib/server-auth";
import { scopeReportData } from "@/lib/report-scope";
import { buildReports, filtersFromParams } from "@/lib/analytics-service";
import type { BreakdownDimension, MatrixColumnDimension } from "@/lib/analytics";

const DIMENSIONS = new Set<BreakdownDimension>([
  "visitor", "supervisor", "territory", "customer", "customerCategory", "priceTier", "customerTag",
  "product", "productCategory", "brand", "orderStatus", "paymentMethod", "visitPurpose", "visitResult", "hour", "weekday",
]);
const COLUMN_DIMENSIONS = new Set<MatrixColumnDimension>(["orderStatus", "paymentMethod", "priceTier"]);

/**
 * GET /api/v1/analytics/reports
 * Report workspace payload: pivot breakdown by any dimension, dimension × dimension
 * matrix, team scorecards, customer intelligence, product intelligence, retention and
 * Pareto concentration — all under the same filter object as the dashboard.
 */
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (auth.session.role === "visitor") return fail(403, "FORBIDDEN", "گزارش‌های تحلیلی برای نقش ویزیتور ارائه نشده است");
  const sp = req.nextUrl.searchParams;
  const requested = sp.get("dimension") as BreakdownDimension | null;
  const dimension: BreakdownDimension = requested && DIMENSIONS.has(requested) ? requested : "visitor";
  const requestedCol = sp.get("column_dimension") as MatrixColumnDimension | null;
  const columnDimension: MatrixColumnDimension = requestedCol && COLUMN_DIMENSIONS.has(requestedCol) ? requestedCol : "orderStatus";
  const supervisorId = auth.session.role === "sales_supervisor" ? auth.session.userId : null;
  const filter = filtersFromParams(sp, supervisorId);
  const ds = scopeReportData(demoStore.data, auth.session);
  return ok(buildReports(ds, filter, dimension, columnDimension));
});
