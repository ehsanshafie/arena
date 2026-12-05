// Dashboard analytics for the demo dataset. Business days use the configured attendance timezone.
import type { DemoDataset, Order } from "@/lib/types";
import { ATTENDANCE_TIMEZONE, tehranDateKey } from "@/lib/attendance";
import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import { formatJalaliDate } from "@/lib/jalali";

export type RangeKey = "today" | "yesterday" | "7d" | "30d";
export interface DashboardFilters { range?: RangeKey; visitorId?: string | null; territoryId?: string | null; supervisorId?: string | null; }

const shiftDateKey = (key: string, days: number) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
// Resolve local midnight without relying on the server's timezone, including offset transitions.
function startOfBusinessDay(key: string): Date {
  const target = Date.parse(`${key}T00:00:00Z`);
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: ATTENDANCE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  let result = target;
  for (let i = 0; i < 3; i++) {
    const p = Object.fromEntries(formatter.formatToParts(new Date(result)).map(part => [part.type, part.value]));
    const represented = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
    result += target - represented;
  }
  return new Date(result);
}

export const rangeBounds = (range: RangeKey, now: Date = new Date()): { from: Date; to: Date } => {
  const today = tehranDateKey(now);
  const lastDay = shiftDateKey(today, range === "yesterday" ? -1 : 0);
  const firstDay = shiftDateKey(lastDay, range === "7d" ? -6 : range === "30d" ? -29 : 0);
  return { from: startOfBusinessDay(firstDay), to: new Date(startOfBusinessDay(shiftDateKey(lastDay, 1)).getTime() - 1) };
};
const inRange = (iso: string | null, from: Date, to: Date) => !!iso && new Date(iso).getTime() >= from.getTime() && new Date(iso).getTime() <= to.getTime();
// Only approved and later stages count as confirmed sales; recorded by order creation date.
const salesOrders = (orders: Order[]) => orders.filter(o => CONFIRMED_SALE_STATUSES.includes(o.status));

export function computeDashboard(ds: DemoDataset, filters: DashboardFilters = {}, now: Date = new Date()) {
  const range = filters.range ?? "today";
  const { from, to } = rangeBounds(range, now);
  const visitors = ds.users.filter(u => u.role === "visitor" && (!filters.visitorId || u.id === filters.visitorId) && (!filters.supervisorId || u.supervisorId === filters.supervisorId) && (!filters.territoryId || u.territoryIds.includes(filters.territoryId)));
  const visitorIds = new Set(visitors.map(v => v.id));
  const customersOfTerritory = filters.territoryId ? new Set(ds.customers.filter(c => c.territoryId === filters.territoryId).map(c => c.id)) : null;
  const matchCustomer = (id: string) => !customersOfTerritory || customersOfTerritory.has(id);
  const visits = ds.visits.filter(v => visitorIds.has(v.visitorId) && matchCustomer(v.customerId));
  const orders = ds.orders.filter(o => visitorIds.has(o.visitorId) && matchCustomer(o.customerId));
  const rangeVisits = visits.filter(v => inRange(v.plannedAt, from, to));
  const completedVisits = rangeVisits.filter(v => v.status === "completed");
  const pendingVisits = rangeVisits.filter(v => ["planned", "assigned", "in_progress"].includes(v.status));
  const missedVisits = rangeVisits.filter(v => ["missed", "cancelled"].includes(v.status));
  const rangeOrders = orders.filter(o => inRange(o.createdAt, from, to));
  const confirmedOrders = salesOrders(rangeOrders);
  const customerScope = ds.customers.filter(c => matchCustomer(c.id) && visitorIds.has(c.createdBy));
  const { from: last30 } = rangeBounds("30d", now);
  const today = tehranDateKey(now);
  const label = (key: string) => formatJalaliDate(key, { withYear: false });
  const days = Array.from({ length: 14 }, (_, index) => shiftDateKey(today, index - 13));
  const onDay = (value: string, day: string) => tehranDateKey(new Date(value)) === day;
  const salesByDay = days.map(date => {
    const dayOrders = salesOrders(orders.filter(o => onDay(o.createdAt, date)));
    return { day: label(date), date, sales: dayOrders.reduce((sum, o) => sum + o.total, 0), orders: dayOrders.length };
  });
  const visitsByDay = days.map(date => {
    const dayVisits = visits.filter(v => onDay(v.plannedAt, date));
    return { day: label(date), date, completed: dayVisits.filter(v => v.status === "completed").length, missed: dayVisits.filter(v => ["missed", "cancelled"].includes(v.status)).length, planned: dayVisits.filter(v => ["planned", "assigned"].includes(v.status)).length };
  });
  const orderStatusDist = ["draft", "submitted", "pending_approval", "approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed", "rejected", "cancelled"].map(status => ({ status, count: rangeOrders.filter(o => o.status === status).length })).filter(x => x.count);
  const territoryPerformance = ds.territories.filter(t => !filters.territoryId || t.id === filters.territoryId).map(t => {
    const ids = new Set(ds.customers.filter(c => c.territoryId === t.id).map(c => c.id));
    return { id: t.id, name: t.name, color: t.color, customers: ids.size, sales: confirmedOrders.filter(o => ids.has(o.customerId)).reduce((sum, o) => sum + o.total, 0), visits: completedVisits.filter(v => ids.has(v.customerId)).length };
  }).sort((a, b) => b.sales - a.sales);
  const topVisitors = visitors.map(v => {
    const vOrders = confirmedOrders.filter(o => o.visitorId === v.id);
    const sales = vOrders.reduce((sum, o) => sum + o.total, 0);
    return { id: v.id, name: v.name, sales, visits: completedVisits.filter(x => x.visitorId === v.id).length, orders: vOrders.length, aov: vOrders.length ? sales / vOrders.length : 0 };
  }).filter(v => v.sales > 0 || v.visits > 0).sort((a, b) => b.sales - a.sales).slice(0, 6);
  const todayAttendance = ds.attendance.filter(a => a.date === today && a.mode === "route_visitor" && visitorIds.has(a.userId));
  const latestAttendance = new Map(todayAttendance.map(a => [a.userId, a]));
  const attendance = [...latestAttendance.values()];
  const attendanceOverview = {
    present: attendance.filter(a => a.status === "present").length,
    late: attendance.filter(a => a.status === "late").length,
    absent: Math.max(0, visitors.length - attendance.length) + attendance.filter(a => a.status === "absent").length,
    gpsVerified: attendance.filter(a => a.gpsVerified).length,
  };
  const taskScope = ds.tasks.filter(t => visitorIds.has(t.visitorId) && (!customersOfTerritory || (!!t.customerId && customersOfTerritory.has(t.customerId))));
  const overdueTasks = taskScope.filter(t => t.status !== "done" && (t.status === "overdue" || tehranDateKey(new Date(t.dueDate)) < today));
  const activities = ds.activities.filter(a => (!filters.visitorId && !filters.territoryId && !filters.supervisorId) || (!!a.visitorId && visitorIds.has(a.visitorId) && (!customersOfTerritory || (!!a.customerId && customersOfTerritory.has(a.customerId))))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const recentOrders = [...rangeOrders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const recentCustomers = [...customerScope].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  return {
    range, from: from.toISOString(), to: to.toISOString(), timezone: ATTENDANCE_TIMEZONE,
    kpis: {
      totalVisitors: visitors.length, activeVisitors: visitors.filter(v => !["shift_completed", "not_started", "offline"].includes(v.status)).length,
      onlineVisitors: visitors.filter(v => ["online", "moving", "at_customer"].includes(v.status)).length,
      offlineVisitors: visitors.filter(v => ["offline", "gps_disabled"].includes(v.status)).length,
      visitorsOnVisit: visitors.filter(v => v.status === "at_customer").length, onBreak: visitors.filter(v => v.status === "on_break").length,
      todayCompletedVisits: completedVisits.length, todayPendingVisits: pendingVisits.length, todayMissedVisits: missedVisits.length,
      todayOrders: rangeOrders.length, todaySales: confirmedOrders.reduce((sum, o) => sum + o.total, 0), confirmedOrders: confirmedOrders.length,
      pendingApproval: orders.filter(o => o.status === "pending_approval").length, overdueTasks: overdueTasks.length,
      newCustomers30d: customerScope.filter(c => inRange(c.createdAt, last30, now)).length,
      avgVisitsPerVisitor: visitors.length ? Math.round(completedVisits.length / visitors.length * 10) / 10 : 0,
      totalCustomers: filters.visitorId || filters.supervisorId || filters.territoryId ? ds.customers.filter(c => matchCustomer(c.id) && !!c.assignedVisitorId && visitorIds.has(c.assignedVisitorId)).length : ds.customers.length,
    },
    salesByDay, visitsByDay, orderStatusDist, territoryPerformance, topVisitors, attendanceOverview,
    recentOrders: recentOrders.map(o => o.id), recentCustomers: recentCustomers.map(c => c.id), latestActivities: activities,
  };
}
