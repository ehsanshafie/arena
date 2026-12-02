import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const ds = demoStore.data;
  const l = listQuery(ds.visits as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (v, sp) => {
      const st = sp.get("status"); if (st && v.status !== st) return false;
      const vis = sp.get("visitor_id"); if (vis && v.visitorId !== vis) return false;
      const cust = sp.get("customer_id"); if (cust && v.customerId !== cust) return false;
      const date = sp.get("date"); if (date && !String(v.plannedAt).startsWith(date)) return false;
      return true;
    },
    searchFields: ["purpose", "result", "notes"],
    sortDefault: "plannedAt", perPageDefault: 25,
  });
  return ok(l.items, apiMeta(l));
});

const createSchema = z.object({
  visitorId: z.string().min(1),
  customerId: z.string().min(1),
  plannedAt: z.string().min(10),
  purpose: z.string().min(2),
  notes: z.string().optional().default(""),
});
export const POST = withErrors(async (req: NextRequest) => {
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  if (!ds.users.some(u => u.id === d.visitorId)) return new Response(JSON.stringify({ success: false, error: { code: "VISITOR_NOT_FOUND", message: "ویزیتور یافت نشد" } }), { status: 404, headers: { "content-type": "application/json" } });
  if (!ds.customers.some(c => c.id === d.customerId)) return new Response(JSON.stringify({ success: false, error: { code: "CUSTOMER_NOT_FOUND", message: "مشتری یافت نشد" } }), { status: 404, headers: { "content-type": "application/json" } });
  const visit = demoStore.mutate(ds2 => {
    const v = {
      id: `visit-${Date.now().toString(36)}`, visitorId: d.visitorId, customerId: d.customerId,
      plannedAt: new Date(d.plannedAt).toISOString(), startedAt: null, completedAt: null,
      status: "planned" as const, purpose: d.purpose, result: null, notes: d.notes,
      checkIn: null, checkOut: null, orderId: null, followUpRequired: false,
    };
    ds2.visits.push(v);
    const c = ds2.customers.find(c => c.id === d.customerId)!;
    if (!c.nextVisitAt || v.plannedAt < c.nextVisitAt) c.nextVisitAt = v.plannedAt;
    return v;
  });
  return created(visit);
});
