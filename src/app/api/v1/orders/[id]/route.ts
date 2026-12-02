// Order detail: GET (read, enriches with product/customer) and PATCH (status transitions).
// PATCH is authorized: the creating visitor may cancel, managers may manage; stock is
// committed on submit/approve and released on cancel/reject.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, isManager } from "@/lib/server-auth";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const o = ds.orders.find(o => o.id === id || o.code === id);
  if (!o) return notFound("سفارش");
  const items = o.items.map(it => ({ ...it, product: ds.products.find(p => p.id === it.productId) ?? null }));
  const gifts = (o.gifts ?? []).map(g => ({ ...g, product: ds.products.find(p => p.id === g.productId) ?? null }));
  return ok({
    ...o, items, gifts,
    customer: ds.customers.find(c => c.id === o.customerId) ?? null,
    visitor: ds.users.find(u => u.id === o.visitorId) ?? null,
    visit: ds.visits.find(v => v.id === o.visitId) ?? null,
  });
});

const patchSchema = z.object({ status: z.enum(["draft", "submitted", "pending_approval", "processing", "completed", "cancelled"]) });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { session } = auth;

  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const nextStatus = parsed.data.status;

  // Pre-checks with the current snapshot (single-process demo; the mutate below applies atomically)
  const ds = demoStore.data;
  const current = ds.orders.find(o => o.id === id);
  if (!current) return notFound("سفارش");
  const isOwner = current.visitorId === session.userId;
  const elevated = isManager(session.role) || session.role === "operations_manager";
  if (!elevated && !isOwner) return fail(403, "FORBIDDEN", "فقط ثبت‌کنندهٔ سفارش یا مدیر/سرپرست می‌تواند وضعیت را تغییر دهد");
  if (!elevated && nextStatus !== "cancelled")
    return fail(403, "FORBIDDEN", "ویزیتور فقط می‌تواند سفارش خود را لغو کند");
  if (current.status === "cancelled" || current.status === "rejected")
    return fail(409, "INVALID_TRANSITION", "سفارش لغو/رد شده قابل تغییر نیست");
  if (current.status === "completed" && nextStatus !== "completed")
    return fail(409, "INVALID_TRANSITION", "سفارش تکمیل‌شده قابل تغییر نیست");

  // Pre-validate stock for draft→active commits (snapshot is fine: single process, fully synchronous below)
  const committing = (nextStatus === "submitted" || nextStatus === "pending_approval" || nextStatus === "processing" || nextStatus === "completed") && !current.stockCommitted;
  if (committing) {
    for (const it of current.items) {
      const p = ds.products.find(p => p.id === it.productId);
      if (!p || p.stock < it.qty) return fail(409, "INSUFFICIENT_STOCK", `موجودی «${p?.name ?? it.productId}» کافی نیست`, { productId: it.productId, available: p?.stock ?? 0 });
    }
    const giftQty = new Map<string, number>();
    for (const g of current.gifts ?? []) giftQty.set(g.productId, (giftQty.get(g.productId) ?? 0) + g.qty);
    for (const [productId, qty] of giftQty) {
      const p = ds.products.find(p => p.id === productId);
      if (!p || p.stock < qty) return fail(409, "GIFT_STOCK_INSUFFICIENT", `موجودی کالای هدیه «${p?.name ?? productId}» کافی نیست`, { productId, available: p?.stock ?? 0 });
    }
  }

  const updated = demoStore.mutate(ds2 => {
    const o = ds2.orders.find(o => o.id === id);
    if (!o) return null;
    // commit stock when leaving draft into an active state
    if (committing && !o.stockCommitted) {
      for (const it of o.items) { const p = ds2.products.find(p => p.id === it.productId)!; p.stock -= it.qty; }
      const giftQty = new Map<string, number>();
      for (const g of o.gifts ?? []) giftQty.set(g.productId, (giftQty.get(g.productId) ?? 0) + g.qty);
      for (const [productId, qty] of giftQty) { const p = ds2.products.find(p => p.id === productId)!; p.stock -= qty; }
      o.stockCommitted = true;
    }
    // release stock on cancel
    if (nextStatus === "cancelled" && o.stockCommitted) {
      for (const it of o.items) { const p = ds2.products.find(p => p.id === it.productId); if (p) p.stock += it.qty; }
      for (const g of o.gifts ?? []) { const p = ds2.products.find(p => p.id === g.productId); if (p) p.stock += g.qty; }
      o.stockCommitted = false;
    }
    o.status = nextStatus;
    return o;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
