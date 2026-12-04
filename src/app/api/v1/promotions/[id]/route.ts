// Single promotion management: edit / activate-deactivate / delete (settings.manage only).
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";
import type { Promotion } from "@/lib/types";

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional(),
  priority: z.number().int().min(0).max(1000).optional(),
  active: z.boolean().optional(),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
  buyQty: z.number().positive().nullable().optional(),
  minValue: z.number().positive().nullable().optional(),
  tiers: z.array(z.object({ minQty: z.number().positive().nullable().optional(), minValue: z.number().positive().nullable().optional(), giftQty: z.number().int().positive() })).max(8).nullable().optional(),
  stackable: z.boolean().optional(),
  usageLimitTotal: z.number().int().positive().nullable().optional(),
  usageLimitPerCustomer: z.number().int().positive().nullable().optional(),
  customerIds: z.array(z.string()).max(200).nullable().optional(),
  territoryIds: z.array(z.string()).max(50).nullable().optional(),
  visitorIds: z.array(z.string()).max(100).nullable().optional(),
  giftProductId: z.string().min(1).optional(),
  giftQty: z.number().int().positive().max(500).optional(),
});

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const updated = demoStore.mutate(ds => {
    const p = ds.promotions.find(p => p.id === id);
    if (!p) return null;
    if (d.giftProductId && !ds.products.some(pr => pr.id === d.giftProductId)) return "GIFT_PRODUCT_NOT_FOUND" as const;
    const startsAt = d.startsAt === undefined ? p.startsAt : d.startsAt ? new Date(d.startsAt).toISOString() : null;
    const endsAt = d.endsAt === undefined ? p.endsAt : d.endsAt ? new Date(d.endsAt).toISOString() : null;
    if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) return "PROMOTION_WINDOW_INVALID" as const;
    Object.assign(p, { ...d, startsAt, endsAt });
    return p as Promotion;
  });
  if (updated === null) return notFound("پروموشن");
  if (updated === "GIFT_PRODUCT_NOT_FOUND") return fail(422, "GIFT_PRODUCT_NOT_FOUND", "کالای هدیه یافت نشد");
  if (updated === "PROMOTION_WINDOW_INVALID") return fail(422, "PROMOTION_WINDOW_INVALID", "تاریخ پایان باید بعد از شروع باشد");
  return ok(updated);
});

export const DELETE = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  // Deactivate-by-default semantics: refuse delete if the promo was used in any order gift; deactivate instead.
  const ds = demoStore.data;
  const used = ds.orders.some(o => (o.gifts ?? []).some(g => g.promotionId === id));
  if (used) {
    demoStore.mutate(ds2 => { const p = ds2.promotions.find(p => p.id === id); if (p) p.active = false; });
    return ok({ deactivated: true, reason: "پروموشن در سفارش‌ها استفاده شده و به‌جای حذف، غیرفعال شد" });
  }
  const removed = demoStore.mutate(ds2 => {
    const i = ds2.promotions.findIndex(p => p.id === id);
    if (i < 0) return false;
    ds2.promotions.splice(i, 1);
    return true;
  });
  if (!removed) return notFound("پروموشن");
  return ok({ deleted: true });
});
