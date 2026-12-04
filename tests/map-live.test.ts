import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/v1/map-360/live/route";
import { buildMapLive, simulatedMapMarker } from "@/lib/map-live";
import type { DemoDataset } from "@/lib/types";
const now = new Date("2026-12-04T12:00:00Z");
const ds = {
  users: [
    { id:"v1", name:"یک", initials:"ی", role:"visitor", supervisorId:"s1", status:"moving", visitPlanningAccess:{mode:"selected",customerIds:["c1", "c2"],territoryIds:[]} },
    { id:"v2", name:"دو", initials:"د", role:"visitor", supervisorId:"s2", status:"at_customer" },
  ],
  customers: [ { id:"c1",name:"مجاز",lat:32,lng:51 }, { id:"c2",name:"دوم",lat:33,lng:52 }, {id:"c3",name:"ممنوع",lat:34,lng:53} ],
  routes: [ { id:"r1", visitorId:"v1", date:"2026-12-04", createdAt:"2026-12-04T03:00:00Z", status:"assigned", stops:[{customerId:"c1",sequence:1},{customerId:"c2",sequence:2},{customerId:"c3",sequence:3}] } ],
  visits: [ {id:"visit1",visitorId:"v1",customerId:"c1",status:"in_progress",startedAt:"2026-12-04T08:00:00Z"}, {id:"hidden",visitorId:"v1",customerId:"c3",status:"in_progress",startedAt:null}, {id:"other",visitorId:"v2",customerId:"c3",status:"in_progress",startedAt:null} ],
  locations: [ {visitorId:"v1",lat:32,lng:51,ts:"2026-12-04T08:00:00Z"}, {visitorId:"v1",lat:34,lng:53,ts:"2026-12-04T15:00:00Z"}, {visitorId:"v2",lat:33,lng:52,ts:"2026-12-04T09:00:00Z"} ],
} as unknown as DemoDataset;
const visitor = { userId:"v1", role:"visitor" as const, name:"یک" }, sup = { userId:"s1",role:"sales_supervisor" as const,name:"سرپرست" }, gm = {userId:"gm",role:"general_manager" as const,name:"مدیر"};
describe("map live demo", () => {
  it("returns only own permitted routes and recorded active visits to a visitor", () => {
    const data=buildMapLive(ds,visitor,null,now);
    expect(data.visitors.map(v=>v.id)).toEqual(["v1"]);
    expect(data.visitors[0].routePoints).toEqual([[51,32],[52,33]]);
    expect(data.visitors[0].activeVisits.map(v=>v.id)).toEqual(["visit1"]);
    expect(data.visitors[0].lastSample?.at).toBe("2026-12-04T08:00:00Z");
  });
  it("limits supervisors to team, managers can filter and reports last sample honestly", () => {
    expect(buildMapLive(ds,sup,null,now).visitors.map(v=>v.id)).toEqual(["v1"]);
    const second=buildMapLive(ds,gm,"v2",now).visitors[0];
    expect(second.activeVisits[0].customerName).toBe("ممنوع");
    expect(simulatedMapMarker(second,10)).toMatchObject({source:"sample",sampleAt:"2026-12-04T09:00:00Z"});
  });
  it("moves only the local illustration and handles a one-stop route", () => {
    const v=buildMapLive(ds,visitor,null,now).visitors[0];
    expect(simulatedMapMarker(v,0)?.lat).not.toBe(simulatedMapMarker(v,10)?.lat);
    expect(simulatedMapMarker(v,0)?.activeCount).toBe(1);
    expect(simulatedMapMarker({...v,status:"offline"},0)?.lat).toBe(simulatedMapMarker({...v,status:"offline"},100)?.lat);
    expect(simulatedMapMarker({...v,routePoints:[[51,32]]},15)).toMatchObject({lat:32,lng:51,source:"simulation"});
    expect(simulatedMapMarker({...v,routePoints:[],lastSample:null},15)).toBeNull();
  });
  it("requires auth and rejects unauthorized visitor filters", async () => {
    const req=(id?:string,q="")=>new NextRequest(`http://localhost/api/v1/map-360/live${q}`,{headers:id?{"x-demo-user-id":id}:{}});
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("user-vis-01","?visitorId=user-gm-01"))).status).toBe(403);
    const response=await GET(req("user-vis-01"));expect(response.status).toBe(200);
    const data=(await response.json()).data;expect(data.visitors.map((v:{id:string})=>v.id)).toEqual(["user-vis-01"]);
  });
});
