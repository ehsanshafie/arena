import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { generateDataset } from "@/infrastructure/mock/generator";
import { demoStore } from "@/infrastructure/mock/store";
import { relatedDocuments } from "@/lib/related-documents";
import { notificationTarget } from "@/lib/document-links";
import { GET as related } from "@/app/api/v1/related/[kind]/[id]/route";
import { GET as search } from "@/app/api/v1/search/route";
import { GET as customerDetail } from "@/app/api/v1/customers/[id]/route";
import { PATCH as patchTask } from "@/app/api/v1/tasks/[id]/route";
import type { ServerSession } from "@/lib/server-auth";
import type { AppNotification, Task } from "@/lib/types";
const req=(path:string,id?:string,method="GET",body?:unknown)=>new NextRequest(`http://localhost/api/v1${path}`,{method,headers:{...(id?{"x-demo-user-id":id}:{}),...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
const ctx=(id:string)=>({params:Promise.resolve({id})});
const ds=generateDataset(new Date("2026-12-04T08:00:00Z"));
const v1=ds.users.find(u=>u.id==="user-vis-01")!,v2=ds.users.find(u=>u.role==="visitor" && u.supervisorId!==v1.supervisorId)!;
const c=ds.customers.find(c=>c.assignedVisitorId===v1.id)!;
const self={userId:v1.id,role:"visitor" as const,name:v1.name},team={userId:v1.supervisorId!,role:"sales_supervisor" as const,name:"سرپرست"},gm={userId:"user-gm-01",role:"general_manager" as const,name:"مدیر"};
const visit={...ds.visits[0],id:"test-v",visitorId:v1.id,customerId:c.id,orderId:"test-o"};
const otherVisit={...visit,id:"test-v-other",visitorId:v2.id,orderId:null};
const order={...ds.orders[0],id:"test-o",code:"unique-test-order",visitorId:v1.id,customerId:c.id,visitId:visit.id};
const task:Task={id:"test-task",title:"پیگیری",description:"شرح",visitorId:v1.id,customerId:c.id,visitId:visit.id,status:"open",priority:"medium",dueDate:"2026-12-06T10:00:00Z",createdAt:"2026-12-04T08:00:00Z",completedAt:null};
ds.visits.push(visit,otherVisit);ds.orders.push(order);ds.tasks.push(task,{...task,id:"old-task",visitId:undefined});
const group=(kind:Parameters<typeof relatedDocuments>[2],id:string,g:string,session:ServerSession=self)=>relatedDocuments(ds,session,kind,id)?.groups.find(x=>x.kind===g)?.items ?? [];
describe("document integration",()=>{
 it("links exact visit, order, customer and follow-up in both directions without inventing old links",()=>{
  expect(group("visit",visit.id,"order").map(i=>i.href)).toContain(`/orders/${order.id}`);
  expect(group("visit",visit.id,"task").map(i=>i.id)).toEqual([task.id]);
  expect(group("task",task.id,"visit").map(i=>i.id)).toEqual([visit.id]);
  expect(group("task","old-task","visit")).toEqual([]);
  expect(group("order",order.id,"visit").map(i=>i.id)).toEqual([visit.id]);
  expect(group("customer",c.id,"visit").map(i=>i.id)).not.toContain(otherVisit.id);
 });
 it("limits cross-team and foreign records, exposes products only with permission",()=>{
  expect(relatedDocuments(ds,self,"visit",otherVisit.id)).toBeNull();
  expect(relatedDocuments(ds,team,"visit",otherVisit.id)).toBeNull();
  expect(relatedDocuments(ds,gm,"visit",otherVisit.id)).not.toBeNull();
  expect(relatedDocuments(ds,self,"product",order.items[0].productId)).toBeNull();
  expect(group("order",order.id,"product",gm).some(i=>i.id===order.items[0].productId)).toBe(true);
  expect(group("product",order.items[0].productId,"order",gm).some(i=>i.id===order.id)).toBe(true);
 });
 it("resolves only existing and authorized notification targets",()=>{
  const n={entityType:"order",entityId:order.id} as AppNotification;
  expect(notificationTarget(ds,self,n)).toBe(`/orders/${order.id}`);
  expect(notificationTarget(ds,self,{...n,entityId:"missing"})).toBeNull();
  expect(notificationTarget(ds,self,{...n,entityType:"visitor",entityId:v1.id})).toBeNull();
  expect(notificationTarget(ds,team,{...n,entityType:"visit",entityId:otherVisit.id})).toBeNull();
 });
 it("requires identity and protects exact related endpoints and search",async()=>{
  const foreign=demoStore.data.visits.find(v=>v.visitorId!==v1.id)!;
  expect((await related(req(`/related/visit/${foreign.id}`),{params:Promise.resolve({kind:"visit",id:foreign.id})})).status).toBe(401);
  expect((await related(req(`/related/visit/${foreign.id}`,v1.id),{params:Promise.resolve({kind:"visit",id:foreign.id})})).status).toBe(404);
  expect((await search(req(`/search?q=${foreign.id}`))).status).toBe(401);
  const ownResult=await (await search(req(`/search?q=${foreign.id}`,v1.id))).json();
  expect(ownResult.data.visits).toEqual([]);
  const allResult=await (await search(req(`/search?q=${foreign.id}`,"user-gm-01"))).json();
  expect(allResult.data.visits.some((v:{id:string})=>v.id===foreign.id)).toBe(true);
 });
 it("customer profile returns only the visitor's records and reopening clears completion",async()=>{
  const own=demoStore.data.visits.find(v=>v.visitorId===v1.id)!;
  const duplicate={...own,id:`foreign-test-${crypto.randomUUID()}`,visitorId:v2.id};
  const t:Task={...task,id:`reopen-${crypto.randomUUID()}`,visitorId:v1.id,customerId:own.customerId,status:"done",completedAt:"2026-12-04T08:00:00Z"};
  demoStore.mutate(d=>{d.visits.push(duplicate);d.tasks.push(t)});
  try {
   const body=await (await customerDetail(req(`/customers/${own.customerId}`,v1.id),ctx(own.customerId))).json();
   expect(body.data.visits.every((v:{visitorId:string})=>v.visitorId===v1.id)).toBe(true);
   expect(body.data.orders.every((v:{visitorId:string})=>v.visitorId===v1.id)).toBe(true);
   expect((await patchTask(req(`/tasks/${t.id}`,v1.id,"PATCH",{status:"open"}),ctx(t.id))).status).toBe(200);
   expect(demoStore.data.tasks.find(x=>x.id===t.id)?.completedAt).toBeNull();
  } finally {demoStore.mutate(d=>{d.visits=d.visits.filter(x=>x.id!==duplicate.id);d.tasks=d.tasks.filter(x=>x.id!==t.id)});}
 });
});
