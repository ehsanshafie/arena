import { NextRequest } from "next/server";
import { z } from "zod";
import { demoStore } from "@/infrastructure/mock/store";
import { created, fail, notFound, ok, parseBody, withErrors } from "@/lib/api-helpers";
import { requireAuth, type ServerSession, featureViewGate } from "@/lib/server-auth";
import { ATTENDANCE_TIMEZONE, tehranDateKey } from "@/lib/attendance";
import { businessTimeToIso, canPlanCustomer, defaultPlanningAccess, isDateKey, isInsideVisitorTerritory } from "@/lib/visit-planning";
import { ORDER_STATUS_LABELS, TASK_STATUS_LABELS, VISIT_STATUS_LABELS, type User } from "@/lib/types";

function allowedTarget(session: ServerSession, visitor: User) {
  return session.role === "visitor" ? visitor.id === session.userId : session.role === "sales_supervisor" ? visitor.supervisorId === session.userId : ["general_manager", "operations_manager"].includes(session.role);
}
export const GET = withErrors(async (req: NextRequest) => {
  const viewGate = featureViewGate("visit_planner")(req); if (viewGate) return viewGate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const sp = req.nextUrl.searchParams;
  const id = auth.session.role === "visitor" ? auth.session.userId : sp.get("visitor_id");
  const ds = demoStore.data;
  const visitor = ds.users.find(u => u.id === id && u.role === "visitor");
  if (!visitor) return notFound("ویزیتور");
  if (!allowedTarget(auth.session, visitor)) return fail(403, "FORBIDDEN", "دسترسی به برنامهٔ این ویزیتور ندارید");
  const from = sp.get("from") ?? "", to = sp.get("to") ?? "";
  if (!isDateKey(from) || !isDateKey(to) || from > to || Date.parse(to) - Date.parse(from) > 62 * 86400000) return fail(422, "INVALID_RANGE", "بازهٔ تقویم نامعتبر است");
  const within = (date: string) => date >= from && date <= to;
  const customerVisible = (id: string | null | undefined) => auth.session.role !== "visitor" || !id || ds.customers.some(c => c.id === id && canPlanCustomer(visitor, c));
  const dateOf = (iso: string) => tehranDateKey(new Date(iso));
  const name = (id: string | null | undefined) => ds.customers.find(c => c.id === id)?.name ?? "مشتری";
  const events = [
    ...ds.visits.filter(v => v.visitorId === visitor.id && customerVisible(v.customerId) && within(dateOf(v.plannedAt))).map(v => ({ id: `visit-${v.id}`, date: dateOf(v.plannedAt), at: v.plannedAt, type: "visit", title: name(v.customerId), detail: `${v.purpose} · ${VISIT_STATUS_LABELS[v.status]}`, href: `/visits/${v.id}`, visitId: v.id, status: v.status, purpose: v.purpose, orderId: v.orderId })),
    ...ds.tasks.filter(t => t.visitorId === visitor.id && customerVisible(t.customerId) && within(dateOf(t.dueDate))).map(t => ({ id: `task-${t.id}`, date: dateOf(t.dueDate), at: t.dueDate, type: "task", title: t.title, detail: `پیگیری · ${TASK_STATUS_LABELS[t.status]}`, href: "/tasks" })),
    ...ds.orders.filter(o => o.visitorId === visitor.id && customerVisible(o.customerId) && within(dateOf(o.createdAt))).map(o => ({ id: `order-${o.id}`, date: dateOf(o.createdAt), at: o.createdAt, type: "order", title: `سفارش ${o.code} · ${name(o.customerId)}`, detail: ORDER_STATUS_LABELS[o.status], href: `/orders/${o.id}` })),
    ...ds.routes.filter(r => r.visitorId === visitor.id && within(r.date.slice(0, 10))).map(r => ({ id: `route-${r.id}`, date: r.date.slice(0, 10), at: null, type: "route", title: r.name, detail: `مسیر · ${r.stops.length} مقصد`, href: null })),
    ...ds.activities.filter(a => a.visitorId === visitor.id && customerVisible(a.customerId) && within(dateOf(a.createdAt))).map(a => ({ id: `activity-${a.id}`, date: dateOf(a.createdAt), at: a.createdAt, type: "activity", title: a.message, detail: "رویداد ثبت‌شدهٔ دمو", href: null })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? "").localeCompare(b.at ?? ""));
  return ok({ visitor: { id: visitor.id, name: visitor.name, territoryIds: visitor.territoryIds }, policy: visitor.visitPlanningAccess ?? defaultPlanningAccess, timezone: ATTENDANCE_TIMEZONE, customers: ds.customers.filter(c => canPlanCustomer(visitor, c)).map(c => ({ id: c.id, name: c.name, address: c.address, category: c.category, territoryId: c.territoryId, lat: c.lat, lng: c.lng, inside: isInsideVisitorTerritory(visitor, c) })), events });
});

const schema = z.object({ visitorId: z.string().min(1), date: z.string(), requestId: z.string().min(8).max(100), stops: z.array(z.object({ customerId: z.string().min(1), time: z.string(), purpose: z.string().trim().min(2).max(120) })).min(1).max(50) });
export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (auth.session.role === "operations_manager") return fail(403, "FORBIDDEN", "این نقش دسترسی ثبت برنامهٔ ویزیت ندارد");
  const parsed = await parseBody(req, schema); if ("response" in parsed) return parsed.response;
  const d = parsed.data, ds = demoStore.data;
  const visitor = ds.users.find(u => u.id === d.visitorId && u.role === "visitor");
  if (!visitor) return notFound("ویزیتور");
  if (!allowedTarget(auth.session, visitor)) return fail(403, "FORBIDDEN", "دسترسی به برنامهٔ این ویزیتور ندارید");
  const replay = ds.visits.filter(v => v.planningRequestId === d.requestId && v.visitorId === visitor.id);
  if (replay.length) return ok({ visits: replay, replayed: true });
  if (!isDateKey(d.date)) return fail(422, "INVALID_DATE", "تاریخ انتخاب‌شده معتبر نیست");
  const planned = d.stops.map(stop => ({ ...stop, plannedAt: businessTimeToIso(d.date, stop.time) }));
  if (planned.some(p => !p.plannedAt)) return fail(422, "INVALID_TIME", "تاریخ یا ساعت معتبر نیست");
  if (new Set(planned.map(p => p.customerId)).size !== planned.length) return fail(422, "DUPLICATE_CUSTOMER", "هر مشتری فقط یک بار در این برنامه قابل انتخاب است");
  if (planned.some((p, i) => i > 0 && p.time <= planned[i - 1].time)) return fail(422, "INVALID_ORDER", "ساعت مراجعه‌ها باید مطابق ترتیب مقصدها افزایشی باشد");
  for (const stop of planned) {
    const customer = ds.customers.find(c => c.id === stop.customerId);
    if (!customer) return fail(404, "CUSTOMER_NOT_FOUND", "مشتری انتخاب‌شده پیدا نشد");
    if (!canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", `دسترسی برنامه‌ریزی برای «${customer.name}» وجود ندارد`);
    if (ds.visits.some(v => v.visitorId === visitor.id && v.customerId === customer.id && !["cancelled", "missed", "rescheduled"].includes(v.status) && tehranDateKey(new Date(v.plannedAt)) === d.date)) return fail(409, "DUPLICATE_VISIT", `برای «${customer.name}» در این روز ویزیت ثبت شده است`);
    if (ds.visits.some(v => v.visitorId === visitor.id && !["cancelled", "missed", "rescheduled"].includes(v.status) && Math.floor(new Date(v.plannedAt).getTime() / 60000) === Math.floor(new Date(stop.plannedAt!).getTime() / 60000))) return fail(409, "TIME_CONFLICT", `ساعت ${stop.time} با ویزیت دیگری تداخل دارد`);
  }
  const routes = ds.routes.filter(r => r.visitorId === visitor.id && r.date.slice(0, 10) === d.date && r.status !== "cancelled");
  if (routes.length > 1) return fail(409, "MULTIPLE_ROUTES", "چند مسیر برای این روز وجود دارد؛ ابتدا مسیرها را در بخش مدیریت مسیر بررسی کنید");
  if (routes.some(r => !["planned", "assigned"].includes(r.status))) return fail(409, "ROUTE_LOCKED", "مسیر این روز شروع یا تکمیل شده و قابل تغییر نیست");
  const existingRouteCustomers = new Set(routes[0]?.stops.map(stop => stop.customerId) ?? []);
  const existingTimes = ds.visits.filter(v => v.visitorId === visitor.id && existingRouteCustomers.has(v.customerId) && !["cancelled", "missed", "rescheduled"].includes(v.status) && tehranDateKey(new Date(v.plannedAt)) === d.date).map(v => v.plannedAt).sort();
  if (existingTimes.length && planned[0].plannedAt! <= existingTimes[existingTimes.length - 1]) return fail(409, "ROUTE_ORDER_CONFLICT", "مقصدهای جدید به انتهای مسیر افزوده می‌شوند؛ ساعت آن‌ها باید پس از مقصدهای مسیر موجود باشد");
  const result = demoStore.mutate(state => {
    let route = state.routes.find(r => r.id === routes[0]?.id);
    if (!route) {
      route = { id: `route-${crypto.randomUUID()}`, name: `برنامهٔ ${visitor.name}`, visitorId: visitor.id, date: d.date, startPoint: "شروع مسیر", endPoint: "پایان مسیر", stops: [], status: "assigned", distanceKm: 0, durationMin: 0, simulated: true, createdAt: new Date().toISOString() };
      state.routes.push(route);
    }
    // New selections are appended in the chosen order even if they were already
    // unvisited stops on the existing route; preserve the other stops in order.
    const selectedCustomers = new Set(planned.map(stop => stop.customerId));
    route.stops = route.stops.filter(stop => !selectedCustomers.has(stop.customerId)).map((stop, index) => ({ ...stop, sequence: index + 1, etaMinutes: null }));
    const added = planned.map(stop => {
      const visit = { id: `visit-${crypto.randomUUID()}`, visitorId: visitor.id, customerId: stop.customerId, plannedAt: stop.plannedAt!, startedAt: null, completedAt: null, status: "planned" as const, purpose: stop.purpose, result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false, planningRequestId: d.requestId };
      state.visits.push(visit);
      const customer = state.customers.find(c => c.id === stop.customerId)!;
      if (!customer.nextVisitAt || visit.plannedAt < customer.nextVisitAt) customer.nextVisitAt = visit.plannedAt;
      route!.stops.push({ customerId: stop.customerId, sequence: route!.stops.length + 1, etaMinutes: null });
      return visit;
    });
    route.distanceKm = 0; route.durationMin = 0; route.simulated = true;
    return { visits: added, routeId: route.id, replayed: false };
  });
  return created(result);
});
