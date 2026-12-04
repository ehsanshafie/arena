import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { ok, withErrors, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";
import { appendOrderStatusHistory, canTransitionOrder } from "@/lib/order-workflow";

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requirePermission(req, "orders.approve");
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const current = demoStore.data.orders.find(order => order.id === id);
  if (!current || !documentScope(demoStore.data, auth.session).visit(current)) return notFound("سفارش");
  if (!canTransitionOrder(current.status, "approved")) {
    return fail(409, "INVALID_TRANSITION", `سفارش با وضعیت «${current.status}» قابل تأیید نیست`);
  }

  if (!current.stockCommitted) {
    const required = new Map<string, number>();
    for (const item of current.items) required.set(item.productId, (required.get(item.productId) ?? 0) + item.qty);
    for (const gift of current.gifts ?? []) required.set(gift.productId, (required.get(gift.productId) ?? 0) + gift.qty);
    for (const [productId, qty] of required) {
      const product = demoStore.data.products.find(candidate => candidate.id === productId);
      if (!product || product.stock < qty) {
        return fail(409, "INSUFFICIENT_STOCK", `موجودی «${product?.name ?? productId}» برای تأیید سفارش کافی نیست`, {
          productId, available: product?.stock ?? 0, requested: qty,
        });
      }
    }
  }

  const approvedAt = new Date().toISOString();
  const updated = demoStore.mutate(ds => {
    const order = ds.orders.find(candidate => candidate.id === id);
    if (!order) return null;
    if (!order.stockCommitted) {
      for (const item of order.items) { const product = ds.products.find(candidate => candidate.id === item.productId)!; product.stock -= item.qty; }
      for (const gift of order.gifts ?? []) { const product = ds.products.find(candidate => candidate.id === gift.productId)!; product.stock -= gift.qty; }
      order.stockCommitted = true;
    }
    order.statusHistory = appendOrderStatusHistory(order, "approved", { id: session.userId, name: session.name }, approvedAt);
    order.status = "approved";
    order.approvedAt = approvedAt;
    order.rejectedReason = null;
    const customer = ds.customers.find(candidate => candidate.id === order.customerId);
    if (customer) customer.totalPurchases += order.total;
    ds.activities.unshift({
      id: `act-${Date.now().toString(36)}`, type: "order.approved",
      message: `سفارش ${order.code} توسط ${session.name} تأیید شد`,
      visitorId: order.visitorId, customerId: order.customerId, createdAt: approvedAt, demo: true,
    });
    return order;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
