import { NextRequest } from "next/server";
import { ok, withErrors, notFound, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  if (!ds.users.some(u => u.id === id)) return notFound("ویزیتور");
  const l = listQuery(ds.activities.filter(a => a.visitorId === id) as unknown as Record<string, unknown>[], req.nextUrl.searchParams, { sortDefault: "createdAt", perPageDefault: 30 });
  return ok(l.items, apiMeta(l));
});
