import { documentScope } from "@/lib/document-scope";
import { requireAuth } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { canPlanCustomer } from "@/lib/visit-planning";
import { routesManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const r = ds.routes.find(r => r.id === id);
  if (!r || !scope.allowedOwner(r.visitorId)) return notFound("مسیر");
  const stops = r.stops.filter(s => scope.customer(ds.customers.find(c => c.id === s.customerId))).map(s => ({ ...s, customer: ds.customers.find(c => c.id === s.customerId) ?? null }));
  return ok({ ...r, stops, visitor: ds.users.find(u => u.id === r.visitorId) ?? null });
});

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  visitorId: z.string().optional(),
  date: z.string().optional(),
  status: z.enum(["planned","assigned","in_progress","completed","cancelled"]).optional(),
  stopCustomerIds: z.array(z.string()).optional(),
  distanceKm: z.number().min(0).optional(),
  durationMin: z.number().min(0).optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = routesManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const existing = demoStore.data.routes.find(r => r.id === id);
  if (!existing) return notFound("مسیر");
  if (parsed.data.visitorId || parsed.data.stopCustomerIds) {
    const visitor = demoStore.data.users.find(u => u.id === (parsed.data.visitorId ?? existing.visitorId) && u.role === "visitor");
    if (!visitor) return fail(404, "VISITOR_NOT_FOUND", "ویزیتور یافت نشد");
    const ids = parsed.data.stopCustomerIds ?? existing.stops.map(stop => stop.customerId);
    for (const customerId of ids) {
      const customer = demoStore.data.customers.find(c => c.id === customerId);
      if (!customer) return fail(404, "CUSTOMER_NOT_FOUND", "مشتری مقصد یافت نشد");
      if (!canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", "دسترسی برنامه‌ریزی برای یکی از مقصدها وجود ندارد");
    }
  }
  const updated = demoStore.mutate(ds => {
    const r = ds.routes.find(r => r.id === id);
    if (!r) return null;
    const { stopCustomerIds, ...rest } = parsed.data;
    Object.assign(r, rest);
    if (stopCustomerIds) r.stops = stopCustomerIds.map((customerId, i) => ({ customerId, sequence: i + 1, etaMinutes: (i + 1) * 45 }));
    return r;
  });
  return updated ? ok(updated) : notFound("مسیر");
});
