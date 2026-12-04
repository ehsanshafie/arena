import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { documentScope } from "@/lib/document-scope";
import { requireAuth, sessionCanEdit, sessionCanView } from "@/lib/server-auth";
import { ensureCatalogEntity, bumpUsage, groupMarketLines } from "@/lib/catalog";
import type { CustomerMarketLine } from "@/lib/types";

const lineSchema = z.object({
  id: z.string().max(60).optional(),
  /** existing catalog brand id — preferred */
  brandId: z.string().max(80).nullable().optional(),
  /** brand as typed (used when brandId is absent; the server resolves or creates it) */
  brandName: z.string().max(120).nullable().optional(),
  productId: z.string().max(80).nullable().optional(),
  productName: z.string().max(160).nullable().optional(),
  variant: z.string().max(60).nullable().optional(),
  monthlyQty: z.number().min(0).max(1_000_000).nullable().optional(),
  price: z.number().min(0).nullable().optional(),
  presence: z.number().int().min(1).max(5).nullable().optional(),
  note: z.string().max(300).optional(),
});

const bodySchema = z.object({
  /** full replacement of the basket: the UI sends the complete list (unlimited rows) */
  lines: z.array(lineSchema).max(500).optional(),
  /** append/merge a single line — fast path from the visit screen */
  addLine: lineSchema.optional(),
  /** remove one line by id */
  removeLineId: z.string().max(60).optional(),
});

/**
 * PATCH /api/v1/customers/[id]/market — the customer's «سبد برند و کالا».
 * Free text is allowed (a brand we never heard of is fine): the server resolves it to a
 * catalog entry, creating one when needed, so the market report always has a clean key.
 */
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanEdit(auth.session, "customer_market")) return fail(403, "FORBIDDEN", "ثبت سبد برند و کالا برای سطح دسترسی شما مجاز نیست");
  const { id } = await ctx.params;
  const parsed = await parseBody(req, bodySchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  const customer = ds.customers.find(row => row.id === id);
  if (!customer) return notFound("مشتری");
  const scope = documentScope(ds, auth.session);
  if (!scope.customer(customer)) return notFound("مشتری");

  type MarketResult = { ok: true; lines: CustomerMarketLine[]; groups: ReturnType<typeof groupMarketLines>; catalogSize: number } | { error: string };
  const result: MarketResult = demoStore.mutate<MarketResult>(store => {
    const target = store.customers.find(row => row.id === id)!;
    const now = new Date().toISOString();
    type LineInput = z.infer<typeof lineSchema>;
    const resolve = (line: LineInput): CustomerMarketLine | { error: string } => {
      const brandName = line.brandName?.trim() ?? "";
      let brandId = line.brandId ?? null;
      const brandEntity = brandId ? store.catalog.find(entity => entity.id === brandId && entity.kind === "brand") : undefined;
      if (!brandEntity && brandName) {
        const ensured = ensureCatalogEntity(store.catalog, { kind: "brand", name: brandName }, auth.session.userId);
        brandId = ensured.entity.id;
      } else if (brandEntity) {
        brandId = brandEntity.id;
      }
      if (!brandId) return { error: "برند هر ردیف الزامی است" };
      const brandKey: string = brandId;

      const productName = line.productName?.trim() ?? "";
      let productId = line.productId ?? null;
      const productEntity = productId ? store.catalog.find(entity => entity.id === productId && entity.kind === "product") : undefined;
      if (!productEntity && productName) {
        const ensured = ensureCatalogEntity(store.catalog, {
          kind: "product", name: productName,
          brand: store.catalog.find(entity => entity.id === brandKey)?.name ?? brandName,
          category: store.catalog.find(entity => entity.id === brandKey)?.category ?? null,
          unit: line.variant ?? null,
        }, auth.session.userId);
        productId = ensured.entity.id;
      } else if (productEntity) {
        productId = productEntity.id;
      } else {
        productId = null; // brand-only row is valid ("این برند را دارد")
      }

      const brand = store.catalog.find(entity => entity.id === brandKey)!;
      return {
        id: line.id?.trim() || `ml-${target.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        brandId: brandKey,
        brandName: brand.name,
        productId: productId ?? null,
        productName: productId ? (store.catalog.find(entity => entity.id === productId)?.name ?? productName) : "",
        variant: line.variant?.trim() || null,
        monthlyQty: line.monthlyQty ?? null,
        price: line.price ?? null,
        presence: line.presence ?? null,
        note: line.note?.trim() ?? "",
        updatedAt: now,
        updatedBy: auth.session.userId,
      };
    };

    let lines: CustomerMarketLine[];
    if (d.lines) {
      const resolved: CustomerMarketLine[] = [];
      for (const line of d.lines) {
        if (!line.brandId && !line.brandName?.trim()) continue;
        const next = resolve(line);
        if ("error" in next) return { error: next.error };
        if (!("id" in next)) continue;
        // de-duplicate identical (brand, product) rows server-side
        const twin = resolved.findIndex(row => row.brandId === next.brandId && (row.productId ?? row.productName) === (next.productId ?? next.productName));
        if (twin >= 0) resolved[twin] = { ...next, id: resolved[twin].id, monthlyQty: (next.monthlyQty ?? 0) + (resolved[twin].monthlyQty ?? 0) };
        else resolved.push(next);
      }
      lines = resolved;
    } else if (d.addLine) {
      const next = resolve(d.addLine);
      if ("error" in next) return { error: next.error };
      const existing = [...(target.marketLines ?? [])];
      const twin = existing.findIndex(row => row.brandId === next.brandId && (row.productId ?? row.productName) === (next.productId ?? next.productName));
      if (twin >= 0) existing[twin] = { ...next, id: existing[twin].id, monthlyQty: (next.monthlyQty ?? 0) + (existing[twin].monthlyQty ?? 0) };
      else existing.push(next);
      lines = existing;
    } else if (d.removeLineId) {
      lines = (target.marketLines ?? []).filter(row => row.id !== d.removeLineId);
    } else {
      lines = target.marketLines ?? [];
    }

    target.marketLines = lines;
    target.marketUpdatedAt = now;
    target.marketUpdatedBy = auth.session.userId;
    const touched: string[] = [];
    for (const row of lines) { if (row.brandId) touched.push(row.brandId); if (row.productId) touched.push(row.productId); }
    bumpUsage(store.catalog, touched);
    return { ok: true as const, lines, groups: groupMarketLines(lines), catalogSize: store.catalog.length };
  });

  if ("error" in result) return fail(422, "INVALID_LINE", result.error);
  return ok(result);
});

/** GET — the basket for the profile screen (view level is enough). */
export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanView(auth.session, "customer_market")) return fail(403, "FORBIDDEN", "دسترسی ندارید");
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const customer = ds.customers.find(row => row.id === id);
  if (!customer) return notFound("مشتری");
  const scope = documentScope(ds, auth.session);
  if (!scope.customer(customer)) return notFound("مشتری");
  const lines = customer.marketLines ?? [];
  return ok({
    lines,
    groups: groupMarketLines(lines),
    updatedAt: customer.marketUpdatedAt ?? null,
    updatedBy: customer.marketUpdatedBy ?? null,
    catalog: ds.catalog.filter(entity => lines.some(line => line.brandId === entity.id || line.productId === entity.id)),
  });
});
