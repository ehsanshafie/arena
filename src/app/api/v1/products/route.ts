import { requireAuth, productsViewGate } from "@/lib/server-auth";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { productsManageGate } from "@/lib/server-auth";
import { createProductSchema, normalizeProductSku } from "@/lib/products";
import type { Product } from "@/lib/types";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = productsViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const l = listQuery(ds.products as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (p, sp) => {
      const category = sp.get("category"); if (category && p.category !== category) return false;
      const brand = sp.get("brand"); if (brand && p.brand !== brand) return false;
      return true;
    },
    searchFields: ["name", "sku", "category", "brand"],
    sortDefault: "name", perPageDefault: 50,
  });
  return ok(l.items, apiMeta(l));
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = productsManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, createProductSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;

  const result = demoStore.mutate(ds => {
    if (ds.products.some(product => normalizeProductSku(product.sku) === d.sku)) return { duplicate: true as const };
    const product: Product = {
      id: `prod-${randomUUID()}`,
      sku: d.sku,
      name: d.name,
      category: d.category,
      unit: d.unit,
      price: d.price,
      stock: d.stock,
      brand: d.brand,
      ...(d.wholesalePrice == null ? {} : { wholesalePrice: d.wholesalePrice }),
      ...(d.keyAccountPrice == null ? {} : { keyAccountPrice: d.keyAccountPrice }),
    };
    ds.products.push(product);
    return { duplicate: false as const, product };
  });

  if (result.duplicate) return fail(409, "SKU_TAKEN", `کد کالای «${d.sku}» قبلاً ثبت شده است`);
  return created(result.product);
});
