import { NextRequest } from "next/server";
import { ok, notFound, withErrors } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/server-auth";
import { demoStore } from "@/infrastructure/mock/store";
import { documentScope } from "@/lib/document-scope";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data, scope = documentScope(ds, auth.session);
  const response = ds.visitFormResponses.find(r => r.id === id);
  if (!response || !scope.allowedOwner(response.visitorId) || !scope.customerId(response.customerId) ||
    (response.visitId && !ds.visits.some(v => v.id === response.visitId && scope.visit(v)))) return notFound("پاسخ فرم");
  return ok(response);
});
