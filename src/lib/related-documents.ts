import { documentScope } from "@/lib/document-scope";
import { can } from "@/lib/permissions";
import { tehranDateKey } from "@/lib/attendance";
import { formatJalali, formatToman } from "@/lib/format";
import { ORDER_STATUS_LABELS, TASK_STATUS_LABELS, VISIT_STATUS_LABELS, ROUTE_STATUS_LABELS, type DemoDataset } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";

export type DocumentKind = "customer" | "visitor" | "visit" | "order" | "task" | "route" | "product";
export type RelatedItem = { id:string; label:string; detail:string; href:string };
export type RelatedGroup = { kind:DocumentKind; label:string; total:number; items:RelatedItem[] };
export interface DocumentRelations { title:string; subtitle:string; details:Array<{label:string; value:string}>; dateHref?:string; groups:RelatedGroup[] }
/** Only explicit IDs are traversed; route stops are explicit but visits are not linked to a route ID. */
export function relatedDocuments(ds: DemoDataset, session: ServerSession, kind: DocumentKind, id: string): DocumentRelations | null {
  const scope = documentScope(ds,session), canVisitors = can(session.role,"visitors.view"), canProducts = can(session.role,"products.manage");
  const customer = ds.customers.find(c=>c.id===id), visitor = ds.users.find(u=>u.id===id), visit=ds.visits.find(v=>v.id===id), order=ds.orders.find(o=>o.id===id), task=ds.tasks.find(t=>t.id===id), route=ds.routes.find(r=>r.id===id), product=ds.products.find(p=>p.id===id);
  let title="",subtitle="", dateHref:string|undefined; const details:Array<{label:string;value:string}>=[];
  if (kind === "customer") { if (!scope.customer(customer)) return null; title=customer.name; subtitle="پروندهٔ مشتری"; }
  else if (kind === "visitor") { if (!canVisitors || !scope.visitor(visitor)) return null; title=visitor.name; subtitle="پروندهٔ ویزیتور"; }
  else if (kind === "visit") { if (!visit || !scope.visit(visit)) return null; title=visit.purpose; subtitle=`ویزیت · ${VISIT_STATUS_LABELS[visit.status]}`; }
  else if (kind === "order") { if (!order || !scope.visit(order)) return null; title=order.code; subtitle=`سفارش · ${ORDER_STATUS_LABELS[order.status]}`; }
  else if (kind === "task") { if (!task || !scope.task(task)) return null; dateHref=`/visit-planner?date=${tehranDateKey(new Date(task.dueDate))}`; title=task.title; subtitle=`وظیفه · ${TASK_STATUS_LABELS[task.status]}`; details.push({label:"شرح",value:task.description || "ثبت نشده"},{label:"سررسید",value:formatJalali(task.dueDate,true)},{label:"تاریخ ثبت",value:formatJalali(task.createdAt,true)}); if(task.status === "done" && task.completedAt) details.push({label:"زمان تکمیل",value:formatJalali(task.completedAt,true)}); }
  else if (kind === "route") { if (!route || !scope.allowedOwner(route.visitorId)) return null; dateHref=`/visit-planner?date=${encodeURIComponent(route.date.slice(0,10))}`; title=route.name; subtitle=`مسیر · ${ROUTE_STATUS_LABELS[route.status]}`; details.push({label:"تاریخ مسیر",value:formatJalali(route.date)},{label:"نوع مسیر",value:route.simulated ? "نمایشی / تقریبی" : "محاسبه‌شده"}); }
  else if (kind === "product") { if (!canProducts || !product) return null; title=product.name; subtitle=`کالا · ${product.sku}`; details.push({label:"دسته و برند",value:`${product.category} · ${product.brand || "بدون برند"}`},{label:"موجودی فعلی",value:`${product.stock} ${product.unit}`},{label:"قیمت پایه",value:formatToman(product.price,true)}); }
  else return null;
  const groups:RelatedGroup[]=[];
  const group=(type:DocumentKind,label:string,items:RelatedItem[])=>{if(items.length) groups.push({kind:type,label,total:items.length,items});};
  const cust=(cid:string | null | undefined) => { const c=ds.customers.find(x=>x.id===cid); return scope.customer(c) ? [{id:c.id,label:c.name,detail:c.address,href:`/customers/${encodeURIComponent(c.id)}`}] : []; };
  const person=(uid:string | null | undefined) => { const u=ds.users.find(x=>x.id===uid); return canVisitors && scope.visitor(u) ? [{id:u.id,label:u.name,detail:u.title,href:`/visitors/${encodeURIComponent(u.id)}`}] : []; };
  const visits=(predicate:(v:typeof ds.visits[number])=>boolean) => ds.visits.filter(v=>scope.visit(v)&&predicate(v)).sort((a,b)=>b.plannedAt.localeCompare(a.plannedAt)).map(v=>({id:v.id,label:ds.customers.find(c=>c.id===v.customerId)?.name ?? v.purpose,detail:`${VISIT_STATUS_LABELS[v.status]} · ${formatJalali(v.plannedAt,true)}`,href:`/visits/${encodeURIComponent(v.id)}`}));
  const orders=(predicate:(o:typeof ds.orders[number])=>boolean) => ds.orders.filter(o=>scope.visit(o)&&predicate(o)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(o=>({id:o.id,label:o.code,detail:`${ORDER_STATUS_LABELS[o.status]} · ${formatToman(o.total,true)} · ${formatJalali(o.createdAt)}`,href:`/orders/${encodeURIComponent(o.id)}`}));
  const tasks=(predicate:(t:typeof ds.tasks[number])=>boolean) => ds.tasks.filter(t=>scope.task(t)&&predicate(t)).sort((a,b)=>b.dueDate.localeCompare(a.dueDate)).map(t=>({id:t.id,label:t.title,detail:`${TASK_STATUS_LABELS[t.status]} · سررسید ${formatJalali(t.dueDate)}`,href:`/tasks/${encodeURIComponent(t.id)}`}));
  const routes=(predicate:(r:typeof ds.routes[number])=>boolean) => ds.routes.filter(r=>scope.allowedOwner(r.visitorId)&&predicate(r)).sort((a,b)=>b.date.localeCompare(a.date)).map(r=>({id:r.id,label:r.name,detail:`${ROUTE_STATUS_LABELS[r.status]} · ${formatJalali(r.date)}`,href:`/routes/${encodeURIComponent(r.id)}`}));
  if (kind === "customer" && customer) { group("visitor","ویزیتور اختصاصی",person(customer.assignedVisitorId));group("visit","ویزیت‌های مشتری",visits(v=>v.customerId===id));group("order","سفارش‌های مشتری",orders(o=>o.customerId===id));group("task","وظایف مشتری",tasks(t=>t.customerId===id));group("route","مسیرهای دارای این مقصد",routes(r=>r.stops.some(s=>s.customerId===id))); }
  if (kind === "visitor" && visitor) { group("customer","مشتریان اختصاصی",ds.customers.filter(c=>c.assignedVisitorId===id&&scope.customer(c)).map(c=>({id:c.id,label:c.name,detail:c.address,href:`/customers/${encodeURIComponent(c.id)}`})));group("visit","ویزیت‌ها",visits(v=>v.visitorId===id));group("order","سفارش‌ها",orders(o=>o.visitorId===id));group("task","وظایف",tasks(t=>t.visitorId===id));group("route","مسیرها",routes(r=>r.visitorId===id)); }
  if (kind === "visit" && visit) { group("customer","مشتری",cust(visit.customerId));group("visitor","ویزیتور",person(visit.visitorId));group("order","سفارش مرتبط",orders(o=>o.visitId===id || o.id===visit.orderId));group("task","پیگیری ایجادشده از این ویزیت",tasks(t=>t.visitId===id)); }
  if (kind === "order" && order) { group("customer","مشتری",cust(order.customerId));group("visitor","ویزیتور",person(order.visitorId));group("visit","ویزیت مبدأ",visits(v=>v.id===order.visitId));if(canProducts) group("product","کالاهای سفارش",[...new Set([...order.items.map(i=>i.productId),...(order.gifts??[]).map(g=>g.productId)])].flatMap(pid=>{const p=ds.products.find(x=>x.id===pid);return p?[{id:p.id,label:p.name,detail:p.sku,href:`/products/${encodeURIComponent(p.id)}`}]:[]})); }
  if (kind === "task" && task) {group("customer","مشتری مرتبط",cust(task.customerId));group("visitor","ویزیتور مسئول",person(task.visitorId));if(task.visitId) group("visit","ویزیت مبدأ",visits(v=>v.id===task.visitId));}
  if (kind === "route" && route) {group("visitor","ویزیتور مسئول",person(route.visitorId));group("customer","مقصدهای ثبت‌شده به ترتیب",[...route.stops].sort((a,b)=>a.sequence-b.sequence).flatMap(s=>cust(s.customerId).map(c=>({...c,detail:`مقصد ${s.sequence} · ${c.detail}`}))));}
  if (kind === "product" && product) group("order","سفارش‌های حاوی کالا یا هدیه",orders(o=>o.items.some(i=>i.productId===id)||(o.gifts??[]).some(g=>g.productId===id)));
  return {title,subtitle,details,dateHref,groups};
}
