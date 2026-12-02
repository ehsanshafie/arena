import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const v = ds.visits.find(v => v.id === id);
  if (!v) return notFound("ویزیت");
  return ok({
    ...v,
    visitor: ds.users.find(u => u.id === v.visitorId) ?? null,
    customer: ds.customers.find(c => c.id === v.customerId) ?? null,
    order: ds.orders.find(o => o.id === v.orderId) ?? null,
  });
});

const patchSchema = z.object({
  status: z.enum(["planned","assigned","in_progress","completed","missed","cancelled","rescheduled"]).optional(),
  plannedAt: z.string().optional(),
  purpose: z.string().optional(),
  result: z.string().nullable().optional(),
  notes: z.string().optional(),
  followUpRequired: z.boolean().optional(),
  visitorId: z.string().optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const v = ds.visits.find(v => v.id === id);
    if (!v) return null;
    const d = parsed.data;
    if (d.status === "in_progress" && !v.startedAt) {
      v.startedAt = new Date().toISOString();
      const c = ds.customers.find(c => c.id === v.customerId);
      if (c?.lat != null) v.checkIn = { lat: c.lat, lng: c.lng ?? 0 };
    }
    if (d.status === "completed" && !v.completedAt) {
      v.completedAt = new Date().toISOString();
      const c = ds.customers.find(c => c.id === v.customerId);
      if (c?.lat != null) { v.checkOut = { lat: c.lat, lng: c.lng ?? 0 }; c.lastVisitAt = v.completedAt; }
      ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "visit.completed", message: "ویزیت با موفقیت تکمیل شد", visitorId: v.visitorId, customerId: v.customerId, createdAt: v.completedAt, demo: true });
    }
    Object.assign(v, { ...d, plannedAt: d.plannedAt ? new Date(d.plannedAt).toISOString() : v.plannedAt });
    return v;
  });
  return updated ? ok(updated) : notFound("ویزیت");
});
