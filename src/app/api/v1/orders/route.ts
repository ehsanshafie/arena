import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const ds = demoStore.data;
  const l = listQuery(ds.orders as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (o, sp) => {
      const st = sp.get("status"); if (st && o.status !== st) return false;
      const v = sp.get("visitor_id"); if (v && o.visitorId !== v) return false;
      const c = sp.get("customer_id"); if (c && o.customerId !== c) return false;
      return true;
    },
    searchFields: ["code", "notes"],
    sortDefault: "createdAt", perPageDefault: 20,
  });
  return ok(l.items, apiMeta(l));
});

const itemSchema = z.object({
  productId: z.string(), qty: z.number().positive(), unitPrice: z.number().nonnegative(),
  discountPct: z.number().min(0).max(100).default(0),
});
const giftSchema = z.object({
  productId: z.string(), qty: z.number().int().positive().max(500),
  reason: z.enum(["promotion", "manual"]).default("promotion"),
  promotionId: z.string().nullable().optional(),
  promotionName: z.string().nullable().optional(),
  manualReason: z.string().trim().max(200).nullable().optional(),
});
const createSchema = z.object({
  customerId: z.string(), visitorId: z.string(), visitId: z.string().nullable().optional(),
  items: z.array(itemSchema).min(1), notes: z.string().optional().default(""),
  asDraft: z.boolean().optional(),
  gifts: z.array(giftSchema).max(20).optional().default([]),
  paymentMethod: z.enum(["cash", "card", "transfer", "cheque", "credit", "other"]).optional().default("transfer"),
  /** idempotency key from the client — replays the original order on duplicate submit */
  clientRequestId: z.string().trim().min(8).max(80).optional(),
});
export const POST = withErrors(async (req: NextRequest) => {
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  if (!ds.customers.some(c => c.id === d.customerId)) return fail(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد");
  if (!ds.users.some(u => u.id === d.visitorId)) return fail(404, "VISITOR_NOT_FOUND", "ویزیتور یافت نشد");
  // Idempotency: same clientRequestId ⇒ return the original order instead of duplicating
  if (d.clientRequestId) {
    const existing = ds.orders.find(o => o.clientRequestId === d.clientRequestId);
    if (existing) return ok(existing, undefined, 200);
  }
  for (const g of d.gifts) {
    if (!ds.products.some(p => p.id === g.productId)) return fail(422, "GIFT_PRODUCT_NOT_FOUND", `کالای هدیه یافت نشد: ${g.productId}`);
    if (g.reason === "manual" && !(g.manualReason ?? "").trim()) return fail(422, "MANUAL_GIFT_REASON_REQUIRED", "برای هدیه دستی، ذکر دلیل الزامی است");
  }
  const order = demoStore.mutate(ds2 => {
    const seq = ds2.orders.length + 1;
    const total = Math.round(d.items.reduce((s, it) => s + it.qty * it.unitPrice * (1 - it.discountPct / 100), 0));
    const o = {
      id: `order-${Date.now().toString(36)}`, code: `CH-${String(10000 + seq).padStart(5, "0")}`,
      customerId: d.customerId, visitorId: d.visitorId, visitId: d.visitId ?? null,
      items: d.items, total, notes: d.notes,
      gifts: d.gifts.map(g => {
        const p = ds2.products.find(p => p.id === g.productId)!;
        return {
          productId: p.id, qty: g.qty, reason: g.reason,
          promotionId: g.promotionId ?? null, promotionName: g.promotionName ?? null,
          manualReason: g.manualReason ?? null,
          // authoritative gift valuation — recomputed server-side from product master
          unitPrice: p.price, totalValue: p.price * g.qty,
        };
      }),
      paymentMethod: d.paymentMethod,
      clientRequestId: d.clientRequestId ?? null,
      status: (d.asDraft ? "draft" : "pending_approval") as "draft" | "pending_approval",
      createdAt: new Date().toISOString(), approvedAt: null, rejectedReason: null,
    };
    ds2.orders.push(o);
    if (o.visitId) { const v = ds2.visits.find(v => v.id === o.visitId); if (v) v.orderId = o.id; }
    ds2.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "order.created", message: `سفارش ${o.code} ثبت شد`, visitorId: o.visitorId, customerId: o.customerId, createdAt: o.createdAt, demo: true });
    return o;
  });
  return created(order);
});
