import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, sessionCanEdit, sessionCanView } from "@/lib/server-auth";
import { bestCatalogMatch, ensureCatalogEntity, matchCatalog, normalizeName } from "@/lib/catalog";
import type { CatalogEntity, CatalogKind } from "@/lib/types";

const KINDS: CatalogKind[] = ["brand", "product", "category"];

/**
 * GET /api/v1/catalog?kind=brand&q=پارس
 * The type-ahead endpoint: returns ranked suggestions (exact → prefix → tokens → typo) so a
 * visitor never creates a duplicate brand. `create=1` tells the UI that "new" is the only option.
 */
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanView(auth.session, "customer_market")) return fail(403, "FORBIDDEN", "دسترسی به کاتالوگ بازار ندارید");
  const ds = demoStore.data;
  const kindParam = req.nextUrl.searchParams.get("kind");
  const kind = kindParam && KINDS.includes(kindParam as CatalogKind) ? (kindParam as CatalogKind) : undefined;
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const limit = Math.min(50, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 8) || 8));

  if (!q) {
    const items = (kind ? ds.catalog.filter(entity => entity.kind === kind) : ds.catalog)
      .slice()
      .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name, "fa"))
      .slice(0, limit);
    return ok({ items, exact: false, query: q });
  }

  const matches = matchCatalog(q, ds.catalog, { kind, limit });
  return ok({
    items: matches.map(match => match.entity),
    matches: matches.map(match => ({ id: match.entity.id, score: Number(match.score.toFixed(2)), reason: match.reason })),
    exact: matches.some(match => match.reason === "exact"),
    query: q,
  });
});

const bodySchema = z.object({
  kind: z.enum(["brand", "product", "category"]),
  name: z.string().min(1).max(120),
  category: z.string().max(80).nullable().optional(),
  brand: z.string().max(120).nullable().optional(),
  unit: z.string().max(40).nullable().optional(),
  owner: z.string().max(120).nullable().optional(),
  /** reuse the entity the client already showed instead of creating a near-duplicate */
  reuseIfSimilar: z.boolean().default(true),
});

/**
 * POST /api/v1/catalog — ensure a catalog entity exists (idempotent by normalized name).
 * With `reuseIfSimilar` (default) a strong fuzzy hit is returned instead of creating a twin,
 * so two visitors typing different spellings converge on one brand.
 */
export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanEdit(auth.session, "customer_market")) return fail(403, "FORBIDDEN", "ثبت برند/کالای جدید برای این نقش مجاز نیست");
  const parsed = await parseBody(req, bodySchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  if (!normalizeName(d.name)) return fail(422, "EMPTY_NAME", "نام باید شامل حرف یا عدد باشد");

  const similar = d.reuseIfSimilar ? bestCatalogMatch(d.name, demoStore.data.catalog, d.kind) : null;
  if (similar && similar.reason !== "exact" && similar.score >= 0.8) {
    return ok({ entity: similar.entity, created: false, reused: true, score: Number(similar.score.toFixed(2)) });
  }

  const result = demoStore.mutate(ds => {
    const outcome = ensureCatalogEntity(ds.catalog, {
      kind: d.kind, name: d.name, category: d.category ?? null, brand: d.brand ?? null,
      unit: d.unit ?? null, owner: d.owner ?? null,
    }, auth.session.userId);
    return outcome;
  });
  if (!result.created) return ok({ entity: result.entity, created: false, reused: true });
  return created({ entity: result.entity as CatalogEntity, created: true, reused: false });
});
