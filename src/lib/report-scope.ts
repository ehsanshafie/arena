import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import type { DemoDataset, Order } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
export const isConfirmedSale = (o: Pick<Order,"status">) => CONFIRMED_SALE_STATUSES.includes(o.status);
/** Restrict report inputs, not just the resulting rows. */
export function scopeReportData(ds:DemoDataset,session:ServerSession):DemoDataset {
  if (session.role !== "sales_supervisor") return ds;
  const scope=documentScope(ds,session), customers=ds.customers.filter(scope.customer);
  return { ...ds, users:ds.users.filter(u=>u.id===session.userId||scope.allowedOwner(u.id)), customers,
    territories:ds.territories.filter(t=>t.supervisorId===session.userId||customers.some(c=>c.territoryId===t.id)),
    visits:ds.visits.filter(scope.visit), orders:ds.orders.filter(scope.visit), tasks:ds.tasks.filter(scope.task),
    routes:ds.routes.filter(r=>scope.allowedOwner(r.visitorId)),
    locations:ds.locations.filter(l=>scope.allowedOwner(l.visitorId)),
    attendance:ds.attendance.filter(a=>scope.allowedOwner(a.userId || a.visitorId || "")),
  };
}
export function visitorMetrics(ds:DemoDataset,id:string) {
  const visits=ds.visits.filter(v=>v.visitorId===id), orders=ds.orders.filter(o=>o.visitorId===id), salesOrders=orders.filter(isConfirmedSale);
  const completed=visits.filter(v=>v.status==="completed"), sales=salesOrders.reduce((sum,o)=>sum+o.total,0);
  const converted=completed.filter(v=>salesOrders.some(o=>o.visitId===v.id || o.id===v.orderId)).length;
  return {totalVisits:visits.length,completedVisits:completed.length,missedVisits:visits.filter(v=>v.status==="missed").length,
    conversionRate:completed.length ? Math.round(converted/completed.length*100):0, totalOrders:orders.length,totalSales:sales,
    avgOrderValue:salesOrders.length ? Math.round(sales/salesOrders.length):0,newCustomers:ds.customers.filter(c=>c.createdBy===id).length};
}
