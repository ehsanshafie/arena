import { requireAuth, productsViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { productsManageGate } from "@/lib/server-auth";
import { normalizeProductSku, updateProductSchema } from "@/lib/products";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = productsViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const product = demoStore.data.products.find(product => product.id === id);
  return product ? ok(product) : notFound("محصول");
});

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = productsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const parsed = await parseBody(req, updateProductSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;

  const result = demoStore.mutate(ds => {
    const product = ds.products.find(product => product.id === id);
    if (!product) return { kind: "missing" as const };
    if (d.sku && ds.products.some(other => other.id !== id && normalizeProductSku(other.sku) === d.sku)) {
      return { kind: "duplicate" as const, sku: d.sku };
    }

    if (d.sku !== undefined) product.sku = d.sku;
    if (d.name !== undefined) product.name = d.name;
    if (d.category !== undefined) product.category = d.category;
    if (d.unit !== undefined) product.unit = d.unit;
    if (d.price !== undefined) product.price = d.price;
    if (d.stock !== undefined) product.stock = d.stock;
    if (d.brand !== undefined) product.brand = d.brand;
    if ("wholesalePrice" in d) {
      if (d.wholesalePrice == null) delete product.wholesalePrice;
      else product.wholesalePrice = d.wholesalePrice;
    }
    if ("keyAccountPrice" in d) {
      if (d.keyAccountPrice == null) delete product.keyAccountPrice;
      else product.keyAccountPrice = d.keyAccountPrice;
    }
    return { kind: "updated" as const, product };
  });

  if (result.kind === "missing") return notFound("محصول");
  if (result.kind === "duplicate") return fail(409, "SKU_TAKEN", `کد کالای «${result.sku}» قبلاً ثبت شده است`);
  return ok(result.product);
});
