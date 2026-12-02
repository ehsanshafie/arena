import { NextRequest } from "next/server";
import { ok, withErrors, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const ds = demoStore.data;
  const l = listQuery(ds.products as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (p, sp) => { const c = sp.get("category"); return c ? p.category === c : true; },
    searchFields: ["name", "sku", "category", "brand"],
    sortDefault: "name", perPageDefault: 50,
  });
  return ok(l.items, apiMeta(l));
});
