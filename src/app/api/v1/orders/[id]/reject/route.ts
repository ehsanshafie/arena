import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";
import { appendOrderStatusHistory, canTransitionOrder } from "@/lib/order-workflow";

const schema = z.object({ reason: z.string().trim().min(3, "دلیل رد سفارش الزامی است").max(500) });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requirePermission(req, "orders.approve");
  if ("response" in auth) return auth.response;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const current = demoStore.data.orders.find(order => order.id === id);
  if (!current || !documentScope(demoStore.data, auth.session).visit(current)) return notFound("سفارش");
  if (!canTransitionOrder(current.status, "rejected")) {
    return fail(409, "INVALID_TRANSITION", `سفارش با وضعیت «${current.status}» قابل رد نیست`);
  }

  const rejectedAt = new Date().toISOString();
  const updated = demoStore.mutate(ds => {
    const order = ds.orders.find(candidate => candidate.id === id);
    if (!order) return null;
    if (order.stockCommitted) {
      for (const item of order.items) { const product = ds.products.find(candidate => candidate.id === item.productId); if (product) product.stock += item.qty; }
      for (const gift of order.gifts ?? []) { const product = ds.products.find(candidate => candidate.id === gift.productId); if (product) product.stock += gift.qty; }
      order.stockCommitted = false;
    }
    order.statusHistory = appendOrderStatusHistory(order, "rejected", { id: auth.session.userId, name: auth.session.name }, rejectedAt, parsed.data.reason);
    order.status = "rejected";
    order.rejectedReason = parsed.data.reason;
    ds.activities.unshift({
      id: `act-${Date.now().toString(36)}`, type: "order.rejected",
      message: `سفارش ${order.code} توسط ${auth.session.name} رد شد: ${parsed.data.reason}`,
      visitorId: order.visitorId, customerId: order.customerId, createdAt: rejectedAt, demo: true,
    });
    return order;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
