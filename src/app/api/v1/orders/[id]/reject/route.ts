import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

const schema = z.object({ reason: z.string().min(3, "دلیل رد سفارش الزامی است") });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const o = ds.orders.find(o => o.id === id);
    if (!o) return null;
    o.status = "rejected"; o.rejectedReason = parsed.data.reason;
    return o;
  });
  return updated ? ok(updated) : notFound("سفارش");
});
