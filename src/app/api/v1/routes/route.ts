import { documentScope } from "@/lib/document-scope";
import { requireAuth, routesViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { canPlanCustomer } from "@/lib/visit-planning";
import { routesManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = routesViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const l = listQuery(ds.routes.filter(r => scope.allowedOwner(r.visitorId)) as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (r, sp) => {
      const v = sp.get("visitor_id"); if (v && r.visitorId !== v) return false;
      const d = sp.get("date"); if (d && !String(r.date).startsWith(d)) return false;
      const st = sp.get("status"); if (st && r.status !== st) return false;
      return true;
    },
    searchFields: ["name", "startPoint", "endPoint"],
    sortDefault: "date", perPageDefault: 20,
  });
  return ok(l.items, apiMeta(l));
});

const createSchema = z.object({
  name: z.string().min(2),
  visitorId: z.string(),
  date: z.string().min(10),
  startPoint: z.string().min(2).default("انبار مرکزی چراغستان — خیابان جی"),
  endPoint: z.string().min(2).default("انبار مرکزی چراغستان"),
  stopCustomerIds: z.array(z.string()).default([]),
  distanceKm: z.number().min(0).default(0),
  durationMin: z.number().min(0).default(0),
  simulated: z.boolean().default(false),
});
export const POST = withErrors(async (req: NextRequest) => {
  const gate = routesManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  const visitor = ds.users.find(u => u.id === d.visitorId && u.role === "visitor");
  if (!visitor) return fail(404, "VISITOR_NOT_FOUND", "ویزیتور یافت نشد");
  for (const id of d.stopCustomerIds) {
    const customer = ds.customers.find(c => c.id === id);
    if (!customer) return fail(404, "CUSTOMER_NOT_FOUND", "مشتری مقصد یافت نشد");
    if (!canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", "دسترسی برنامه‌ریزی برای یکی از مقصدها وجود ندارد");
  }
  const route = demoStore.mutate(ds2 => {
    const r = {
      id: `route-${Date.now().toString(36)}`, name: d.name, visitorId: d.visitorId, date: d.date.slice(0, 10),
      startPoint: d.startPoint, endPoint: d.endPoint,
      stops: d.stopCustomerIds.map((customerId, i) => ({ customerId, sequence: i + 1, etaMinutes: (i + 1) * 45 })),
      status: "assigned" as const, distanceKm: d.distanceKm, durationMin: d.durationMin,
      simulated: d.simulated, createdAt: new Date().toISOString(),
    };
    ds2.routes.push(r);
    return r;
  });
  return created(route);
});
