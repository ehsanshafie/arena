import { NextRequest } from "next/server";
import { ok, withErrors, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requirePermission(req, "orders.approve");
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const current = demoStore.data.orders.find(o => o.id === id);
  if (!current) return notFound("سفارش");
  if (current.status === "cancelled" || current.status === "rejected") return fail(409, "INVALID_TRANSITION", "سفارش لغو/رد شده قابل تأیید نیست");
  const updated = demoStore.mutate(ds => {
    const o = ds.orders.find(o => o.id === id);
    if (!o) return null;
    // commit stock on approval if the order was created as a draft flow with no stock committed
    if (!o.stockCommitted) {
      for (const it of o.items) { const p = ds.products.find(p => p.id === it.productId); if (p) p.stock -= it.qty; }
      const giftQty = new Map<string, number>();
      for (const g of o.gifts ?? []) giftQty.set(g.productId, (giftQty.get(g.productId) ?? 0) + g.qty);
      for (const [productId, qty] of giftQty) { const p = ds.products.find(p => p.id === productId); if (p) p.stock -= qty; }
      o.stockCommitted = true;
    }
    o.status = "approved"; o.approvedAt = new Date().toISOString(); o.rejectedReason = null;
    const c = ds.customers.find(c => c.id === o.customerId);
    if (c) c.totalPurchases += o.total;
    ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "order.approved", message: `سفارش ${o.code} توسط ${session.name} تأیید شد`, visitorId: o.visitorId, customerId: o.customerId, createdAt: o.approvedAt, demo: true });
    return o;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
