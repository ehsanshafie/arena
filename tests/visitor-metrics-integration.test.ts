import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/v1/visitors/[id]/route";
import { demoStore } from "@/infrastructure/mock/store";
import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
it("uses confirmed sales and actual linked orders for the visitor profile metrics",async()=>{
 const id="user-vis-01", ds=demoStore.data, visits=ds.visits.filter(v=>v.visitorId===id), orders=ds.orders.filter(o=>o.visitorId===id), sales=orders.filter(o=>CONFIRMED_SALE_STATUSES.includes(o.status));
 const data=(await (await GET(new NextRequest(`http://localhost/api/v1/visitors/${id}`,{headers:{"x-demo-user-id":"user-gm-01"}}),{params:Promise.resolve({id})})).json()).data;
 const completed=visits.filter(v=>v.status==="completed");
 expect(data.stats.totalOrders).toBe(orders.length);
 expect(data.stats.totalSales).toBe(sales.reduce((sum,o)=>sum+o.total,0));
 expect(data.stats.conversionRate).toBe(completed.length ? Math.round(100*completed.filter(v=>sales.some(o=>o.visitId===v.id||o.id===v.orderId)).length/completed.length) : 0);
});

import { GET as reportVisitors } from "@/app/api/v1/reports/visitors/route";
import { GET as reportSales } from "@/app/api/v1/reports/sales/route";
it("reports respect the team boundary and agree with visitor profile metrics",async()=>{
 const request=(path:string,id:string)=>new NextRequest(`http://localhost/api/v1/reports/${path}`,{headers:{"x-demo-user-id":id}});
 expect((await reportSales(request("sales","user-vis-01"))).status).toBe(403);
 const data=(await (await reportVisitors(request("visitors","user-sup-01"))).json()).data;
 const team=demoStore.data.users.filter(u=>u.role==="visitor" && u.supervisorId==="user-sup-01");
 expect(data.visitors.map((v:{visitorId:string})=>v.visitorId).sort()).toEqual(team.map(u=>u.id).sort());
 const v=data.visitors[0]; const detail=(await (await GET(new NextRequest("http://localhost",{headers:{"x-demo-user-id":"user-sup-01"}}),{params:Promise.resolve({id:v.visitorId})})).json()).data;
 expect(v.sales).toBe(detail.stats.totalSales); expect(v.conversionRate).toBe(detail.stats.conversionRate);
});
