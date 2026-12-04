import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";
import { scopeReportData } from "@/lib/report-scope";
import { buildCustomReport, REPORT_METRIC_LABELS, REPORT_DIMENSION_LABELS } from "@/lib/report-builder";

const schema = z.object({
  metric: z.enum(["sales", "orders", "avgOrderValue", "items", "visits", "visitCompletionRate"]),
  dimension: z.enum(["day", "visitor", "customer", "territory", "productCategory", "brand", "orderStatus", "paymentMethod", "priceTier"]),
  days: z.number().int().min(1).max(365).default(30),
});

export const POST = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "reports.view"); if ("response" in auth) return auth.response;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const { metric, dimension, days } = parsed.data;
  const rows = buildCustomReport(scopeReportData(demoStore.data,auth.session), { metric, dimension, days });
  return ok({ metric, dimension, days, metricLabel: REPORT_METRIC_LABELS[metric], dimensionLabel: REPORT_DIMENSION_LABELS[dimension], rows });
});
