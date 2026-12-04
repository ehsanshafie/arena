import { requireAuth } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { ok, withErrors, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const l = listQuery(ds.activities.filter(a => !!a.visitorId && scope.allowedOwner(a.visitorId) && scope.customerId(a.customerId)) as unknown as Record<string, unknown>[], req.nextUrl.searchParams, { sortDefault: "createdAt", perPageDefault: 30 });
  return ok(l.items, apiMeta(l));
});
