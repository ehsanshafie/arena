import type { AppNotification, DemoDataset } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";
import { can } from "@/lib/permissions";
import { documentScope } from "@/lib/document-scope";
/** Return an exact destination only for a resolvable and visible source record. */
export function notificationTarget(ds:DemoDataset, session:ServerSession, n:AppNotification):string|null {
  const id=n.entityId; if(!id) return null;
  const scope=documentScope(ds,session);
  const segment=encodeURIComponent(id);
  switch(n.entityType) {
    case "customer": return scope.customer(ds.customers.find(c=>c.id===id)) ? `/customers/${segment}` : null;
    case "visitor": return can(session.role,"visitors.view") && scope.visitor(ds.users.find(u=>u.id===id)) ? `/visitors/${segment}` : null;
    case "visit": { const v=ds.visits.find(x=>x.id===id); return v && scope.visit(v) ? `/visits/${segment}` : null; }
    case "order": { const o=ds.orders.find(x=>x.id===id); return o && scope.visit(o) ? `/orders/${segment}` : null; }
    case "task": { const t=ds.tasks.find(x=>x.id===id); return t && scope.task(t) ? `/tasks/${segment}` : null; }
    case "route": { const r=ds.routes.find(x=>x.id===id); return r && scope.allowedOwner(r.visitorId) ? `/routes/${segment}` : null; }
    default:return null;
  }
}
