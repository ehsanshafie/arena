import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { POST as submit, GET as responseList } from "@/app/api/v1/visit-form-responses/route";
import { GET as responseDetail } from "@/app/api/v1/visit-form-responses/[id]/route";
import { GET as visitList } from "@/app/api/v1/visits/route";
import { GET as visitDetail } from "@/app/api/v1/visits/[id]/route";
import { GET as orderList } from "@/app/api/v1/orders/route";
import { GET as routeDetail } from "@/app/api/v1/routes/[id]/route";
import { GET as locations } from "@/app/api/v1/visitors/[id]/locations/route";
import { PATCH as approve } from "@/app/api/v1/orders/[id]/approve/route";
import { relatedDocuments } from "@/lib/related-documents";
import type { VisitFormDefinition } from "@/lib/types";
const request=(path:string,user?:string,method="GET",body?:unknown)=>new NextRequest(`http://localhost/api/v1${path}`,{method,headers:{...(user?{"x-demo-user-id":user}:{}),...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
const ctx=(id:string)=>({params:Promise.resolve({id})});

describe("deeper integration and server scope",()=>{
 it("stores the original form definition, links a response to its source, and does not expose foreign records",async()=>{
  const ds=demoStore.data, visit=ds.visits.find(v=>v.visitorId==="user-vis-01")!, foreign=ds.visits.find(v=>v.visitorId!==visit.visitorId)!;
  const form:VisitFormDefinition={id:`test-form-${crypto.randomUUID()}`,name:"فرم اصلی",description:"",active:true,version:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),demo:true,fields:[{id:"field1",key:"note",label:"توضیح اصلی",section:"بخش",type:"text",required:false,placeholder:"",options:[],displayOrder:1}]};
  demoStore.mutate(d=>d.visitFormDefinitions.push(form));
  let responseId="";
  try {
   const payload={visitId:visit.id,formId:form.id,customerId:visit.customerId,answers:{note:"نتیجه"}};
   expect((await submit(request("/visit-form-responses",undefined,"POST",payload))).status).toBe(401);
   expect((await submit(request("/visit-form-responses",visit.visitorId,"POST",{...payload,visitId:foreign.id,customerId:foreign.customerId}))).status).toBe(404);
   expect((await submit(request("/visit-form-responses",visit.visitorId,"POST",{...payload,customerId:"not-the-same"}))).status).toBe(422);
   expect((await submit(request("/visit-form-responses",visit.visitorId,"POST",{...payload,visitId:"missing"}))).status).toBe(404);
   const created=await submit(request("/visit-form-responses",visit.visitorId,"POST",payload)); expect(created.status).toBe(201);
   const record=(await created.json()).data; responseId=record.id;
   demoStore.mutate(d=>{const f=d.visitFormDefinitions.find(x=>x.id===form.id)!; f.name="نام جدید"; f.fields[0].label="برچسب جدید";f.version=2});
   const own=await responseDetail(request("/",visit.visitorId),ctx(responseId));expect(own.status).toBe(200);
   const body=(await own.json()).data;expect(body.formSnapshot.name).toBe("فرم اصلی");expect(body.formSnapshot.fields[0].label).toBe("توضیح اصلی");expect(body.answers.note).toBe("نتیجه");
   expect((await responseDetail(request("/",foreign.visitorId),ctx(responseId))).status).toBe(404);
   const list=(await (await responseList(request(`/visit-form-responses?visitId=${visit.id}`,foreign.visitorId))).json()).data;expect(list).toEqual([]);
   const self={userId:visit.visitorId,role:"visitor" as const,name:"ویزیتور"};
   expect(relatedDocuments(ds,self,"visit",visit.id)?.groups.find(g=>g.kind==="form-response")?.items.some(i=>i.id===responseId)).toBe(true);
   expect(relatedDocuments(ds,self,"form-response",responseId)?.groups.find(g=>g.kind==="visit")?.items[0].id).toBe(visit.id);
  } finally {demoStore.mutate(d=>{d.visitFormResponses=d.visitFormResponses.filter(r=>r.id!==responseId);d.visitFormDefinitions=d.visitFormDefinitions.filter(f=>f.id!==form.id)});}
 });
 it("restricts lists, detailed records, locations and approval to the supervisor's team",async()=>{
  const ds=demoStore.data, supervisor="user-sup-01";
  const foreignUser=ds.users.find(u=>u.role==="visitor" && u.supervisorId!==supervisor)!;
  const foreignVisit=ds.visits.find(v=>v.visitorId===foreignUser.id)!;
  const foreignOrder=ds.orders.find(v=>v.visitorId===foreignUser.id)!;
  const foreignRoute=ds.routes.find(v=>v.visitorId===foreignUser.id)!;
  expect((await locations(request("/"),ctx(foreignUser.id))).status).toBe(401);
  expect((await locations(request("/",supervisor),ctx(foreignUser.id))).status).toBe(404);
  expect((await visitDetail(request("/",supervisor),ctx(foreignVisit.id))).status).toBe(404);
  expect((await routeDetail(request("/",supervisor),ctx(foreignRoute.id))).status).toBe(404);
  expect((await approve(request("/",supervisor,"PATCH"),ctx(foreignOrder.id))).status).toBe(404);
  const visits=(await (await visitList(request("/visits?per_page=200",supervisor))).json()).data;
  const orders=(await (await orderList(request("/orders?per_page=200",supervisor))).json()).data;
  expect(visits.some((v:{visitorId:string})=>v.visitorId===foreignUser.id)).toBe(false);
  expect(orders.some((v:{visitorId:string})=>v.visitorId===foreignUser.id)).toBe(false);
 });
 it("links explicit promotion usage and its trigger/gift products without inferring category matches",()=>{
  const ds=demoStore.data, p=ds.promotions[0], gm={userId:"user-gm-01",role:"general_manager" as const,name:"مدیر"};
  const order=ds.orders[0], original=order.gifts;
  order.gifts=[...(original??[]),{productId:p.giftProductId,qty:1,reason:"promotion",promotionId:p.id,promotionName:p.name,manualReason:null,unitPrice:1,totalValue:1}];
  try {
   expect(relatedDocuments(ds,gm,"order",order.id)?.groups.find(g=>g.kind==="promotion")?.items.some(i=>i.id===p.id)).toBe(true);
   expect(relatedDocuments(ds,gm,"promotion",p.id)?.groups.find(g=>g.kind==="order")?.items.some(i=>i.id===order.id)).toBe(true);
   expect(relatedDocuments(ds,gm,"product",p.giftProductId)?.groups.find(g=>g.kind==="promotion")?.items.some(i=>i.id===p.id)).toBe(true);
  } finally { order.gifts=original; }
 });
});

it("edits promotion triggers and tier thresholds without silently ignoring them",async()=>{
 const { PATCH }=await import("@/app/api/v1/promotions/[id]/route");
 const ds=demoStore.data, p=ds.promotions[0], original=structuredClone(p);
 try {
  const patch={kind:"buy_value_get_gift",productId:null,category:null,brand:null,buyQty:null,minValue:null,tiers:[{minValue:123456,giftQty:2}]};
  expect((await PATCH(request("/","user-vis-01","PATCH",patch),ctx(p.id))).status).toBe(403);
  expect((await PATCH(request("/","user-gm-01","PATCH",patch),ctx(p.id))).status).toBe(200);
  expect(ds.promotions.find(x=>x.id===p.id)?.kind).toBe("buy_value_get_gift");
  expect(ds.promotions.find(x=>x.id===p.id)?.tiers?.[0].minValue).toBe(123456);
  expect((await PATCH(request("/","user-gm-01","PATCH",{tiers:null,minValue:null}),ctx(p.id))).status).toBe(422);
  expect((await PATCH(request("/","user-gm-01","PATCH",{startsAt:"not-a-date"}),ctx(p.id))).status).toBe(422);
 } finally {demoStore.mutate(d=>{const i=d.promotions.findIndex(x=>x.id===original.id);d.promotions[i]=original;});}
});
