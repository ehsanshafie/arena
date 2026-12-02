import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const o = ds.orders.find(o => o.id === id || o.code === id);
  if (!o) return notFound("سفارش");
  const items = o.items.map(it => ({ ...it, product: ds.products.find(p => p.id === it.productId) ?? null }));
  const gifts = (o.gifts ?? []).map(g => ({ ...g, product: ds.products.find(p => p.id === g.productId) ?? null }));
  return ok({
    ...o, items, gifts,
    customer: ds.customers.find(c => c.id === o.customerId) ?? null,
    visitor: ds.users.find(u => u.id === o.visitorId) ?? null,
    visit: ds.visits.find(v => v.id === o.visitId) ?? null,
  });
});

const patchSchema = z.object({ status: z.enum(["draft","submitted","pending_approval","processing","completed","cancelled"]) });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const o = ds.orders.find(o => o.id === id);
    if (!o) return null;
    o.status = parsed.data.status;
    return o;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
