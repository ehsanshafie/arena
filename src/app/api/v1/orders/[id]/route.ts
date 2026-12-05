import { documentScope } from "@/lib/document-scope";
// Order detail and guarded lifecycle transitions. Financial totals and inventory remain server-owned.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { canPlanCustomer } from "@/lib/visit-planning";
import { demoStore } from "@/infrastructure/mock/store";
import { hasPermission, isManager, requireAuth, ordersViewGate, sessionCanEdit } from "@/lib/server-auth";
import { appendOrderStatusHistory, canTransitionOrder, CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import {
  canIssueFromWarehouse, canMarkDelivered, computeSettlement, quotationDaysLeft, validateShipment,
} from "@/lib/order-fulfilment";
import type { Order, OrderStatus, PaymentDocument, ShippingMethod } from "@/lib/types";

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
  const actorName = (userId?: string | null) => (userId ? ds.users.find(user => user.id === userId)?.name ?? userId : null);
  return ok({
    ...order,
    items, gifts,
    customer: ds.customers.find(customer => customer.id === order.customerId) ?? null,
    visitor: ds.users.find(user => user.id === order.visitorId) ?? null,
    visit: ds.visits.find(visit => visit.id === order.visitId) ?? null,
    // derived, read-only views so the client never re-implements the maths
    settlement: computeSettlement(order),
    quotationDaysLeft: quotationDaysLeft(order.quotation),
    accountingApprovedByName: actorName(order.accountingApprovedBy),
    warehouseApprovedByName: actorName(order.warehouseApprovedBy),
    shippedByName: actorName(order.shipment?.shippedBy),
    payments: (order.payments ?? []).map(document => ({ ...document, registeredByName: actorName(document.registeredBy), verifiedByName: actorName(document.verifiedBy) })),
  });
});

const shippingMethodSchema = z.enum(["van", "pickup", "courier", "freight", "customer_pickup", "other"]);
const paymentSchema = z.object({
  kind: z.enum(["receipt", "deposit", "cheque"]),
  amount: z.number().int().min(1),
  receivedAt: z.string().min(8).optional(),
  dueDate: z.string().min(8).nullable().optional(),
  reference: z.string().max(120).nullable().optional(),
  notes: z.string().max(300).optional(),
});

const patchSchema = z.object({
  status: z.enum([
    "pending_approval", "processing", "shipped", "completed", "cancelled",
    "accounting_approved", "warehouse_approved",
  ]).optional(),
  /** desk notes (accounting / warehouse refusal reasons, dispatch notes) */
  note: z.string().max(500).optional(),
  shipment: z.object({
    method: shippingMethodSchema,
    carrier: z.string().max(120).optional(),
    destination: z.string().max(300).optional(),
    vehiclePlate: z.string().max(30).nullable().optional(),
    trackingNo: z.string().max(60).nullable().optional(),
    driverPhone: z.string().max(20).nullable().optional(),
    cost: z.number().min(0).nullable().optional(),
    notes: z.string().max(300).optional(),
    dispatchTime: z.string().max(5).nullable().optional(),
  }).optional(),
  /** mark an in-transit order as delivered, with who signed for it */
  delivery: z.object({ deliveredTo: z.string().max(120).optional(), deliveredAt: z.string().optional() }).optional(),
  /** register a money document (receipt / deposit / cheque) */
  payment: paymentSchema.optional(),
  /** verify a previously registered cheque/transfer */
  verifyPayment: z.object({ id: z.string().min(1), status: z.enum(["cleared", "bounced"]), note: z.string().max(300).optional() }).optional(),
  /** quotation mode: lock prices for N days */
  quotation: z.object({ days: z.number().int().min(1).max(90) }).optional(),
});
type PatchInput = z.infer<typeof patchSchema>;

const activityTypeFor: Partial<Record<OrderStatus, "order.processing" | "order.completed" | "order.cancelled" | "order.approved">> = {
  processing: "order.processing", completed: "order.completed", cancelled: "order.cancelled",
};
const statusMessage: Record<string, string> = {
  pending_approval: "برای تأیید ارسال شد",
  accounting_approved: "حسابداری سفارش را تأیید کرد",
  warehouse_approved: "انبار موجودی را صادر کرد",
  processing: "آماده‌سازی سفارش شروع شد",
  shipped: "سفارش ارسال شد",
  completed: "تحویل سفارش به مشتری ثبت شد",
  cancelled: "سفارش لغو شد",
};

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const input: PatchInput = parsed.data;

  const ds = demoStore.data;
  const current = ds.orders.find(order => order.id === id);
  if (!current) return notFound("سفارش");
  if (!documentScope(demoStore.data, session).visit(current)) return notFound("سفارش");
  if (session.role === "visitor") {
    const visitor = ds.users.find(u => u.id === session.userId && u.role === "visitor");
    const customer = ds.customers.find(c => c.id === current.customerId);
    if (!visitor || !customer || !canPlanCustomer(visitor, customer)) return notFound("سفارش");
  }

  const actor = { id: session.userId, name: session.name };
  const nextStatus = input.status;
  const isOwner = current.visitorId === session.userId;
  const elevated = isManager(session.role) || session.role === "operations_manager";

  if (nextStatus) {
    if (!canTransitionOrder(current.status, nextStatus)) {
      return fail(409, "INVALID_TRANSITION", `تغییر وضعیت از «${current.status}» به «${nextStatus}» مجاز نیست`);
    }
    if (nextStatus === "cancelled") {
      if (!isOwner && !elevated) return fail(403, "FORBIDDEN", "فقط ثبت‌کننده یا مدیر مجاز به لغو سفارش است");
    } else if (nextStatus === "pending_approval") {
      if (!isOwner && !isManager(session.role)) return fail(403, "FORBIDDEN", "ارسال سفارش برای تأیید فقط توسط ثبت‌کننده یا مدیر انجام می‌شود");
    } else if (nextStatus === "accounting_approved") {
      if (!sessionCanEdit(session, "order_accounting")) return fail(403, "FORBIDDEN", "تأیید حسابداری به سطح دسترسی «حسابداری سفارش» نیاز دارد");
    } else if (nextStatus === "warehouse_approved") {
      if (!sessionCanEdit(session, "order_fulfill")) return fail(403, "FORBIDDEN", "صدور کالا از انبار مجاز نیست");
      if (!canIssueFromWarehouse(current)) return fail(409, "ACCOUNTING_REQUIRED", "تا زمانی که حسابداری سفارش را تأیید نکند، انبار مجاز به صدور کالا نیست");
    } else if (nextStatus === "completed") {
      if (!hasPermission(session.role, "orders.fulfill")) return fail(403, "FORBIDDEN", "نقش شما مجاز به ثبت تحویل سفارش نیست");
      if (current.status === "shipped") {
        const verdict = canMarkDelivered(current);
        if (!verdict.ok) return fail(409, "SETTLEMENT_REQUIRED", verdict.reason ?? "تسویهٔ سفارش تکمیل نشده است");
      }
    } else if (nextStatus === "processing" || nextStatus === "shipped") {
      if (!hasPermission(session.role, "orders.fulfill")) return fail(403, "FORBIDDEN", "نقش شما مجاز به تکمیل عملیات تحویل سفارش نیست");
    }
  }

  // Shipping needs a complete instruction; validate before touching stock.
  if (nextStatus === "shipped") {
    const shipment = input.shipment;
    if (!shipment) return fail(422, "SHIPMENT_REQUIRED", "برای ثبت ارسال، اطلاعات حمل (روش، مقصد، راننده/پیک) الزامی است");
    const problem = validateShipment({
      method: shipment.method as ShippingMethod,
      carrier: shipment.carrier,
      destination: shipment.destination,
      vehiclePlate: shipment.vehiclePlate,
      trackingNo: shipment.trackingNo,
      cost: shipment.cost,
      dispatchTime: shipment.dispatchTime,
    });
    if (problem) return fail(422, "SHIPMENT_INVALID", problem);
  }

  // Payments can be registered any time after the order exists; the money must be positive.
  if (input.payment && input.payment.kind === "cheque" && !input.payment.dueDate) {
    return fail(422, "CHEQUE_DUE_DATE_REQUIRED", "برای چک، تاریخ سررسید الزامی است");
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
    let touched = false;

    // ── payments / documents ──
    if (input.payment) {
      const document: PaymentDocument = {
        id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: input.payment.kind,
        amount: input.payment.amount,
        receivedAt: input.payment.receivedAt ?? changedAt,
        dueDate: input.payment.dueDate ?? null,
        reference: input.payment.reference?.trim() || null,
        notes: input.payment.notes?.trim() ?? "",
        // cash received in hand is already cleared; cheques and deposits wait for verification
        status: input.payment.kind === "receipt" ? "cleared" : "pending",
        registeredBy: session.userId,
        registeredAt: changedAt,
        verifiedBy: input.payment.kind === "receipt" ? session.userId : null,
        verifiedAt: input.payment.kind === "receipt" ? changedAt : null,
      };
      order.payments = [...(order.payments ?? []), document];
      touched = true;
      ds2.activities.unshift({
        id: `act-${Date.now().toString(36)}`, type: "order.processing",
        message: `سند ${document.kind === "cheque" ? "چک" : document.kind === "deposit" ? "واریز" : "دریافت"} به مبلغ ${document.amount.toLocaleString("en-US")} ریال برای سفارش ${order.code} ثبت شد — ${session.name}`,
        visitorId: order.visitorId, customerId: order.customerId, createdAt: changedAt, demo: true,
      });
    }

    if (input.verifyPayment) {
      const document = (order.payments ?? []).find(candidate => candidate.id === input.verifyPayment!.id);
      if (!document) return null;
      document.status = input.verifyPayment.status;
      document.verifiedBy = session.userId;
      document.verifiedAt = changedAt;
      if (input.verifyPayment.note) document.notes = `${document.notes ? `${document.notes} · ` : ""}${input.verifyPayment.note}`;
      touched = true;
      if (document.status === "bounced") {
        ds2.activities.unshift({
          id: `act-${Date.now().toString(36)}`, type: "order.processing",
          message: `چک سفارش ${order.code} برگشت خورد — ${session.name}`,
          visitorId: order.visitorId, customerId: order.customerId, createdAt: changedAt, demo: true,
        });
      }
    }

    // ── quotation hold ──
    if (input.quotation) {
      order.quotation = {
        days: input.quotation.days,
        expiresAt: new Date(new Date(changedAt).getTime() + input.quotation.days * 86_400_000).toISOString(),
        createdBy: session.userId,
        createdAt: changedAt,
        note: input.note?.trim() || "",
      };
      order.isQuotation = true;
      touched = true;
    }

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
    if (nextStatus === "cancelled" && CONFIRMED_SALE_STATUSES.includes(fromStatus)) {
      const customer = ds2.customers.find(candidate => candidate.id === order.customerId);
      if (customer) customer.totalPurchases = Math.max(0, customer.totalPurchases - order.total);
    }

    // ── desk stamps ──
    if (nextStatus === "accounting_approved") {
      order.accountingApprovedAt = changedAt;
      order.accountingApprovedBy = session.userId;
      order.accountingNote = input.note?.trim() || null;
    }
    if (nextStatus === "warehouse_approved") {
      order.warehouseApprovedAt = changedAt;
      order.warehouseApprovedBy = session.userId;
      order.warehouseNote = input.note?.trim() || null;
    }

    // ── shipment ──
    if (nextStatus === "shipped" && input.shipment) {
      order.shipment = {
        method: input.shipment.method as ShippingMethod,
        carrier: input.shipment.carrier?.trim() ?? "",
        destination: input.shipment.destination?.trim() ?? "",
        vehiclePlate: input.shipment.vehiclePlate?.trim() || null,
        trackingNo: input.shipment.trackingNo?.trim() || null,
        driverPhone: input.shipment.driverPhone?.trim() || null,
        cost: input.shipment.cost ?? null,
        notes: input.shipment.notes?.trim() ?? "",
        dispatchTime: input.shipment.dispatchTime ?? null,
        shippedAt: changedAt,
        deliveredAt: null,
        deliveredTo: null,
        shippedBy: session.userId,
        updatedAt: changedAt,
      };
    }
    if (nextStatus === "completed" && order.shipment) {
      order.shipment.deliveredAt = input.delivery?.deliveredAt ?? changedAt;
      order.shipment.deliveredTo = input.delivery?.deliveredTo?.trim() || null;
      order.shipment.updatedAt = changedAt;
    }

    if (nextStatus) {
      order.statusHistory = appendOrderStatusHistory(order, nextStatus, actor, changedAt, input.note);
      order.status = nextStatus;
      const activityType = activityTypeFor[nextStatus];
      if (activityType) {
        ds2.activities.unshift({
          id: `act-${Date.now().toString(36)}`, type: activityType,
          message: `وضعیت سفارش ${order.code} به «${statusMessage[nextStatus] ?? nextStatus}» تغییر کرد — ${session.name}`,
          visitorId: order.visitorId, customerId: order.customerId, createdAt: changedAt, demo: true,
        });
      }
      if (nextStatus === "accounting_approved" || nextStatus === "warehouse_approved" || nextStatus === "shipped") {
        ds2.activities.unshift({
          id: `act-${Date.now().toString(36)}`, type: "order.processing",
          message: `سفارش ${order.code}: ${statusMessage[nextStatus]} — ${session.name}`,
          visitorId: order.visitorId, customerId: order.customerId, createdAt: changedAt, demo: true,
        });
      }
    }
    if (!touched && !nextStatus) return order;
    return order;
  });
  return updated ? ok(updated) : notFound("سفارش");
});

/** Re-exported for tests: the pure settlement rule the route enforces on delivery. */
export type { Order };
