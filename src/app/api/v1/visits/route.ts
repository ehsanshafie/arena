import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, fail } from "@/lib/api-helpers";
import { requireAuth, isManager } from "@/lib/server-auth";
import { demoStore } from "@/infrastructure/mock/store";
import { canPlanCustomer } from "@/lib/visit-planning";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const visitor = auth.session.role === "visitor" ? ds.users.find(u => u.id === auth.session.userId && u.role === "visitor") : null;
  const visible = auth.session.role === "visitor" ? ds.visits.filter(v => v.visitorId === auth.session.userId && !!visitor && ds.customers.some(c => c.id === v.customerId && canPlanCustomer(visitor, c))) : ds.visits;
  const l = listQuery(visible as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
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
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = { ...parsed.data };
  // visitors may only register visits for themselves; managers may register for their team/any visitor
  if (session.role === "visitor") d.visitorId = session.userId;
  else if (!isManager(session.role) && session.role !== "operations_manager") d.visitorId = session.userId;
  const ds = demoStore.data;
  const visitor = ds.users.find(u => u.id === d.visitorId && u.role === "visitor");
  const customer = ds.customers.find(c => c.id === d.customerId);
  if (!visitor) return fail(404, "VISITOR_NOT_FOUND", "ویزیتور یافت نشد");
  if (session.role === "sales_supervisor" && visitor.supervisorId !== session.userId) return fail(403, "FORBIDDEN", "ویزیتور در تیم شما نیست");
  if (!customer) return fail(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد");
  if (!canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", "دسترسی برنامه‌ریزی برای این مشتری وجود ندارد");
  if (Number.isNaN(Date.parse(d.plannedAt))) return fail(422, "INVALID_DATE", "تاریخ ویزیت نامعتبر است");
  const visit = demoStore.mutate(ds2 => {
    const v = {
      id: `visit-${crypto.randomUUID()}`, visitorId: d.visitorId, customerId: d.customerId,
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
