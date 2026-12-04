import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { requireAuth, isManager, hasPermission } from "@/lib/server-auth";
import { canPlanCustomer } from "@/lib/visit-planning";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const v = ds.visits.find(v => v.id === id);
  if (!v) return notFound("ویزیت");
  if (auth.session.role === "visitor") {
    const visitor = ds.users.find(u => u.id === auth.session.userId && u.role === "visitor");
    const customer = ds.customers.find(c => c.id === v.customerId);
    if (v.visitorId !== auth.session.userId || !visitor || !customer || !canPlanCustomer(visitor, customer)) return notFound("ویزیت");
  }
  return ok({
    ...v,
    visitor: ds.users.find(u => u.id === v.visitorId) ?? null,
    customer: ds.customers.find(c => c.id === v.customerId) ?? null,
    order: ds.orders.find(o => o.id === v.orderId) ?? null,
  });
});

const patchSchema = z.object({
  status: z.enum(["planned","assigned","in_progress","completed","missed","cancelled","rescheduled"]).optional(),
  plannedAt: z.string().optional(),
  purpose: z.string().optional(),
  result: z.string().nullable().optional(),
  notes: z.string().optional(),
  followUpRequired: z.boolean().optional(),
  followUpDueAt: z.iso.datetime().optional(),
  visitorId: z.string().optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const current = demoStore.data.visits.find(v => v.id === id);
  if (!current) return notFound("ویزیت");
  if (session.role === "visitor") {
    const visitor = demoStore.data.users.find(u => u.id === session.userId && u.role === "visitor");
    const customer = demoStore.data.customers.find(c => c.id === current.customerId);
    if (!visitor || !customer || !canPlanCustomer(visitor, customer)) return notFound("ویزیت");
  }
  const isOwner = current.visitorId === session.userId;
  const elevated = isManager(session.role) || hasPermission(session.role, "visits.manage");
  if (!isOwner && !elevated) return fail(403, "FORBIDDEN", "فقط ثبت‌کنندهٔ ویزیت یا مدیر می‌تواند آن را ویرایش کند");
  // visitors may not reassign a visit to another visitor (checked after parsing)
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  if (!elevated && parsed.data.visitorId && parsed.data.visitorId !== session.userId)
    return fail(403, "FORBIDDEN", "ویزیتور نمی‌تواند ویزیت را به فرد دیگری واگذار کند");
  if (parsed.data.visitorId && parsed.data.visitorId !== current.visitorId) {
    const visitor = demoStore.data.users.find(u => u.id === parsed.data.visitorId && u.role === "visitor");
    const customer = demoStore.data.customers.find(c => c.id === current.customerId);
    if (!visitor || !customer) return fail(404, "VISITOR_NOT_FOUND", "ویزیتور یا مشتری یافت نشد");
    if (session.role === "sales_supervisor" && visitor.supervisorId !== session.userId) return fail(403, "FORBIDDEN", "ویزیتور در تیم شما نیست");
    if (!canPlanCustomer(visitor, customer)) return fail(403, "CUSTOMER_NOT_ALLOWED", "دسترسی برنامه‌ریزی برای این مشتری وجود ندارد");
  }
  if (parsed.data.plannedAt || parsed.data.status === "cancelled" || parsed.data.status === "rescheduled" || (parsed.data.visitorId && parsed.data.visitorId !== current.visitorId))
    return fail(409, "USE_VISIT_PLANNER", "برای تغییر زمان یا لغو ویزیت از تقویم برنامه‌ریزی استفاده کنید تا مسیر به‌روز بماند");
  if (parsed.data.followUpDueAt && (parsed.data.status !== "completed" || !parsed.data.followUpRequired))
    return fail(422, "INVALID_FOLLOW_UP", "تاریخ پیگیری فقط هنگام تکمیل ویزیت نیازمند پیگیری قابل ثبت است");
  if (parsed.data.followUpDueAt && current.completedAt)
    return fail(409, "VISIT_ALREADY_COMPLETED", "این ویزیت قبلاً تکمیل شده است؛ برای پیگیری جدید از بخش وظایف استفاده کنید");
  const updated = demoStore.mutate(ds => {
    const v = ds.visits.find(v => v.id === id);
    if (!v) return null;
    const d = parsed.data;
    if (d.status === "in_progress" && !v.startedAt) {
      v.startedAt = new Date().toISOString();
      const c = ds.customers.find(c => c.id === v.customerId);
      if (c?.lat != null) v.checkIn = { lat: c.lat, lng: c.lng ?? 0 };
    }
    if (d.status === "completed" && !v.completedAt) {
      v.completedAt = new Date().toISOString();
      const c = ds.customers.find(c => c.id === v.customerId);
      if (c) {
        if (c.lat != null && c.lng != null) v.checkOut = { lat: c.lat, lng: c.lng };
        c.lastVisitAt = v.completedAt;
        c.nextVisitAt = ds.visits.filter(other => other.id !== v.id && other.customerId === v.customerId && ["planned", "assigned"].includes(other.status) && other.plannedAt >= v.completedAt!).map(other => other.plannedAt).sort()[0] ?? null;
      }
      if (d.followUpRequired && d.followUpDueAt) {
        ds.tasks.push({ id: `task-${crypto.randomUUID()}`, title: `پیگیری ${c?.name ?? "مشتری"}`, description: d.notes ?? "پیگیری پس از ویزیت", visitorId: v.visitorId, customerId: v.customerId, visitId: v.id, priority: "medium", dueDate: d.followUpDueAt, status: "open", createdAt: v.completedAt, completedAt: null });
      }
      ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "visit.completed", message: "ویزیت با موفقیت تکمیل شد", visitorId: v.visitorId, customerId: v.customerId, createdAt: v.completedAt, demo: true });
    }
    const { followUpDueAt: _followUpDueAt, ...visitFields } = d;
    Object.assign(v, { ...visitFields, plannedAt: d.plannedAt ? new Date(d.plannedAt).toISOString() : v.plannedAt });
    return v;
  });
  return updated ? ok(updated) : notFound("ویزیت");
});
