import { requireAuth, sessionCanView } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { z } from "zod";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";
import type { Promotion, PromotionKind } from "@/lib/types";

// Promotions: list (any role) + create (settings.manage only — GM).
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  // Order entry needs the promotion catalog to attach gifts, so «orders» view also
  // grants read-only access here — the «promotions» feature controls the screen itself.
  if (!sessionCanView(auth.session, "promotions") && !sessionCanView(auth.session, "orders")) {
    return fail(403, "FORBIDDEN", "دسترسی این بخش توسط مدیر سامانه بسته شده است");
  }
  const ds = demoStore.data;
  // Enrich with resolved product names for UI display
  const productName = (id?: string | null) => ds.products.find(p => p.id === id)?.name ?? null;
  const customerId = req.nextUrl.searchParams.get("customer_id");
  const data = ds.promotions.map(p => ({
    ...p,
    usageCount: ds.orders.reduce((n, order) => n + (order.gifts ?? []).filter(g => g.promotionId === p.id).length, 0),
    customerUsageCount: customerId ? ds.orders.filter(order => order.customerId === customerId).reduce((n, order) => n + (order.gifts ?? []).filter(g => g.promotionId === p.id).length, 0) : 0,
    giftProductName: productName(p.giftProductId),
    triggerProductName: productName(p.productId),
  }));
  return ok(data);
});

const tierSchema = z.object({ minQty: z.number().positive().nullable().optional(), minValue: z.number().positive().nullable().optional(), giftQty: z.number().int().positive() });
const promoSchema = z.object({
  name: z.string().min(2), description: z.string().default(""),
  kind: z.enum(["buy_x_get_y", "buy_value_get_gift", "category_gift", "brand_gift"]),
  priority: z.number().int().min(0).max(1000).default(10), active: z.boolean().default(true),
  startsAt: z.string().nullable().optional(), endsAt: z.string().nullable().optional(),
  productId: z.string().nullable().optional(), category: z.string().nullable().optional(), brand: z.string().nullable().optional(),
  buyQty: z.number().positive().nullable().optional(), minValue: z.number().positive().nullable().optional(),
  tiers: z.array(tierSchema).max(8).nullable().optional(), stackable: z.boolean().optional(),
  usageLimitTotal: z.number().int().positive().nullable().optional(),
  usageLimitPerCustomer: z.number().int().positive().nullable().optional(),
  customerIds: z.array(z.string()).max(200).nullable().optional(),
  territoryIds: z.array(z.string()).max(50).nullable().optional(),
  visitorIds: z.array(z.string()).max(100).nullable().optional(),
  giftProductId: z.string().min(1), giftQty: z.number().int().positive().max(500),
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, promoSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  if ([d.startsAt, d.endsAt].some(v => v && !Number.isFinite(Date.parse(v)))) return fail(422, "INVALID_DATE", "تاریخ پروموشن نامعتبر است");
  // kind-specific trigger requirements
  const need: Record<PromotionKind, string | null> = {
    buy_x_get_y: d.productId ? null : "برای «خرید X عدد» انتخاب کالای محرک الزامی است",
    buy_value_get_gift: (d.minValue || (d.tiers?.some(t => t.minValue))) ? null : "برای «هدیه بر اساس مبلغ»، آستانهٔ مبلغ یا ردهٔ ارزشی الزامی است",
    category_gift: d.category ? null : "برای «هدیه بر اساس رده» انتخاب رده الزامی است",
    brand_gift: d.brand ? null : "برای «هدیه بر اساس برند» انتخاب برند الزامی است",
  };
  const errMsg = need[d.kind];
  if (errMsg) return fail(422, "PROMOTION_TRIGGER_REQUIRED", errMsg);
  if (d.kind !== "buy_value_get_gift" && !(d.buyQty || d.tiers?.some(t => t.minQty))) {
    return fail(422, "PROMOTION_TRIGGER_REQUIRED", "برای قوانین تعدادمحور، تعداد محرک (یا ردهٔ تعداد) الزامی است");
  }
  const gift = demoStore.data.products.find(p => p.id === d.giftProductId);
  if (!gift) return fail(422, "GIFT_PRODUCT_NOT_FOUND", `کالای هدیه یافت نشد: ${d.giftProductId}`);
  if (d.productId && !demoStore.data.products.some(p => p.id === d.productId)) return fail(422, "PRODUCT_NOT_FOUND", `کالای محرک یافت نشد: ${d.productId}`);
  const startsAt = d.startsAt ? new Date(d.startsAt).toISOString() : null;
  const endsAt = d.endsAt ? new Date(d.endsAt).toISOString() : null;
  if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) return fail(422, "PROMOTION_WINDOW_INVALID", "تاریخ پایان باید بعد از شروع باشد");
  const createdPromo = demoStore.mutate(ds => {
    const p: Promotion = {
      id: `promo-${Date.now().toString(36)}`, name: d.name, description: d.description, kind: d.kind,
      priority: d.priority, active: d.active, startsAt, endsAt,
      productId: d.productId ?? null, category: d.category ?? null, brand: d.brand ?? null,
      buyQty: d.buyQty ?? null, minValue: d.minValue ?? null,
      tiers: d.tiers ?? null, stackable: d.stackable ?? true,
      usageLimitTotal: d.usageLimitTotal ?? null, usageLimitPerCustomer: d.usageLimitPerCustomer ?? null,
      customerIds: d.customerIds ?? null, territoryIds: d.territoryIds ?? null, visitorIds: d.visitorIds ?? null,
      giftProductId: d.giftProductId, giftQty: d.giftQty,
    };
    ds.promotions.push(p);
    return p;
  });
  return created(createdPromo);
});
