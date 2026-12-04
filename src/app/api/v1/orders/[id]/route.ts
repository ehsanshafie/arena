import { documentScope } from "@/lib/document-scope";
// Order detail and guarded lifecycle transitions. Financial totals and inventory remain server-owned.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { canPlanCustomer } from "@/lib/visit-planning";
import { demoStore } from "@/infrastructure/mock/store";
import { hasPermission, isManager, requireAuth, ordersViewGate } from "@/lib/server-auth";
import { appendOrderStatusHistory, canTransitionOrder } from "@/lib/order-workflow";
import type { OrderStatus } from "@/lib/types";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const viewGate = ordersViewGate(req); if (viewGate) return viewGate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const order = ds.orders.find(candidate => candidate.id === id || candidate.code === id);
  if (!order) return notFound("سفارش");
  if (!documentScope(ds, auth.session).visit(order)) return notFound("سفارش");
  const items = order.items.map(item => ({ ...item, product: ds.products.find(product => product.id === item.productId) ?? null }));
  const gifts = (order.gifts ?? []).map(gift => ({ ...gift, product: ds.products.find(product => product.id === gift.productId) ?? null, promotionExists: !!gift.promotionId && ds.promotions.some(p => p.id === gift.promotionId) }));
  return ok({
    ...order, items, gifts,
    customer: ds.customers.find(customer => customer.id === order.customerId) ?? null,
    visitor: ds.users.find(user => user.id === order.visitorId) ?? null,
    visit: ds.visits.find(visit => visit.id === order.visitId) ?? null,
  });
});

const patchSchema = z.object({ status: z.enum(["pending_approval", "processing", "completed", "cancelled"]) });
const activityTypeFor: Partial<Record<OrderStatus, "order.processing" | "order.completed" | "order.cancelled">> = {
  processing: "order.processing", completed: "order.completed", cancelled: "order.cancelled",
};

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const nextStatus = parsed.data.status;

  const ds = demoStore.data;
  const current = ds.orders.find(order => order.id === id);
  if (!current) return notFound("سفارش");
  if (!documentScope(demoStore.data, session).visit(current)) return notFound("سفارش");
  if (session.role === "visitor") {
    const visitor = ds.users.find(u => u.id === session.userId && u.role === "visitor");
    const customer = ds.customers.find(c => c.id === current.customerId);
    if (!visitor || !customer || !canPlanCustomer(visitor, customer)) return notFound("سفارش");
  }
  if (!canTransitionOrder(current.status, nextStatus)) {
    return fail(409, "INVALID_TRANSITION", `تغییر وضعیت از «${current.status}» به «${nextStatus}» مجاز نیست`);
  }

  const isOwner = current.visitorId === session.userId;
  const elevated = isManager(session.role) || session.role === "operations_manager";
  if (nextStatus === "cancelled") {
    if (!isOwner && !elevated) return fail(403, "FORBIDDEN", "فقط ثبت‌کننده یا مدیر مجاز به لغو سفارش است");
  } else if (nextStatus === "pending_approval") {
    if (!isOwner && !isManager(session.role)) return fail(403, "FORBIDDEN", "ارسال سفارش برای تأیید فقط توسط ثبت‌کننده یا مدیر انجام می‌شود");
  } else if (nextStatus === "processing" || nextStatus === "completed") {
    if (!hasPermission(session.role, "orders.fulfill")) return fail(403, "FORBIDDEN", "نقش شما مجاز به تکمیل عملیات تحویل سفارش نیست");
  }

  // Draft submission can reserve stock. Validate the complete quantity per product first.
  const committing = nextStatus === "pending_approval" && !current.stockCommitted;
  if (committing) {
    const required = new Map<string, number>();
    for (const item of current.items) required.set(item.productId, (required.get(item.productId) ?? 0) + item.qty);
    for (const gift of current.gifts ?? []) required.set(gift.productId, (required.get(gift.productId) ?? 0) + gift.qty);
    for (const [productId, qty] of required) {
      const product = ds.products.find(candidate => candidate.id === productId);
      if (!product || product.stock < qty) {
        return fail(409, "INSUFFICIENT_STOCK", `موجودی «${product?.name ?? productId}» برای ارسال سفارش کافی نیست`, {
          productId, available: product?.stock ?? 0, requested: qty,
        });
      }
    }
  }

  const changedAt = new Date().toISOString();
  const updated = demoStore.mutate(ds2 => {
    const order = ds2.orders.find(candidate => candidate.id === id);
    if (!order) return null;
    const fromStatus = order.status;
    if (committing && !order.stockCommitted) {
      for (const item of order.items) { const product = ds2.products.find(candidate => candidate.id === item.productId)!; product.stock -= item.qty; }
      for (const gift of order.gifts ?? []) { const product = ds2.products.find(candidate => candidate.id === gift.productId)!; product.stock -= gift.qty; }
      order.stockCommitted = true;
    }
    if (nextStatus === "cancelled" && order.stockCommitted) {
      for (const item of order.items) { const product = ds2.products.find(candidate => candidate.id === item.productId); if (product) product.stock += item.qty; }
      for (const gift of order.gifts ?? []) { const product = ds2.products.find(candidate => candidate.id === gift.productId); if (product) product.stock += gift.qty; }
      order.stockCommitted = false;
    }
    if (nextStatus === "cancelled" && ["approved", "processing"].includes(fromStatus)) {
      const customer = ds2.customers.find(candidate => candidate.id === order.customerId);
      if (customer) customer.totalPurchases = Math.max(0, customer.totalPurchases - order.total);
    }
    order.statusHistory = appendOrderStatusHistory(order, nextStatus, { id: session.userId, name: session.name }, changedAt);
    order.status = nextStatus;
    const activityType = activityTypeFor[nextStatus];
    if (activityType) {
      ds2.activities.unshift({
        id: `act-${Date.now().toString(36)}`, type: activityType,
        message: `وضعیت سفارش ${order.code} به «${nextStatus === "processing" ? "در حال آماده‌سازی" : nextStatus === "completed" ? "تحویل‌شده" : "لغوشده"}» تغییر کرد — ${session.name}`,
        visitorId: order.visitorId, customerId: order.customerId, createdAt: changedAt, demo: true,
      });
    }
    return order;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
