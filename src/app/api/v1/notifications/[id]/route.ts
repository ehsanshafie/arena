import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth } from "@/lib/server-auth";
import { notificationBelongsToVisitor } from "@/lib/notification-scope";

const schema = z.object({ read: z.boolean() });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const current = demoStore.data.notifications.find(notification => notification.id === id);
  if (!current) return notFound("اعلان");
  if (auth.session.role === "visitor" && !notificationBelongsToVisitor(current, auth.session.userId, demoStore.data)) return notFound("اعلان");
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
