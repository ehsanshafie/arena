import { NextRequest } from "next/server";
import { ok, withErrors, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const p = demoStore.data.products.find(p => p.id === id);
  return p ? ok(p) : notFound("محصول");
});
