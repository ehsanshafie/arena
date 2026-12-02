import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";

const schema = z.object({ reason: z.string().min(3, "دلیل رد سفارش الزامی است") });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requirePermission(req, "orders.approve");
  if ("response" in auth) return auth.response;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const current = demoStore.data.orders.find(o => o.id === id);
  if (!current) return notFound("سفارش");
  if (current.status === "cancelled" || current.status === "rejected") return fail(409, "INVALID_TRANSITION", "سفارش قبلاً لغو/رد شده است");
  const updated = demoStore.mutate(ds => {
    const o = ds.orders.find(o => o.id === id);
    if (!o) return null;
    // release committed stock on rejection
    if (o.stockCommitted) {
      for (const it of o.items) { const p = ds.products.find(p => p.id === it.productId); if (p) p.stock += it.qty; }
      for (const g of o.gifts ?? []) { const p = ds.products.find(p => p.id === g.productId); if (p) p.stock += g.qty; }
      o.stockCommitted = false;
    }
    o.status = "rejected"; o.rejectedReason = parsed.data.reason;
    return o;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
