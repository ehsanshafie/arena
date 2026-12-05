import { documentScope } from "@/lib/document-scope";
// Authoritative order creation. The server is the ONLY source of truth for:
// product prices (catalog), totals (integer Rial math), discount permission limits,
// stock availability, credit restrictions, gift eligibility (re-evaluated promotions),
// visitor identity (visitors can only submit for themselves) and idempotency.
// The client's numbers are treated as a preview and are discarded/recomputed here.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, fail } from "@/lib/api-helpers";
import { canPlanCustomer } from "@/lib/visit-planning";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, requirePermission, isManager, ordersViewGate } from "@/lib/server-auth";
import { computeOrderTotals, checkDiscountPermission } from "@/lib/order-math";
import { evaluatePromotions, type PromoCartLine } from "@/lib/promotions";
import { resolveUnitPrice } from "@/lib/pricing";
import type { Product, PriceTier } from "@/lib/types";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = ordersViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const visible = ds.orders.filter(v => scope.visit(v));
  const l = listQuery(visible as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (o, sp) => {
      const st = sp.get("status"); if (st && o.status !== st) return false;
      const v = sp.get("visitor_id"); if (v && o.visitorId !== v) return false;
      const c = sp.get("customer_id"); if (c && o.customerId !== c) return false;
      return true;
    },
    searchFields: ["code", "notes"],
    sortDefault: "createdAt", perPageDefault: 20,
  });
  // List payload: the status timeline (the heaviest field) belongs to the detail screen
  // only; lists get everything they render (status, settlement inputs, shipment, quotation).
  const listItems = l.items.map(row => {
    const { statusHistory: _history, ...rest } = row as Record<string, unknown> & { statusHistory?: unknown };
    return rest;
  });
  return ok(listItems, apiMeta(l));
});

const itemSchema = z.object({
  productId: z.string().min(1),
  qty: z.number().positive().finite(),
  // accepted for backwards compatibility ONLY as a client preview — ALWAYS recomputed server-side
  unitPrice: z.number().nonnegative().optional(),
  discountPct: z.number().min(0).max(100).default(0),
});
const giftSchema = z.object({
  productId: z.string().min(1), qty: z.number().int().positive().max(500),
  reason: z.enum(["promotion", "manual"]).default("promotion"),
  promotionId: z.string().nullable().optional(),
  promotionName: z.string().nullable().optional(), // ignored — server re-derives from the promotion record
  manualReason: z.string().trim().max(200).nullable().optional(),
});
const createSchema = z.object({
  customerId: z.string().min(1),
  visitorId: z.string().min(1).optional(), // managers may pass on behalf; visitors are forced to self
  visitId: z.string().nullable().optional(),
  items: z.array(itemSchema).min(1).max(100),
  notes: z.string().max(2000).optional().default(""),
  asDraft: z.boolean().optional(),
  /** quotation mode: hold price/stock for N days (the order is created as a pre-invoice) */
  quotationDays: z.number().int().min(1).max(90).optional(),
  gifts: z.array(giftSchema).max(20).optional().default([]),
  paymentMethod: z.enum(["cash", "card", "transfer", "cheque", "credit", "other"]).optional().default("transfer"),
  /** idempotency key from the client — replays the original order on duplicate submit */
  clientRequestId: z.string().trim().min(8).max(80).optional(),
});

export const POST = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "orders.create");
  if ("response" in auth) return auth.response;
  const { session } = auth;

  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;

  // ── Identity: a visitor can only submit orders for themselves (others need manager roles) ──
  const visitorId = session.role === "visitor" ? session.userId : (d.visitorId ?? session.userId);
  const visitor = ds.users.find(u => u.id === visitorId);
  if (!visitor || !documentScope(ds, session).allowedOwner(visitorId)) return fail(404, "VISITOR_NOT_FOUND", "ویزیتور یافت نشد");

  const customer = ds.customers.find(c => c.id === d.customerId);
  if (!customer || !documentScope(ds, session).customer(customer)) return fail(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد");
  if (session.role === "visitor" && !canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", "برای ثبت سفارش این مشتری دسترسی ندارید");

  // ── Idempotency: same clientRequestId ⇒ return the original order instead of duplicating ──
  if (d.clientRequestId) {
    const existing = ds.orders.find(o => o.clientRequestId === d.clientRequestId);
    if (existing) return documentScope(ds, session).visit(existing) ? ok(existing, undefined, 200) : fail(409, "REQUEST_ID_CONFLICT", "شناسهٔ درخواست قبلاً استفاده شده است");
  }

  if (d.visitId) {
    const visit = ds.visits.find(v => v.id === d.visitId);
    if (!visit || visit.customerId !== customer.id || visit.visitorId !== visitorId)
      return fail(422, "VISIT_MISMATCH", "ویزیت انتخاب‌شده با مشتری و ویزیتور سفارش مطابقت ندارد");
    if (visit.orderId) return fail(409, "VISIT_HAS_ORDER", "برای این ویزیت قبلاً سفارش ثبت شده است؛ سفارش موجود را مشاهده کنید");
  }

  // ── Resolve products from the authoritative catalog — client prices are discarded ──
  const productById = new Map(ds.products.map(p => [p.id, p] as const));
  const pricedItems: { productId: string; qty: number; unitPrice: number; discountPct: number; product: Product }[] = [];
  const priceTier: PriceTier = customer.priceTier ?? "retail";
  for (const it of d.items) {
    const p = productById.get(it.productId);
    if (!p) return fail(422, "PRODUCT_NOT_FOUND", `کالا یافت نشد: ${it.productId}`, { productId: it.productId });
    pricedItems.push({ productId: p.id, qty: it.qty, unitPrice: resolveUnitPrice(p, priceTier), discountPct: it.discountPct, product: p });
  }

  // ── Discount permission limits (server-enforced) ──
  const disc = checkDiscountPermission(pricedItems.map(i => ({ productId: i.productId, qty: i.qty, unitPrice: i.unitPrice, discountPct: i.discountPct })), session.role);
  if (!disc.ok) {
    return fail(403, "DISCOUNT_LIMIT_EXCEEDED", `حداکثر تخفیف مجاز برای نقش شما ${disc.maxPct}٪ است`, { maxDiscountPct: disc.maxPct, offending: disc.offending });
  }

  // Validate aggregate quantity, including repeated product lines.
  const paidQtyByProduct = new Map<string, number>();
  for (const it of pricedItems) paidQtyByProduct.set(it.productId, (paidQtyByProduct.get(it.productId) ?? 0) + it.qty);
  for (const [productId, qty] of paidQtyByProduct) {
    const product = productById.get(productId)!;
    if (qty > product.stock) return fail(409, "INSUFFICIENT_STOCK", `موجودی «${product.name}» کافی نیست (موجودی: ${product.stock})`, { productId, available: product.stock, requested: qty });
  }

  // ── Authoritative totals (integer Rials, catalog prices) ──
  const totals = computeOrderTotals(pricedItems.map(i => ({ productId: i.productId, qty: i.qty, unitPrice: i.unitPrice, discountPct: i.discountPct })));

  // ── Re-evaluate promotions server-side and validate every claimed gift ──
  const cartLines: PromoCartLine[] = pricedItems.map(i => ({ productId: i.productId, category: i.product.category, brand: i.product.brand, qty: i.qty, unitPrice: i.unitPrice }));
  const promoMap = new Map(ds.promotions.map(p => [p.id, p] as const));
  const usageByPromotionId = new Map<string, number>();
  const customerUsageByPromotionId = new Map<string, number>();
  for (const o of ds.orders) {
    for (const g of o.gifts ?? []) {
      if (!g.promotionId) continue;
      usageByPromotionId.set(g.promotionId, (usageByPromotionId.get(g.promotionId) ?? 0) + 1);
      if (o.customerId === d.customerId) customerUsageByPromotionId.set(g.promotionId, (customerUsageByPromotionId.get(g.promotionId) ?? 0) + 1);
    }
  }
  const evaluation = evaluatePromotions(cartLines, ds.promotions, productById, new Date(), {
    customerId: d.customerId, territoryId: customer.territoryId, visitorId,
    usageByPromotionId, customerUsageByPromotionId,
  });
  const appliedById = new Map(evaluation.applied.map(a => [a.promotion.id, a] as const));
  const skippedById = new Map(evaluation.skipped.map(s => [s.promotion.id, s] as const));
  const skipExplain = new Map(evaluation.hints.map(h => [h.promotion.id, h.explanation] as const));

  const resolvedGifts: { productId: string; qty: number; reason: "promotion" | "manual"; promotionId: string | null; promotionName: string | null; manualReason: string | null; approvedById: string | null; unitPrice: number; totalValue: number }[] = [];
  for (const g of d.gifts) {
    const gp = productById.get(g.productId);
    if (!gp) return fail(422, "GIFT_PRODUCT_NOT_FOUND", `کالای هدیه یافت نشد: ${g.productId}`, { productId: g.productId });
    if (g.reason === "manual") {
      if (!isManager(session.role)) return fail(403, "MANUAL_GIFT_FORBIDDEN", "هدیه دستی فقط برای مدیرعامل یا سرپرست فروش مجاز است");
      const reason = (g.manualReason ?? "").trim();
      if (!reason) return fail(422, "MANUAL_GIFT_REASON_REQUIRED", "برای هدیه دستی، ذکر دلیل الزامی است");
      if (g.qty > gp.stock) return fail(409, "GIFT_STOCK_INSUFFICIENT", `موجودی کالای هدیه «${gp.name}» کافی نیست`, { productId: gp.id, available: gp.stock });
      resolvedGifts.push({ productId: gp.id, qty: g.qty, reason: "manual", promotionId: null, promotionName: null, manualReason: reason, approvedById: session.userId, unitPrice: gp.price, totalValue: gp.price * g.qty });
      continue;
    }
    // promotion gift — must correspond to a promotion the server itself applied
    const claimedPromoId = g.promotionId;
    if (!claimedPromoId) return fail(422, "GIFT_PROMOTION_REQUIRED", "برای هدیه پروموشنی، promotionId الزامی است");
    const claimed = promoMap.get(claimedPromoId);
    if (!claimed) return fail(422, "GIFT_PROMOTION_NOT_FOUND", `پروموشن یافت نشد: ${claimedPromoId}`);
    const appliedGift = appliedById.get(claimedPromoId);
    if (appliedGift) {
      if (appliedGift.giftProductId !== g.productId) {
        return fail(422, "GIFT_NOT_ELIGIBLE", "کالای هدیه با محصول هدیهٔ این پروموشن مطابقت ندارد", { promotionId: claimedPromoId, expectedGiftProductId: appliedGift.giftProductId });
      }
      if (g.qty > appliedGift.giftQty) {
        return fail(422, "GIFT_QTY_EXCEEDED", `حداکثر ${appliedGift.giftQty} عدد از این هدیه قابل اعطاست`, { promotionId: claimedPromoId, maxQty: appliedGift.giftQty });
      }
      resolvedGifts.push({ productId: gp.id, qty: g.qty, reason: "promotion", promotionId: claimed.id, promotionName: claimed.name, manualReason: null, approvedById: null, unitPrice: gp.price, totalValue: gp.price * g.qty });
      continue;
    }
    // not applied — explain why, using the engine's own reason
    const skipped = skippedById.get(claimedPromoId);
    const hint = skipExplain.get(claimedPromoId);
    const explanation = skipped?.explanation ?? hint ?? "شرایط پروموشن برای این سبد برقرار نیست";
    return fail(422, "GIFT_NOT_ELIGIBLE", `هدیهٔ «${claimed.name}» مجاز نیست: ${explanation}`, { promotionId: claimedPromoId, reason: skipped?.reason ?? "below_threshold" });
  }

  // gift stock check (aggregate per product across all gifts)
  const giftQtyByProduct = new Map<string, number>();
  for (const g of resolvedGifts) giftQtyByProduct.set(g.productId, (giftQtyByProduct.get(g.productId) ?? 0) + g.qty);
  for (const [productId, qty] of giftQtyByProduct) {
    const gp = productById.get(productId)!;
    if (qty + (paidQtyByProduct.get(productId) ?? 0) > gp.stock) return fail(409, "GIFT_STOCK_INSUFFICIENT", `موجودی کالای هدیه «${gp.name}» برای مجموع هدایا کافی نیست`, { productId, available: gp.stock, requested: qty });
  }

  // ── Credit restriction — managers may override (recorded), visitors may not ──
  const isDraft = d.asDraft === true;
  const availableCredit = Math.max(0, customer.creditLimit - customer.outstandingBalance);
  const overLimit = totals.total > availableCredit;
  let creditOverride = false;
  if (overLimit && !isDraft) {
    if (isManager(session.role)) {
      creditOverride = true;
    } else {
      return fail(409, "CREDIT_LIMIT_EXCEEDED", `مبلغ سفارش از سقف اعتبار قابل‌استفادهٔ مشتری بیشتر است`, {
        availableCredit, outstandingBalance: customer.outstandingBalance, creditLimit: customer.creditLimit,
        payableTotal: totals.total, hint: "مدیرعامل یا سرپرست فروش می‌تواند این سفارش را ثبت کند",
      });
    }
  }

  // ── Persist (stock committed atomically with the order) ──
  let order;
  try {
    order = demoStore.mutate(ds2 => {
      const seq = ds2.orders.length + 1;
      const stockCommitted = !isDraft;
      if (stockCommitted) {
        for (const it of pricedItems) {
          const p = ds2.products.find(p => p.id === it.productId)!;
          p.stock -= it.qty;
        }
        for (const [productId, qty] of giftQtyByProduct) {
          const p = ds2.products.find(p => p.id === productId)!;
          p.stock -= qty;
        }
      }
      const createdAt = new Date().toISOString();
      const initialStatus = isDraft ? "draft" as const : "pending_approval" as const;
      const quotation = d.quotationDays
        ? { days: d.quotationDays, expiresAt: new Date(Date.now() + d.quotationDays * 86_400_000).toISOString(), createdBy: session.userId, createdAt: new Date().toISOString(), note: "پیش‌فاکتور: قیمت تا پایان مهلت معتبر است" }
        : null;
      const o = {
        id: `order-${Date.now().toString(36)}`, code: `CH-${String(10000 + seq).padStart(5, "0")}`,
        customerId: d.customerId, visitorId, visitId: d.visitId ?? null,
        items: pricedItems.map(({ product: _p, ...rest }) => rest), total: totals.total, notes: d.notes,
        gifts: resolvedGifts,
        paymentMethod: d.paymentMethod,
        clientRequestId: d.clientRequestId ?? null,
        stockCommitted,
        status: initialStatus,
        statusHistory: [{ status: initialStatus, at: createdAt, userId: session.userId, userName: session.name, note: quotation ? `پیش‌فاکتور با مهلت ${d.quotationDays} روز` : null }],
        createdAt, approvedAt: null, rejectedReason: null,
        quotation,
        isQuotation: !!quotation,
        payments: [], shipment: null,
      };
      ds2.orders.push(o);
      if (o.visitId) { const v = ds2.visits.find(v => v.id === o.visitId); if (v) v.orderId = o.id; }
      const manualGifts = resolvedGifts.filter(g => g.reason === "manual");
      const auditParts = [`سفارش ${o.code} ثبت شد`];
      if (manualGifts.length) auditParts.push(`هدیه دستی: ${manualGifts.map(g => `${g.qty}×${g.productId} (دلیل: ${g.manualReason})`).join("، ")} — تأیید: ${session.name}`);
      if (creditOverride) auditParts.push(`با وجود اتمام سقف اعتبار ثبت شد (تأیید: ${session.name})`);
      ds2.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "order.created", message: auditParts.join(" · "), visitorId: o.visitorId, customerId: o.customerId, createdAt: o.createdAt, demo: true });
      return o;
    });
  } catch (err) {
    return fail(500, "PERSIST_FAILED", err instanceof Error ? err.message : "ذخیرهٔ سفارش با خطا مواجه شد؛ سفارش ثبت نشد");
  }
  return created(order);
});
