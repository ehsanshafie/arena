import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, listQuery, apiMeta, parseBody, created } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { authGate } from "@/lib/server-auth";
import { runRuleEvaluation } from "@/lib/rule-runtime";

export const GET = withErrors(async (req: NextRequest) => {
  // Lazy rule evaluation (demo): creates persisted, cooldown-suppressed notifications.
  // Production: this runs in a worker/Laravel scheduler — never inside a hot read path.
  try { runRuleEvaluation(); } catch (err) { console.error("[rules] lazy evaluation failed", err); }
  const ds = demoStore.data;
  const l = listQuery(ds.notifications as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (n, sp) => {
      const unread = sp.get("unread");
      if (unread === "1" || unread === "true") return !n.read;
      const cat = sp.get("category"); if (cat) return n.category === cat;
      const pr = sp.get("priority"); if (pr) return n.priority === pr;
      return true;
    },
    searchFields: ["title", "body"],
    sortDefault: "createdAt", perPageDefault: 30,
  });
  const unreadCount = ds.notifications.filter(n => !n.read).length;
  return ok({ items: l.items, unreadCount }, apiMeta(l));
});

const schema = z.object({ action: z.literal("mark_all_read") });
export const POST = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  demoStore.mutate(ds => { ds.notifications.forEach(n => { n.read = true; }); });
  return ok({ markedAllRead: true });
});
