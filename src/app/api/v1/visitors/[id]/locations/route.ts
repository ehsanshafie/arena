import { NextRequest } from "next/server";
import { ok, withErrors, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  if (!ds.users.some(u => u.id === id)) return notFound("ویزیتور");
  const points = ds.locations.filter(l => l.visitorId === id).sort((a, b) => a.ts.localeCompare(b.ts));
  return ok(points);
});
