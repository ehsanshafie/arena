import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth } from "@/lib/server-auth";
import { normalizeName } from "@/lib/catalog";

const schema = z.object({ fromId: z.string().min(1), toId: z.string().min(1) });

/**
 * POST /api/v1/catalog/merge — fold a duplicate into the canonical entity.
 * Customer baskets are rewritten (brandId/productId), the old spelling is kept as an alias,
 * and only then is the duplicate removed — market history is never lost.
 */
export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (auth.session.role !== "general_manager" && auth.session.role !== "sales_supervisor") {
    return fail(403, "FORBIDDEN", "ادغام کاتالوگ فقط برای مدیر عامل و سرپرست فروش مجاز است");
  }
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const { fromId, toId } = parsed.data;
  if (fromId === toId) return fail(422, "SAME_ENTITY", "مبدأ و مقصد یکسان است");

  const result = demoStore.mutate(ds => {
    const from = ds.catalog.find(entity => entity.id === fromId);
    const to = ds.catalog.find(entity => entity.id === toId);
    if (!from || !to) return "not-found" as const;
    if (from.kind !== to.kind) return "kind-mismatch" as const;

    let touchedCustomers = 0;
    for (const customer of ds.customers) {
      let changed = false;
      for (const line of customer.marketLines ?? []) {
        if (line.brandId === from.id) { line.brandId = to.id; line.brandName = to.name; changed = true; }
        if (line.productId === from.id) { line.productId = to.id; line.productName = to.name; changed = true; }
        if (normalizeName(line.brandName) === from.norm && line.brandId === null) { line.brandId = to.id; line.brandName = to.name; changed = true; }
        if (!line.productId && line.productName && normalizeName(line.productName) === from.norm) { line.productId = to.id; line.productName = to.name; changed = true; }
      }
      if (changed) { touchedCustomers += 1; customer.marketUpdatedAt = new Date().toISOString(); customer.marketUpdatedBy = auth.session.userId; }
    }

    to.usageCount += from.usageCount;
    to.aliases = [...new Set([...to.aliases, from.name, ...from.aliases])].slice(-10);
    to.updatedAt = new Date().toISOString();
    ds.catalog = ds.catalog.filter(entity => entity.id !== from.id);
    return { merged: true as const, into: to, touchedCustomers };
  });

  if (result === "not-found") return notFound("مورد کاتالوگ");
  if (result === "kind-mismatch") return fail(422, "KIND_MISMATCH", "فقط موارد هم‌نوع قابل ادغام هستند");
  return ok(result);
});
