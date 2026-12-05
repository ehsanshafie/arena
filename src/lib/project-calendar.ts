import { ATTENDANCE_TIMEZONE, attendanceRecordUserId, tehranDateKey } from "@/lib/attendance";
import { notificationTarget } from "@/lib/document-links";
import { notificationBelongsToVisitor } from "@/lib/notification-scope";
import { can } from "@/lib/permissions";
import { canPlanCustomer, isDateKey } from "@/lib/visit-planning";
import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import { ATTENDANCE_STATUS_LABELS, ORDER_STATUS_LABELS, ROUTE_STATUS_LABELS, TASK_STATUS_LABELS, VISIT_STATUS_LABELS, type DemoDataset, type User } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";

export type CalendarKind = "visit" | "order" | "attendance" | "task" | "route" | "customer" | "activity" | "notification" | "promotion" | "form" | "staff" | "report" | "settings";
export const CALENDAR_LABELS: Record<CalendarKind, string> = { visit: "ویزیت", order: "سفارش و فروش", attendance: "حضور و غیاب", task: "وظیفه و پیگیری", route: "مسیر", customer: "مشتری", activity: "فعالیت", notification: "هشدار", promotion: "کمپین", form: "فرم ویزیت", staff: "پرسنل", report: "گزارش", settings: "تنظیمات" };
export interface CalendarEvent { id: string; date: string; at: string | null; kind: CalendarKind; title: string; detail: string; actorId: string | null; actorName: string | null; href: string | null; issue?: boolean; amount?: number; sale?: boolean }
export interface CalendarData { timezone: string; scope: "self" | "team" | "all"; people: Array<{ id: string; name: string; role: User["role"] }>; events: CalendarEvent[] }
export function calendarPeople(ds: DemoDataset, session: ServerSession): User[] {
  return ds.users.filter(u => session.role === "visitor" ? u.id === session.userId : session.role === "sales_supervisor" ? u.id === session.userId || u.supervisorId === session.userId : true);
}
/** Build explicitly dated milestones only; no synthetic absence, underperformance, or external holidays. */
export function buildProjectCalendar(ds: DemoDataset, session: ServerSession, from: string, to: string, personId: string | null): CalendarData {
  const scope = session.role === "visitor" ? "self" : session.role === "sales_supervisor" ? "team" : "all";
  const people = calendarPeople(ds, session), allowedIds = new Set(people.map(u => u.id));
  const selectedIds = personId ? new Set([personId]) : allowedIds;
  const owner = (id: string | null | undefined) => !!id && allowedIds.has(id) && selectedIds.has(id);
  const me = ds.users.find(u => u.id === session.userId && u.role === "visitor");
  const customerAllowed = (id: string | null | undefined) => !id || session.role !== "visitor" || (!!me && ds.customers.some(c => c.id === id && canPlanCustomer(me, c)));
  const customerName = (id: string | null | undefined) => ds.customers.find(c => c.id === id)?.name ?? "مشتری";
  const name = (id: string | null | undefined) => people.find(p => p.id === id)?.name ?? null;
  const events: CalendarEvent[] = [];
  const emit = (event: Omit<CalendarEvent, "date" | "at" | "actorName"> & { at?: string | null; date?: string }) => {
    let date = event.date;
    if (!date && event.at && Number.isFinite(Date.parse(event.at))) date = tehranDateKey(new Date(event.at));
    if (!date || !isDateKey(date) || date < from || date > to) return;
    const at = event.at && Number.isFinite(Date.parse(event.at)) ? event.at : null;
    events.push({ ...event, date, at, actorName: name(event.actorId) });
  };
  for (const v of ds.visits) if (owner(v.visitorId) && customerAllowed(v.customerId)) {
    const common = { kind: "visit" as const, actorId: v.visitorId, href: `/visits/${v.id}` };
    emit({ ...common, id: `visit-plan-${v.id}`, at: v.plannedAt, title: `مراجعهٔ برنامه‌ریزی‌شده · ${customerName(v.customerId)}`, detail: `${v.purpose} · وضعیت فعلی: ${VISIT_STATUS_LABELS[v.status]}` });
    if (v.startedAt) emit({ ...common, id: `visit-start-${v.id}`, at: v.startedAt, title: `شروع ویزیت · ${customerName(v.customerId)}`, detail: "زمان ثبت‌شدهٔ شروع ویزیت" });
    if (v.completedAt) emit({ ...common, id: `visit-end-${v.id}`, at: v.completedAt, title: `پایان ویزیت · ${customerName(v.customerId)}`, detail: v.result || "زمان ثبت‌شدهٔ پایان ویزیت" });
  }
  for (const o of ds.orders) if (owner(o.visitorId) && customerAllowed(o.customerId)) {
    const common = { kind: "order" as const, actorId: o.visitorId, href: `/orders/${o.id}` };
    emit({ ...common, id: `order-created-${o.id}`, at: o.createdAt, title: `ثبت سفارش ${o.code} · ${customerName(o.customerId)}`, detail: `وضعیت فعلی: ${ORDER_STATUS_LABELS[o.status]}`, amount: o.total, sale: CONFIRMED_SALE_STATUSES.includes(o.status) });
    (o.statusHistory ?? []).forEach((h, i) => { if (i === 0 && h.at === o.createdAt) return; emit({ ...common, id: `order-status-${o.id}-${i}`, at: h.at, title: `وضعیت سفارش ${o.code} · ${customerName(o.customerId)}`, detail: ORDER_STATUS_LABELS[h.status] }); });
    if (o.approvedAt && !(o.statusHistory ?? []).some(h => h.status === "approved")) emit({ ...common, id: `order-approved-${o.id}`, at: o.approvedAt, title: `تأیید سفارش ${o.code} · ${customerName(o.customerId)}`, detail: "زمان ثبت‌شدهٔ تأیید سفارش" });
  }
  for (const t of ds.tasks) if (owner(t.visitorId) && customerAllowed(t.customerId)) {
    const common = { kind: "task" as const, actorId: t.visitorId, href: `/tasks/${t.id}` };
    emit({ ...common, id: `task-created-${t.id}`, at: t.createdAt, title: `ایجاد وظیفه · ${t.title}`, detail: "زمان ثبت وظیفه" });
    emit({ ...common, id: `task-due-${t.id}`, at: t.dueDate, title: `سررسید · ${t.title}`, detail: `وضعیت فعلی: ${TASK_STATUS_LABELS[t.status]}` });
    if (t.completedAt) emit({ ...common, id: `task-done-${t.id}`, at: t.completedAt, title: `انجام وظیفه · ${t.title}`, detail: "زمان ثبت‌شدهٔ تکمیل" });
  }
  for (const r of ds.routes) if (owner(r.visitorId)) {
    const common = { kind: "route" as const, actorId: r.visitorId, href: `/routes/${r.id}` };
    emit({ ...common, id: `route-${r.id}`, date: r.date.slice(0, 10), title: `مسیر روز · ${r.name}`, detail: `${ROUTE_STATUS_LABELS[r.status]} · ${r.stops.filter(stop => customerAllowed(stop.customerId)).length} مقصد قابل مشاهده` });
    emit({ ...common, id: `route-created-${r.id}`, at: r.createdAt, title: `ثبت مسیر · ${r.name}`, detail: "زمان ایجاد مسیر" });
  }
  for (const p of people) if (owner(p.id) && p.hireDate) emit({ id: `staff-hired-${p.id}`, kind: "staff", date: p.hireDate.slice(0, 10), title: `تاریخ استخدام · ${p.name}`, detail: "تاریخ ثبت‌شده در پروندهٔ پرسنل", actorId: p.id, href: p.role === "visitor" && session.role !== "visitor" ? `/visitors/${p.id}` : null });
  for (const record of ds.attendance) {
    const id = attendanceRecordUserId(record); if (!owner(id)) continue;
    const issue = ["late", "early_departure", "absent"].includes(record.status) || (record.lateMinutes ?? 0) > 0 || (record.earlyDepartureMinutes ?? 0) > 0;
    const notes = [ATTENDANCE_STATUS_LABELS[record.status], record.lateMinutes ? `تأخیر ${record.lateMinutes} دقیقه` : "", record.earlyDepartureMinutes ? `خروج زودتر ${record.earlyDepartureMinutes} دقیقه` : "", record.simulated ? "نمونهٔ دمو" : "ثبت‌شده"].filter(Boolean).join(" · ");
    const clock = (at: string | null) => at && Number.isFinite(Date.parse(at)) ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: ATTENDANCE_TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at)) : "ثبت نشده";
    emit({ id: `attendance-${record.id}`, kind: "attendance", date: record.date, at: record.checkIn, title: `حضور و غیاب · ${name(id) ?? "کاربر"}`, detail: `${notes} · ورود ${clock(record.checkIn)} · خروج ${clock(record.checkOut)}`, actorId: id, href: "/attendance", issue });
    if (record.checkOut && Number.isFinite(Date.parse(record.checkOut)) && tehranDateKey(new Date(record.checkOut)) !== record.date) emit({ id: `attendance-checkout-${record.id}`, kind: "attendance", at: record.checkOut, title: `خروج ثبت‌شده · ${name(id) ?? "کاربر"}`, detail: notes, actorId: id, href: "/attendance", issue });
  }
  for (const c of ds.customers) if (customerAllowed(c.id) && (scope === "all" && !personId || owner(c.createdBy) || owner(c.assignedVisitorId))) emit({ id: `customer-${c.id}`, kind: "customer", at: c.createdAt, title: `مشتری جدید · ${c.name}`, detail: "تاریخ ایجاد پرونده", actorId: owner(c.createdBy) ? c.createdBy : owner(c.assignedVisitorId) ? c.assignedVisitorId : null, href: `/customers/${c.id}` });
  const mirrored = new Set(["visit.started", "visit.completed", "order.created", "order.approved", "order.rejected", "order.processing", "order.completed", "order.cancelled", "attendance.checkin", "attendance.checkout", "task.completed", "route.created", "customer.created"]);
  for (const a of ds.activities) if (!mirrored.has(a.type) && customerAllowed(a.customerId) && (owner(a.visitorId) || (scope === "all" && !personId && !a.visitorId))) emit({ id: `activity-${a.id}`, kind: "activity", at: a.createdAt, title: a.message, detail: "فعالیت ثبت‌شدهٔ دمو", actorId: a.visitorId ?? null, href: null });
  for (const f of ds.visitFormResponses) if (owner(f.visitorId) && customerAllowed(f.customerId) && (!f.visitId || ds.visits.some(v => v.id === f.visitId && owner(v.visitorId) && customerAllowed(v.customerId)))) emit({ id: `form-${f.id}`, kind: "form", at: f.submittedAt, title: `فرم ویزیت · ${customerName(f.customerId)}`, detail: "زمان ثبت پاسخ فرم", actorId: f.visitorId, href: f.visitId ? `/visits/${f.visitId}` : null });
  for (const n of ds.notifications) {
    const owners = people.filter(p => p.role === "visitor" && (n.entityType === "customer"
      ? ds.customers.some(c => c.id === n.entityId && (c.assignedVisitorId === p.id || c.createdBy === p.id))
      : notificationBelongsToVisitor(n, p.id, ds)));
    const match = owners.find(p => owner(p.id));
    if (!(match || (scope === "all" && !personId))) continue;
    let relatedCustomer: string | undefined;
    if (n.entityType === "customer") relatedCustomer = n.entityId;
    if (n.entityType === "visit") relatedCustomer = ds.visits.find(v => v.id === n.entityId)?.customerId;
    if (n.entityType === "order") relatedCustomer = ds.orders.find(o => o.id === n.entityId)?.customerId;
    if (n.entityType === "task") relatedCustomer = ds.tasks.find(t => t.id === n.entityId)?.customerId ?? undefined;
    if (!customerAllowed(relatedCustomer)) continue;
    emit({ id: `notification-${n.id}`, kind: "notification", at: n.createdAt, title: n.title, detail: n.body, actorId: match?.id ?? null, href: notificationTarget(ds, session, n) ?? "/notifications" });
  }
  if (!personId && can(session.role, "settings.view")) for (const p of ds.promotions) {
    if (p.startsAt) emit({ id: `promotion-start-${p.id}`, kind: "promotion", at: p.startsAt, title: `آغاز کمپین · ${p.name}`, detail: p.active ? "فعال" : "غیرفعال", actorId: null, href: "/promotions" });
    if (p.endsAt) emit({ id: `promotion-end-${p.id}`, kind: "promotion", at: p.endsAt, title: `پایان کمپین · ${p.name}`, detail: p.active ? "فعال" : "غیرفعال", actorId: null, href: "/promotions" });
  }
  if (can(session.role, "reports.view")) for (const template of ds.reportTemplates ?? []) {
    // Old snapshots store creator names, not IDs: never guess an ambiguous owner.
    const creators = ds.users.filter(u => u.name === template.createdBy);
    const creatorId = creators.length === 1 ? creators[0].id : null;
    if (owner(creatorId) || (scope === "all" && !personId)) emit({ id: `report-template-${template.id}`, kind: "report", at: template.createdAt, title: `الگوی گزارش · ${template.name}`, detail: "زمان ثبت الگوی گزارش", actorId: owner(creatorId) ? creatorId : null, href: "/reports" });
  }
  if (!personId && can(session.role, "settings.view")) {
    for (const rule of ds.automationRules ?? []) {
      emit({ id: `rule-created-${rule.id}`, kind: "settings", at: rule.createdAt, title: `قاعدهٔ هشدار · ${rule.name}`, detail: "زمان ایجاد قاعده", actorId: null, href: "/settings" });
      if (rule.updatedAt && rule.updatedAt !== rule.createdAt) emit({ id: `rule-updated-${rule.id}`, kind: "settings", at: rule.updatedAt, title: `ویرایش قاعده · ${rule.name}`, detail: "آخرین زمان تغییر قاعده", actorId: null, href: "/settings" });
    }
    for (const form of ds.visitFormDefinitions ?? []) {
      emit({ id: `formdef-created-${form.id}`, kind: "settings", at: form.createdAt, title: `تعریف فرم · ${form.name}`, detail: "زمان ایجاد فرم ویزیت", actorId: null, href: "/settings" });
      if (form.updatedAt && form.updatedAt !== form.createdAt) emit({ id: `formdef-updated-${form.id}`, kind: "settings", at: form.updatedAt, title: `ویرایش فرم · ${form.name}`, detail: "آخرین زمان تغییر تعریف فرم", actorId: null, href: "/settings" });
    }
    for (const field of ds.customerFieldDefinitions ?? []) if (field.updatedAt) emit({ id: `field-updated-${field.id}`, kind: "settings", at: field.updatedAt, title: `فیلد مشتری · ${field.label}`, detail: "آخرین زمان تغییر تعریف فیلد", actorId: null, href: "/settings" });
  }
  events.sort((a,b) => a.date.localeCompare(b.date) || (a.at ?? "").localeCompare(b.at ?? "") || a.id.localeCompare(b.id));
  return { timezone: ATTENDANCE_TIMEZONE, scope, people: people.map(({id,name,role}) => ({id,name,role})), events };
}
