import { NextRequest } from "next/server";
import { ok, withErrors, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const PATCH = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const updated = demoStore.mutate(ds => {
    const o = ds.orders.find(o => o.id === id);
    if (!o) return null;
    o.status = "approved"; o.approvedAt = new Date().toISOString(); o.rejectedReason = null;
    const c = ds.customers.find(c => c.id === o.customerId);
    if (c) c.totalPurchases += o.total;
    ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "order.approved", message: `سفارش ${o.code} تأیید شد`, visitorId: o.visitorId, customerId: o.customerId, createdAt: o.approvedAt, demo: true });
    return o;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
