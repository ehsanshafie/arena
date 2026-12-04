import { documentScope } from "@/lib/document-scope";
import { requireAuth } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { ok, withErrors, notFound, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  if (!documentScope(ds, auth.session).visitor(ds.users.find(u => u.id === id))) return notFound("ویزیتور");
  const l = listQuery(ds.activities.filter(a => a.visitorId === id) as unknown as Record<string, unknown>[], req.nextUrl.searchParams, { sortDefault: "createdAt", perPageDefault: 30 });
  return ok(l.items, apiMeta(l));
});
