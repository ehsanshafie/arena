import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { authGate, getSession } from "@/lib/server-auth";
import type { ReportTemplate } from "@/lib/types";

// Saved custom-report templates (demo persistence). Any authenticated user manages their own; deletion limited to owner or GM.
export const GET = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  return ok(demoStore.data.reportTemplates);
});

const schema = z.object({
  name: z.string().min(2).max(80),
  metric: z.enum(["sales", "orders", "avgOrderValue", "items", "visits", "visitCompletionRate"]),
  dimension: z.enum(["day", "visitor", "customer", "territory", "productCategory", "brand", "orderStatus", "paymentMethod", "priceTier"]),
  days: z.number().int().min(1).max(365),
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  const session = getSession(req);
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const t: ReportTemplate = {
    id: `rpt-${crypto.randomUUID()}`, ...d,
    createdAt: new Date().toISOString(), createdBy: session?.name ?? "نامشخص", demo: true,
  };
  demoStore.mutate(ds => { ds.reportTemplates.unshift(t); });
  return created(t);
});

export const DELETE = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  const session = getSession(req);
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!id) return fail(422, "ID_REQUIRED", "پارامتر id الزامی است");
  const target = demoStore.data.reportTemplates.find(t => t.id === id);
  if (!target) return fail(404, "TEMPLATE_NOT_FOUND", "الگو یافت نشد");
  const isOwner = session && target.createdBy === session.name;
  const isGm = session?.role === "general_manager";
  if (!isOwner && !isGm) return fail(403, "FORBIDDEN", "فقط سازندهٔ الگو یا مدیرعامل می‌تواند آن را حذف کند");
  demoStore.mutate(ds => { const i = ds.reportTemplates.findIndex(t => t.id === id); if (i >= 0) ds.reportTemplates.splice(i, 1); });
  return ok({ deleted: true });
});
