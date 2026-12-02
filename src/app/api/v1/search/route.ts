import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { normalizeSearch } from "@/lib/api-helpers";

export const GET = withErrors(async (req: NextRequest) => {
  const q = normalizeSearch(req.nextUrl.searchParams.get("q") ?? "");
  if (q.length < 2) return ok({ visitors: [], customers: [], orders: [], visits: [], routes: [], tasks: [] });
  const ds = demoStore.data;
  const m = (s: string) => normalizeSearch(s).includes(q);
  const visitors = ds.users.filter(u => u.role === "visitor" && (m(u.name) || m(u.phone))).slice(0, 5);
  const customers = ds.customers.filter(c => m(c.name) || m(c.contactPerson) || c.phones.some(m) || m(c.address)).slice(0, 6);
  const orders = ds.orders.filter(o => m(o.code)).slice(0, 5);
  const visits = ds.visits.filter(v => m(v.id) || m(v.purpose)).slice(0, 5);
  const routes = ds.routes.filter(r => m(r.name)).slice(0, 5);
  const tasks = ds.tasks.filter(t => m(t.title)).slice(0, 5);
  return ok({ visitors, customers, orders, visits, routes, tasks });
});
