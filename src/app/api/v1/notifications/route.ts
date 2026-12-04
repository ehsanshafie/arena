import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, listQuery, apiMeta, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, featureViewGate } from "@/lib/server-auth";
import { visibleNotifications } from "@/lib/notification-scope";
import { notificationTarget } from "@/lib/document-links";
import { runRuleEvaluation } from "@/lib/rule-runtime";

export const GET = withErrors(async (req: NextRequest) => {
  const viewGate = featureViewGate("notifications")(req); if (viewGate) return viewGate;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  // Lazy rule evaluation (demo): creates persisted, cooldown-suppressed notifications.
  // Production: this runs in a worker/Laravel scheduler — never inside a hot read path.
  try { runRuleEvaluation(); } catch (err) { console.error("[rules] lazy evaluation failed", err); }
  const ds = demoStore.data;
  const visible = visibleNotifications(ds, auth.session.userId, auth.session.role);
  const l = listQuery(visible as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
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
  const unreadCount = visible.filter(n => !n.read).length;
  return ok({ items: (l.items as unknown as import("@/lib/types").AppNotification[]).map(n => ({...n, relatedHref: notificationTarget(ds, auth.session, n)})), unreadCount }, apiMeta(l));
});

const schema = z.object({ action: z.literal("mark_all_read") });
export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  demoStore.mutate(ds => {
    const visible = visibleNotifications(ds, auth.session.userId, auth.session.role);
    visible.forEach(notification => { notification.read = true; });
  });
  return ok({ markedAllRead: true });
});
