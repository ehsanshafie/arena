import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { routesManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const r = ds.routes.find(r => r.id === id);
  if (!r) return notFound("مسیر");
  const stops = r.stops.map(s => ({ ...s, customer: ds.customers.find(c => c.id === s.customerId) ?? null }));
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
