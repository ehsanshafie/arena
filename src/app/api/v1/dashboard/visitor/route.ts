import { NextRequest } from "next/server";
import { ok, withErrors, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { canPlanCustomer } from "@/lib/visit-planning";
import { requireAuth, sessionCanView } from "@/lib/server-auth";
import { OPEN_STATUSES } from "@/lib/order-workflow";
import {
  attendanceModeFor, attendanceSettingsOf, getAttendanceShift, getAttendanceTargets, tehranDateKey,
} from "@/lib/attendance";
import type { AttendanceSelfState, VisitStatus } from "@/lib/types";
import { buildCommissionSummary, buildGradeCoverage, buildCustomerTargets, currentPeriodKey, periodLabel, shiftPeriod } from "@/lib/commissions";

const VISIT_PENDING = new Set<VisitStatus>(["planned", "assigned"]);

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  if (auth.session.role !== "visitor") return fail(403, "FORBIDDEN", "این داشبورد فقط برای ویزیتور است");

  const ds = demoStore.data;
  const visitor = ds.users.find(user => user.id === auth.session.userId && user.role === "visitor");
  if (!visitor) return notFound("ویزیتور");
  const canSeeCustomer = (id: string) => ds.customers.some(c => c.id === id && canPlanCustomer(visitor, c));
  const now = new Date();
  const date = tehranDateKey(now);
  const todayVisits = ds.visits
    .filter(visit => visit.visitorId === visitor.id && canSeeCustomer(visit.customerId) && tehranDateKey(new Date(visit.plannedAt)) === date)
    .sort((a, b) => a.plannedAt.localeCompare(b.plannedAt));

  const route = ds.routes
    .filter(candidate => candidate.visitorId === visitor.id && candidate.date.slice(0, 10) === date && candidate.status !== "cancelled")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
  const routeWithStops = route ? {
    ...route,
    stops: route.stops.filter(stop => canSeeCustomer(stop.customerId)).sort((a, b) => a.sequence - b.sequence).map(stop => {
      const customer = ds.customers.find(item => item.id === stop.customerId);
      return {
        ...stop,
        customer: customer ? {
          id: customer.id, name: customer.name, category: customer.category,
          address: customer.address, phones: customer.phones, lat: customer.lat, lng: customer.lng,
        } : null,
      };
    }),
  } : null;

  const visitDetails = todayVisits.map(visit => {
    const customer = ds.customers.find(item => item.id === visit.customerId);
    return {
      ...visit,
      customer: customer ? {
        id: customer.id, name: customer.name, category: customer.category,
        address: customer.address, phones: customer.phones, lat: customer.lat, lng: customer.lng,
      } : null,
    };
  });

  const tasks = ds.tasks
    .filter(task => task.visitorId === visitor.id && (!task.customerId || canSeeCustomer(task.customerId)) && task.status !== "done")
    .map(task => {
      const customer = task.customerId ? ds.customers.find(item => item.id === task.customerId) : null;
      const status = task.dueDate < now.toISOString() ? "overdue" : task.status;
      return { ...task, status, customerName: customer?.name ?? null };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 8);

  const recentOrders = ds.orders
    .filter(order => order.visitorId === visitor.id && canSeeCustomer(order.customerId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)
    .map(order => ({ ...order, customerName: ds.customers.find(customer => customer.id === order.customerId)?.name ?? "مشتری حذف‌شده" }));

  const settings = attendanceSettingsOf(ds);
  const mode = attendanceModeFor(visitor);
  // Same rules as /attendance: every planned shop of the day plus every company location,
  // each with its own radius, so the dashboard card cannot disagree with the real API.
  const checkInTargets = getAttendanceTargets(ds, visitor, "check_in", date);
  const checkOutTargets = getAttendanceTargets(ds, visitor, "check_out", date);
  const shift = getAttendanceShift(now, mode, settings);
  const attendanceRecord = ds.attendance.find(record => record.userId === visitor.id && record.date === date) ?? null;
  const self: AttendanceSelfState = {
    mode,
    modeLabel: "ویزیتور مسیرمحور",
    checkInTarget: checkInTargets[0] ?? null,
    checkOutTarget: checkOutTargets[0] ?? null,
    checkInTargets,
    checkOutTargets,
    radiusM: settings.visitRadiusM,
    maxAccuracyM: settings.maxAccuracyM,
    shift,
    record: attendanceRecord,
    settings: {
      allowVisitPunch: settings.allowVisitPunch,
      allowOfficePunch: settings.allowOfficePunch,
      allowWithoutGps: settings.allowWithoutGps,
      overtimeAfterMinutes: settings.overtimeAfterMinutes,
      standardDailyMinutes: settings.standardDailyMinutes,
    },
  };

  const ownTodayOrders = ds.orders.filter(order => order.visitorId === visitor.id && canSeeCustomer(order.customerId) && tehranDateKey(new Date(order.createdAt)) === date);
  const nonCancelledTodayOrders = ownTodayOrders.filter(order => !["cancelled", "rejected", "draft"].includes(order.status));
  const summary = {
    visitsTotal: todayVisits.length,
    visitsPending: todayVisits.filter(visit => VISIT_PENDING.has(visit.status)).length,
    visitsInProgress: todayVisits.filter(visit => visit.status === "in_progress").length,
    visitsCompleted: todayVisits.filter(visit => visit.status === "completed").length,
    visitsMissed: todayVisits.filter(visit => visit.status === "missed").length,
    openTasks: ds.tasks.filter(task => task.visitorId === visitor.id && (!task.customerId || canSeeCustomer(task.customerId)) && task.status !== "done").length,
    overdueTasks: ds.tasks.filter(task => task.visitorId === visitor.id && (!task.customerId || canSeeCustomer(task.customerId)) && task.status !== "done" && task.dueDate < now.toISOString()).length,
    todayOrders: ownTodayOrders.length,
    pendingOrders: ds.orders.filter(order => order.visitorId === visitor.id && canSeeCustomer(order.customerId) && OPEN_STATUSES.includes(order.status) && order.status !== "draft" && order.status !== "submitted").length,
    todaySales: nonCancelledTodayOrders.reduce((total, order) => total + order.total, 0),
  };

  // ── compensation snapshot: the visitor always knows where they stand this month ──
  const period = currentPeriodKey(now);
  const compensation = buildCommissionSummary(ds, visitor.id, period);
  const shopPlan = buildCustomerTargets(ds, period)
    .filter(row => row.assignedVisitorId === visitor.id)
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 6)
    .map(row => ({
      customerId: row.target.ownerId, customerName: row.customerName, amount: row.target.amount,
      sales: row.sales, achievedPct: row.achievedPct, visitTarget: row.target.visitTarget ?? null,
      note: row.target.note ?? "",
    }));
  const gradeCoverage = buildGradeCoverage(ds, period);
  const commission = sessionCanView(auth.session, "commissions") ? {
    period,
    periodLabel: periodLabel(period),
    previousPeriod: shiftPeriod(period, -1),
    periodLabelPrevious: periodLabel(shiftPeriod(period, -1)),
    sales: compensation.sales,
    commission: compensation.commission,
    zeroRatedSales: compensation.zeroRatedSales,
    baseRatePct: compensation.baseRatePct,
    targetAmount: compensation.targetAmount,
    targetAchievedPct: compensation.targetAchievedPct,
    targetRemaining: compensation.targetRemaining,
    bonus: compensation.bonus,
    trend: compensation.trend,
    bySource: compensation.bySource.slice(0, 5),
    byProduct: compensation.byProduct.slice(0, 5),
    coverage: gradeCoverage,
    shopPlan,
  } : null;

  return ok({
    date,
    visitor: { id: visitor.id, name: visitor.name, title: visitor.title, dailyTarget: visitor.dailyTarget },
    commission,
    self,
    route: routeWithStops,
    visits: visitDetails,
    tasks,
    recentOrders,
    summary,
  });
});
