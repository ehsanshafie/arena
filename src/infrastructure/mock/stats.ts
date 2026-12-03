// Pure analytics functions over the demo dataset — shared by API routes, dashboard and tests.
import type { DemoDataset, Order, Visit } from "@/lib/types";
import { tehranDateKey } from "@/lib/attendance";

export type RangeKey = "today" | "yesterday" | "7d" | "30d";

export interface DashboardFilters { range?: RangeKey; visitorId?: string | null; territoryId?: string | null; supervisorId?: string | null; }

export const rangeBounds = (range: RangeKey, now: Date = new Date()): { from: Date; to: Date } => {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  if (range === "today") return { from: start, to: end };
  if (range === "yesterday") {
    const y = new Date(start); y.setDate(y.getDate() - 1);
    const ye = new Date(y); ye.setHours(23, 59, 59, 999);
    return { from: y, to: ye };
  }
  const days = range === "7d" ? 6 : 29;
  const f = new Date(start); f.setDate(f.getDate() - days);
  return { from: f, to: end };
};

const inRange = (isoStr: string | null, from: Date, to: Date) => {
  if (!isoStr) return false;
  const d = new Date(isoStr).getTime();
  return d >= from.getTime() && d <= to.getTime();
};

const salesOrders = (orders: Order[]) => orders.filter(o => o.status !== "cancelled" && o.status !== "rejected" && o.status !== "draft");

export function computeDashboard(ds: DemoDataset, filters: DashboardFilters = {}, now: Date = new Date()) {
  const range = filters.range ?? "today";
  const { from, to } = rangeBounds(range, now);
  const weekStart = new Date(now); weekStart.setDate(weekStart.getDate() - 29); weekStart.setHours(0, 0, 0, 0);

  let visitors = ds.users.filter(u => u.role === "visitor");
  if (filters.visitorId) visitors = visitors.filter(v => v.id === filters.visitorId);
  if (filters.supervisorId) visitors = visitors.filter(v => v.supervisorId === filters.supervisorId);
  if (filters.territoryId) visitors = visitors.filter(v => v.territoryIds.includes(filters.territoryId!));
  const visitorIds = new Set(visitors.map(v => v.id));

  const customersOfTerritory = filters.territoryId
    ? new Set(ds.customers.filter(c => c.territoryId === filters.territoryId).map(c => c.id)) : null;

  const visitMatches = (v: Visit) =>
    visitorIds.has(v.visitorId) &&
    (!customersOfTerritory || customersOfTerritory.has(v.customerId));

  const visits = ds.visits.filter(visitMatches);
  const orders = ds.orders.filter(o => visitorIds.has(o.visitorId) && (!customersOfTerritory || customersOfTerritory.has(o.customerId)));

  const rangeVisits = visits.filter(v => inRange(v.plannedAt, from, to));
  const completedVisits = rangeVisits.filter(v => v.status === "completed");
  const pendingVisits = rangeVisits.filter(v => v.status === "planned" || v.status === "assigned" || v.status === "in_progress");
  const missedVisits = rangeVisits.filter(v => v.status === "missed" || v.status === "cancelled");

  const rangeOrders = orders.filter(o => inRange(o.createdAt, from, to));
  const rangeSales = salesOrders(rangeOrders).reduce((s, o) => s + o.total, 0);

  const newCustomers = ds.customers.filter(c =>
    visitorIds.has(c.createdBy) && inRange(c.createdAt, weekStart, now) &&
    (!filters.territoryId || c.territoryId === filters.territoryId));

  const onlineStatuses = new Set(["online", "moving", "at_customer"]);
  const onlineVisitors = visitors.filter(v => onlineStatuses.has(v.status));
  const offlineVisitors = visitors.filter(v => !onlineStatuses.has(v.status) && v.status !== "shift_completed");
  const atCustomer = visitors.filter(v => v.status === "at_customer");
  const onBreak = visitors.filter(v => v.status === "on_break");

  // Sales by day (last 14 days)
  const salesByDay: Array<{ day: string; date: string; sales: number; orders: number }> = [];
  const persianDay = new Intl.DateTimeFormat("fa-IR", { weekday: "short", day: "numeric" });
  for (let d = 13; d >= 0; d--) {
    const day = new Date(now); day.setDate(day.getDate() - d); day.setHours(0, 0, 0, 0);
    const dayEnd = new Date(day); dayEnd.setHours(23, 59, 59, 999);
    const dayOrders = salesOrders(ds.orders.filter(o => inRange(o.createdAt, day, dayEnd) && visitorIds.has(o.visitorId)));
    salesByDay.push({ day: persianDay.format(day), date: day.toISOString().slice(0, 10), sales: dayOrders.reduce((s, o) => s + o.total, 0), orders: dayOrders.length });
  }

  // Visit activity by day (last 14 days)
  const visitsByDay: Array<{ day: string; date: string; completed: number; missed: number; planned: number }> = [];
  for (let d = 13; d >= 0; d--) {
    const day = new Date(now); day.setDate(day.getDate() - d); day.setHours(0, 0, 0, 0);
    const dayEnd = new Date(day); dayEnd.setHours(23, 59, 59, 999);
    const dv = visits.filter(v => inRange(v.plannedAt, day, dayEnd));
    visitsByDay.push({
      day: persianDay.format(day), date: day.toISOString().slice(0, 10),
      completed: dv.filter(v => v.status === "completed").length,
      missed: dv.filter(v => v.status === "missed" || v.status === "cancelled").length,
      planned: dv.filter(v => v.status === "planned" || v.status === "assigned").length,
    });
  }

  // Order status distribution
  const orderStatusDist = ["pending_approval", "approved", "processing", "completed", "rejected", "cancelled"].map(st => ({
    status: st, count: rangeOrders.filter(o => o.status === st).length,
  })).filter(x => x.count > 0);

  // Territory performance
  const territoryPerformance = ds.territories.map(t => {
    const tCustomers = ds.customers.filter(c => c.territoryId === t.id);
    const tOrders = salesOrders(ds.orders.filter(o => tCustomers.some(c => c.id === o.customerId)));
    const tVisits = ds.visits.filter(v => tCustomers.some(c => c.id === v.customerId) && v.status === "completed");
    return { id: t.id, name: t.name, color: t.color, customers: tCustomers.length, sales: tOrders.reduce((s, o) => s + o.total, 0), visits: tVisits.length };
  }).sort((a, b) => b.sales - a.sales);

  // Top visitors
  const topVisitors = visitors.map(v => {
    const vOrders = salesOrders(ds.orders.filter(o => o.visitorId === v.id));
    const vVisits = ds.visits.filter(x => x.visitorId === v.id && x.status === "completed");
    const vSales = vOrders.reduce((s, o) => s + o.total, 0);
    return { id: v.id, name: v.name, sales: vSales, visits: vVisits.length, orders: vOrders.length, aov: vOrders.length ? vSales / vOrders.length : 0 };
  }).sort((a, b) => b.sales - a.sales).slice(0, 6);

  // Attendance overview (today)
  const todayIso = tehranDateKey(now);
  const todayAttendance = ds.attendance.filter(a => a.date === todayIso && a.mode === "route_visitor" && visitorIds.has(a.userId));
  const attendanceOverview = {
    present: todayAttendance.filter(a => a.status === "present").length,
    late: todayAttendance.filter(a => a.status === "late").length,
    absent: Math.max(0, visitors.length - todayAttendance.length),
    gpsVerified: todayAttendance.filter(a => a.gpsVerified).length,
  };

  const recentOrders = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const recentCustomers = [...ds.customers].filter(c => visitorIds.has(c.createdBy))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);

  return {
    range, from: from.toISOString(), to: to.toISOString(),
    kpis: {
      totalVisitors: visitors.length,
      activeVisitors: visitors.filter(v => v.status !== "shift_completed" && v.status !== "not_started" && v.status !== "offline").length,
      onlineVisitors: onlineVisitors.length,
      offlineVisitors: offlineVisitors.length,
      visitorsOnVisit: atCustomer.length,
      onBreak: onBreak.length,
      todayCompletedVisits: completedVisits.length,
      todayPendingVisits: pendingVisits.length,
      todayMissedVisits: missedVisits.length,
      todayOrders: rangeOrders.length,
      todaySales: rangeSales,
      pendingApproval: orders.filter(o => o.status === "pending_approval").length,
      newCustomers30d: newCustomers.length,
      avgVisitsPerVisitor: visitors.length ? Math.round((completedVisits.length / visitors.length) * 10) / 10 : 0,
      totalCustomers: ds.customers.length,
    },
    salesByDay, visitsByDay, orderStatusDist, territoryPerformance, topVisitors, attendanceOverview,
    recentOrders: recentOrders.map(o => o.id),
    recentCustomers: recentCustomers.map(c => c.id),
  };
}
