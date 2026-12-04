import type { Customer, DemoDataset, User } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";
import { canPlanCustomer } from "@/lib/visit-planning";

/** Server-side scope for the integrated document navigation; not a replacement for demo authentication. */
export function documentScope(ds: DemoDataset, session: ServerSession) {
  const me = ds.users.find(u => u.id === session.userId);
  const allowedOwner = (id: string) => session.role === "visitor" ? id === session.userId : session.role === "sales_supervisor" ? ds.users.some(u => u.id === id && u.supervisorId === session.userId) : true;
  const customer = (c: Customer | undefined): c is Customer => !!c && (session.role === "visitor" ? !!me && canPlanCustomer(me, c) : session.role === "sales_supervisor" ? (!!c.assignedVisitorId && allowedOwner(c.assignedVisitorId)) || c.createdBy === session.userId || allowedOwner(c.createdBy) || ds.visits.some(v => v.customerId === c.id && allowedOwner(v.visitorId)) || ds.orders.some(o => o.customerId === c.id && allowedOwner(o.visitorId)) || ds.tasks.some(t => t.customerId === c.id && allowedOwner(t.visitorId)) || ds.routes.some(r => allowedOwner(r.visitorId) && r.stops.some(s => s.customerId === c.id)) : true);
  const customerId = (id: string | null | undefined) => !id || customer(ds.customers.find(c => c.id === id));
  const visit = (v: {visitorId:string;customerId:string}) => allowedOwner(v.visitorId) && customerId(v.customerId);
  const task = (t: {visitorId:string;customerId:string|null}) => allowedOwner(t.visitorId) && customerId(t.customerId);
  const visitor = (u: User | undefined): u is User => !!u && u.role === "visitor" && allowedOwner(u.id);
  return { allowedOwner, customer, customerId, visit, task, visitor };
}
