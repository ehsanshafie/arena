import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

const schema = z.object({ read: z.boolean() });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const n = ds.notifications.find(n => n.id === id);
    if (n) n.read = parsed.data.read;
    return n ?? null;
  });
  if (!updated) return notFound("اعلان");
  return ok(updated);
});
