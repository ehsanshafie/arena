import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { documentScope } from "@/lib/document-scope";
import { requireAuth, sessionCanView } from "@/lib/server-auth";
import {
  aggregateMarketBrands, aggregateMarketProducts, marketByTerritory, marketGaps, marketByVisitor, marketHeadline,
} from "@/lib/catalog";

/**
 * GET /api/v1/reports/market — the market view: which brands and goods the shops most carry,
 * where (territory), and what we are missing. Optional filters: territory_id, visitor_id, category.
 */
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanView(auth.session, "reports")) return fail(403, "FORBIDDEN", "دسترسی به گزارش‌های بازار ندارید");
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const params = req.nextUrl.searchParams;
  const territoryId = params.get("territory_id");
  const visitorId = params.get("visitor_id");
  const category = params.get("category");
  const limit = Math.min(200, Math.max(5, Number(params.get("limit") ?? 25) || 25));

  const scoped = ds.customers.filter(customer => scope.customer(customer));
  const filtered = scoped.filter(customer =>
    (!territoryId || customer.territoryId === territoryId) &&
    (!visitorId || customer.assignedVisitorId === visitorId));

  const territoryNames = Object.fromEntries(ds.territories.map(territory => [territory.id, territory.name]));
  const visitorNames = Object.fromEntries(ds.users.filter(user => user.role === "visitor").map(user => [user.id, user.name]));
  const input = { customers: filtered, catalog: ds.catalog, territoryNames, visitorNames };

  const byCategory = (row: { category: string | null }) => !category || row.category === category;
  const brands = aggregateMarketBrands(input).filter(byCategory);
  const products = aggregateMarketProducts(input).filter(byCategory);

  return ok({
    generatedAt: new Date().toISOString(),
    filters: { territoryId: territoryId ?? null, visitorId: visitorId ?? null, category: category ?? null },
    options: {
      territories: ds.territories.map(territory => ({ value: territory.id, label: territory.name })),
      visitors: ds.users.filter(user => user.role === "visitor").map(user => ({ value: user.id, label: user.name })),
      categories: [...new Set(ds.catalog.filter(entity => entity.kind === "category").map(entity => entity.name))].sort((a, b) => a.localeCompare(b, "fa")),
    },
    headline: marketHeadline(input),
    brands: brands.slice(0, limit),
    products: products.slice(0, limit),
    territories: marketByTerritory(input),
    visitors: marketByVisitor(input).slice(0, 20),
    gaps: marketGaps(input),
    catalogSize: ds.catalog.length,
    unseasoned: scoped.filter(customer => (customer.marketLines ?? []).length === 0).length,
  });
});
