import { NextRequest } from "next/server";
import { z } from "zod";
import { demoStore } from "@/infrastructure/mock/store";
import { fail, notFound, ok, parseBody, withErrors } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/server-auth";
import { tehranDateKey } from "@/lib/attendance";
import { businessTimeToIso, canPlanCustomer } from "@/lib/visit-planning";
import type { DemoDataset, SalesRoute, Visit } from "@/lib/types";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reschedule"), date: z.string(), time: z.string(), purpose: z.string().trim().min(2).max(120), expectedPlannedAt: z.iso.datetime(), requestId: z.string().min(8).max(100) }),
  z.object({ action: z.literal("cancel"), expectedPlannedAt: z.iso.datetime(), requestId: z.string().min(8).max(100) }),
]);
const activeVisit = (v: Visit) => !["cancelled", "missed", "rescheduled"].includes(v.status);
const clearEstimates = (route: SalesRoute) => { route.distanceKm = 0; route.durationMin = 0; route.simulated = true; };
function refreshNextVisit(ds: DemoDataset, customerId: string) {
  const customer = ds.customers.find(c => c.id === customerId);
  if (customer) customer.nextVisitAt = ds.visits.filter(v => v.customerId === customerId && ["planned", "assigned"].includes(v.status) && new Date(v.plannedAt).getTime() >= Date.now()).map(v => v.plannedAt).sort()[0] ?? null;
}
// Keep untimed stops in place; sort scheduled stops by time so the route matches visits.
function sortTimedStops(ds: DemoDataset, route: SalesRoute) {
  const visits = ds.visits.filter(v => v.visitorId === route.visitorId && activeVisit(v) && tehranDateKey(new Date(v.plannedAt)) === route.date.slice(0, 10));
  const visitTime = (customerId: string) => visits.filter(v => v.customerId === customerId).map(v => v.plannedAt).sort()[0];
  const timed = route.stops.filter(s => visitTime(s.customerId)).sort((a, b) => visitTime(a.customerId).localeCompare(visitTime(b.customerId)));
  let i = 0;
  route.stops = route.stops.map(s => visitTime(s.customerId) ? timed[i++] : s).map((s, index) => ({ ...s, sequence: index + 1, etaMinutes: null }));
  clearEstimates(route);
}

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const visit = ds.visits.find(v => v.id === id);
  if (!visit) return notFound("ویزیت");
  const visitor = ds.users.find(u => u.id === visit.visitorId && u.role === "visitor");
  if (!visitor) return notFound("ویزیتور");
  const allowed = auth.session.role === "visitor" ? auth.session.userId === visitor.id : auth.session.role === "sales_supervisor" ? visitor.supervisorId === auth.session.userId : auth.session.role === "general_manager";
  if (!allowed) return fail(403, "FORBIDDEN", "دسترسی به تغییر این برنامه وجود ندارد");
  const parsed = await parseBody(req, schema); if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  if (visit.lastPlanningEditId === d.requestId) return ok({ visit, replayed: true });
  if (visit.plannedAt !== d.expectedPlannedAt) return fail(409, "STALE_VISIT", "زمان این ویزیت تغییر کرده است؛ تقویم را دوباره بارگذاری کنید");
  if (!["planned", "assigned"].includes(visit.status) || visit.orderId) return fail(409, "VISIT_LOCKED", "فقط ویزیت شروع‌نشده و بدون سفارش قابل تغییر است");
  const oldDate = tehranDateKey(new Date(visit.plannedAt));
  const newAt = d.action === "reschedule" ? businessTimeToIso(d.date, d.time) : null;
  if (d.action === "reschedule" && !newAt) return fail(422, "INVALID_TIME", "تاریخ یا ساعت معتبر نیست");
  const customer = ds.customers.find(c => c.id === visit.customerId);
  if (!customer) return notFound("مشتری");
  if (d.action === "reschedule" && !canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", "دسترسی برنامه‌ریزی این مشتری تغییر کرده است؛ با مدیر تماس بگیرید");
  const newDate = d.action === "reschedule" ? d.date : oldDate;
  if (newAt) {
    if (ds.visits.some(v => v.id !== visit.id && v.visitorId === visitor.id && activeVisit(v) && v.customerId === visit.customerId && tehranDateKey(new Date(v.plannedAt)) === newDate)) return fail(409, "DUPLICATE_VISIT", "برای این مشتری در روز انتخابی ویزیت دیگری ثبت شده است");
    if (ds.visits.some(v => v.id !== visit.id && v.visitorId === visitor.id && activeVisit(v) && Math.floor(new Date(v.plannedAt).getTime() / 60000) === Math.floor(new Date(newAt).getTime() / 60000))) return fail(409, "TIME_CONFLICT", "این ساعت با ویزیت دیگری تداخل دارد");
  }
  const routes = (date: string) => ds.routes.filter(r => r.visitorId === visitor.id && r.date.slice(0, 10) === date && r.status !== "cancelled");
  const oldRoutes = routes(oldDate), newRoutes = newDate === oldDate ? oldRoutes : routes(newDate);
  if (oldRoutes.length > 1 || newRoutes.length > 1) return fail(409, "MULTIPLE_ROUTES", "چند مسیر برای این روز وجود دارد؛ ابتدا مسیرها را بررسی کنید");
  if ([...oldRoutes, ...newRoutes].some(r => !["planned", "assigned"].includes(r.status))) return fail(409, "ROUTE_LOCKED", "مسیر مبدأ یا مقصد شروع یا تکمیل شده است و نمی‌توان برنامه را تغییر داد");
  const result = demoStore.mutate(state => {
    const current = state.visits.find(v => v.id === visit.id)!;
    const oldRoute = oldRoutes[0] && state.routes.find(r => r.id === oldRoutes[0].id);
    if (d.action === "cancel") current.status = "cancelled";
    else { current.plannedAt = newAt!; current.purpose = d.purpose; }
    current.lastPlanningEditId = d.requestId;
    if (oldRoute && (d.action === "cancel" || oldDate !== newDate)) {
      const hasOther = state.visits.some(v => v.id !== current.id && v.visitorId === visitor.id && v.customerId === current.customerId && activeVisit(v) && tehranDateKey(new Date(v.plannedAt)) === oldDate);
      if (!hasOther) oldRoute.stops = oldRoute.stops.filter(s => s.customerId !== current.customerId);
      sortTimedStops(state, oldRoute);
      if (!oldRoute.stops.length) oldRoute.status = "cancelled";
    }
    if (d.action === "reschedule") {
      let newRoute = newRoutes[0] && state.routes.find(r => r.id === newRoutes[0].id);
      if (!newRoute) {
        newRoute = { id: `route-${crypto.randomUUID()}`, name: `برنامهٔ ${visitor.name}`, visitorId: visitor.id, date: newDate, startPoint: "شروع مسیر", endPoint: "پایان مسیر", stops: [], status: "assigned", distanceKm: 0, durationMin: 0, simulated: true, createdAt: new Date().toISOString() };
        state.routes.push(newRoute);
      }
      if (!newRoute.stops.some(s => s.customerId === current.customerId)) newRoute.stops.push({ customerId: current.customerId, sequence: newRoute.stops.length + 1, etaMinutes: null });
      sortTimedStops(state, newRoute);
    }
    refreshNextVisit(state, current.customerId);
    return current;
  });
  return ok({ visit: result, replayed: false });
});
