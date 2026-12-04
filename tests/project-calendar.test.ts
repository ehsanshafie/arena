import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/v1/calendar/route";
import { buildProjectCalendar } from "@/lib/project-calendar";
import type { DemoDataset } from "@/lib/types";
const ds = {
  users: [
    { id:"v1",name:"یک",role:"visitor",supervisorId:"s1",hireDate:"2026-12-04",visitPlanningAccess:{mode:"selected",customerIds:["c1"],territoryIds:[]} },
    { id:"v2",name:"دو",role:"visitor",supervisorId:"s2",hireDate:"2026-12-04" },
    { id:"s1",name:"سرپرست",role:"sales_supervisor",supervisorId:null,hireDate:"2026-12-04" },
  ],
  customers: [ {id:"c1",name:"مجاز",assignedVisitorId:"v1",createdBy:"v1",createdAt:"2026-12-04T04:00:00Z"}, {id:"c2",name:"محرمانه",assignedVisitorId:"v2",createdBy:"v2",createdAt:"2026-12-04T04:00:00Z"} ],
  visits: [
    {id:"v1-visit",visitorId:"v1",customerId:"c1",purpose:"مراجعه",status:"completed",plannedAt:"2026-12-03T21:30:00Z",startedAt:"2026-12-04T06:00:00Z",completedAt:"2026-12-04T07:00:00Z",result:"انجام شد"},
    {id:"v1-hidden",visitorId:"v1",customerId:"c2",purpose:"مراجعه",status:"planned",plannedAt:"2026-12-04T07:00:00Z",startedAt:null,completedAt:null},
    {id:"v2-visit",visitorId:"v2",customerId:"c2",purpose:"مراجعه",status:"planned",plannedAt:"2026-12-04T07:00:00Z",startedAt:null,completedAt:null},
  ],
  orders: [{id:"o1",code:"A",visitorId:"v1",customerId:"c1",status:"approved",total:100,createdAt:"2026-12-04T08:00:00Z",statusHistory:[{status:"approved",at:"2026-12-04T08:00:00Z"}]},{id:"o2",code:"B",visitorId:"v2",customerId:"c2",status:"draft",total:200,createdAt:"2026-12-04T08:00:00Z"}],
  tasks: [{id:"t1",visitorId:"v1",customerId:"c1",title:"پیگیری",status:"done",createdAt:"2026-12-01T06:00:00Z",dueDate:"2026-12-04T08:00:00Z",completedAt:"2026-12-04T09:00:00Z"}],
  routes: [{id:"r1",visitorId:"v1",name:"مسیر یک",date:"2026-12-04",status:"assigned",stops:[{customerId:"c1"}],createdAt:"2026-12-03T08:00:00Z"}],
  attendance: [{id:"a1",userId:"v1",visitorId:"v1",date:"2026-12-04",status:"late",lateMinutes:17,checkIn:"2026-12-04T06:00:00Z",checkOut:null,simulated:true},{id:"a2",userId:"v2",visitorId:"v2",date:"2026-12-04",status:"absent",checkIn:null,checkOut:null,simulated:true}],
  activities: [{id:"mirror",visitorId:"v1",customerId:"c1",type:"order.created",message:"تکراری",createdAt:"2026-12-04T08:00:00Z"},{id:"event",visitorId:"v1",customerId:"c1",type:"visitor.arrived",message:"رسید",createdAt:"2026-12-04T08:00:00Z"}],
  notifications:[{id:"n1",entityType:"visit",entityId:"v1-visit",title:"هشدار",body:"متن",createdAt:"2026-12-04T10:00:00Z"},{id:"n2",entityType:"visit",entityId:"v2-visit",title:"دیگری",body:"متن",createdAt:"2026-12-04T10:00:00Z"}],
  promotions: [{id:"p1",name:"کمپین",startsAt:"2026-12-04T05:00:00Z",endsAt:null,active:true}],
  visitFormResponses:[{id:"f1",visitId:"v1-visit",visitorId:"v1",customerId:"c1",submittedAt:"2026-12-04T08:00:00Z"}],
} as unknown as DemoDataset;
const self={userId:"v1",role:"visitor" as const,name:"یک"}, team={userId:"s1",role:"sales_supervisor" as const,name:"سرپرست"}, all={userId:"gm",role:"general_manager" as const,name:"مدیر"};
describe("integrated project calendar",()=>{
  it("combines dated milestones, avoids mirrored activity and uses Tehran dates",()=>{
    const events=buildProjectCalendar(ds,self,"2026-12-04","2026-12-04",null).events;
    expect(events.find(e=>e.id==='visit-plan-v1-visit')?.date).toBe("2026-12-04");
    for(const id of ["visit-start-v1-visit","visit-end-v1-visit","order-created-o1","task-due-t1","task-done-t1","route-r1","attendance-a1","customer-c1","activity-event","notification-n1","form-f1","staff-hired-v1"]) expect(events.some(e=>e.id===id),id).toBe(true);
    expect(events.find(e=>e.id==='attendance-a1')).toMatchObject({issue:true,detail:expect.stringContaining("17 دقیقه")});
    expect(events.find(e=>e.id==='order-created-o1')).toMatchObject({sale:true,amount:100});
    expect(events.some(e=>e.id==='order-status-o1-0')).toBe(false);
    expect(events.some(e=>e.id==='activity-mirror')).toBe(false);
    expect(events.some(e=>e.title.includes("محرمانه"))).toBe(false);
    expect(events.some(e=>e.kind==='promotion')).toBe(false);
  });
  it("retains recorded lateness even if checkout changed the current status",()=>{
    const altered = { ...ds, attendance: [{ ...ds.attendance[0], status: "early_departure" as const, earlyDepartureMinutes: 12 }] };
    const event = buildProjectCalendar(altered,self,"2026-12-04","2026-12-04",null).events.find(e=>e.id === "attendance-a1");
    expect(event?.issue).toBe(true); expect(event?.detail).toContain("تأخیر 17 دقیقه"); expect(event?.detail).toContain("خروج زودتر 12 دقیقه");
  });
  it("scopes staff, alerts and customers to the team; global events are hidden under person filter",()=>{
    const t=buildProjectCalendar(ds,team,"2026-12-04","2026-12-04",null);
    expect(t.people.map(p=>p.id)).toEqual(["v1","s1"]);
    expect(t.events.some(e=>e.id==='attendance-a2')).toBe(false);
    expect(t.events.some(e=>e.id==='notification-n2')).toBe(false);
    expect(t.events.some(e=>e.id==='promotion-start-p1')).toBe(true);
    const g=buildProjectCalendar(ds,all,"2026-12-04","2026-12-04",null);
    expect(g.events.some(e=>e.id==='attendance-a2'&&e.issue)).toBe(true);
    const filtered=buildProjectCalendar(ds,all,"2026-12-04","2026-12-04","v2");
    expect(filtered.events.some(e=>e.id==='promotion-start-p1')).toBe(false);
    expect(filtered.events.some(e=>e.id==='order-created-o2')).toBe(true);
    expect(filtered.events.some(e=>e.id==='order-created-o1')).toBe(false);
  });
  it("requires a known identity, validates dates and prevents another user scope",async()=>{
    const req=(q:string,id?:string)=>new NextRequest(`http://localhost/api/v1/calendar?${q}`,{headers:id?{"x-demo-user-id":id}:{}});
    expect((await GET(req("from=2026-12-04&to=2026-12-04"))).status).toBe(401);
    expect((await GET(req("from=2026-02-30&to=2026-03-01","user-gm-01"))).status).toBe(422);
    expect((await GET(req("from=2026-01-01&to=2026-12-01","user-gm-01"))).status).toBe(422);
    expect((await GET(req("from=2026-12-04&to=2026-12-04&personId=user-gm-01","user-vis-01"))).status).toBe(403);
    expect((await GET(req("from=2026-12-04&to=2026-12-04","user-gm-01"))).status).toBe(200);
  });
});
