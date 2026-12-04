import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { normalizeSearch } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { can } from "@/lib/permissions";
export const GET = withErrors(async (req: NextRequest) => {
  const auth=requireAuth(req); if ("response" in auth) return auth.response;
  const q=normalizeSearch(req.nextUrl.searchParams.get("q") ?? "");
  if(q.length<2) return ok({visitors:[],customers:[],orders:[],visits:[],routes:[],tasks:[],products:[]});
  const ds=demoStore.data, scope=documentScope(ds,auth.session), m=(s:string)=>normalizeSearch(s).includes(q);
  return ok({
    visitors:can(auth.session.role,"visitors.view") ? ds.users.filter(u=>scope.visitor(u) && (m(u.name)||m(u.phone))).slice(0,5).map(({id,name,phone})=>({id,name,phone})) : [],
    customers:ds.customers.filter(c=>scope.customer(c)&&(m(c.name)||m(c.contactPerson)||c.phones.some(m)||m(c.address))).slice(0,6).map(({id,name,address})=>({id,name,address})),
    orders:ds.orders.filter(o=>scope.visit(o)&&m(o.code)).slice(0,5).map(({id,code,total})=>({id,code,total})),
    visits:ds.visits.filter(v=>scope.visit(v)&&(m(v.id)||m(v.purpose))).slice(0,5).map(({id,purpose})=>({id,purpose})),
    routes:ds.routes.filter(r=>scope.allowedOwner(r.visitorId)&&m(r.name)).slice(0,5).map(({id,name})=>({id,name})),
    tasks:ds.tasks.filter(t=>scope.task(t)&&m(t.title)).slice(0,5).map(({id,title})=>({id,title})),
    products:can(auth.session.role,"products.manage") ? ds.products.filter(p=>m(p.name)||m(p.sku)).slice(0,5).map(({id,name,sku})=>({id,name,sku})) : [],
  });
});
