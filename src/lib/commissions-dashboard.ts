// ─── Server payload builder for «داشبورد پورسانت» ───
// Lives outside the route so the same scoping rules can be unit-tested without HTTP, and so
// the visitor dashboard and the commissions page are guaranteed to agree on every number.
//
// Scoping, in order:
//   1. A visitor may only ever see themselves — asking for another id is an error, not a
//      silent fallback (silently showing someone else's pay would be the worst outcome).
//   2. A supervisor sees their team (`documentScope().allowedOwner`).
//   3. Managers/office roles see everybody.
import { documentScope } from "./document-scope";
import { buildCommissionBoard, buildCommissionLines, buildCommissionSummary, buildCustomerTargets, periodBounds, periodLabel, shiftPeriod, currentPeriodKey } from "./commissions";
import { tehranDateKey } from "./attendance";
import { CONFIRMED_SALE_STATUSES } from "./order-workflow";
import type { CommissionBoardRow, CommissionSummary } from "./commissions";
import type { DemoDataset, Role } from "./types";

export interface CommissionDashboardVisitor {
  id: string; name: string; initials: string; avatarColor: string; supervisorName: string | null;
}
export interface CommissionDashboardPayload {
  period: string; periodLabel: string; previousPeriod: string; previousPeriodLabel: string;
  role: Role;
  visitors: CommissionDashboardVisitor[];
  focusVisitorId: string | null;
  focusVisitorName: string | null;
  summary: CommissionSummary | null;
  targets: {
    amount: number | null; achievedPct: number | null; remaining: number; achieved: number; assigned: boolean;
    bonusEarned: number; bonusLabel: string | null;
    bonusTiers: Array<{ minAchievedPct: number; bonusAmount: number; label: string }>;
  } | null;
  lines: ReturnType<typeof buildCommissionLines>;
  shopTargets: ReturnType<typeof buildCustomerTargets>;
  daily: Array<{ date: string; sales: number; orders: number; commission: number; cumulative: number }>;
  board: {
    rows: CommissionBoardRow[];
    totals?: { sales: number; commission: number; bonus: number; visitors: number; withTarget: number };
    ratePct?: number;
  };
  meta: { visitorsWithTarget: number; visitorsTotal: number; currency: "IRR"; note: string };
}

export const isPeriodKey = (value: string | null | undefined): value is string =>
  !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** Thrown for scope violations; the route turns it into a 403. */
export class CommissionScopeError extends Error {
  constructor(message: string) { super(message); this.name = "CommissionScopeError"; }
}

export function buildCommissionDashboard(
  ds: DemoDataset,
  session: { userId: string; role: Role },
  options: { period?: string | null; visitorId?: string | null } = {},
): CommissionDashboardPayload {
  const period = isPeriodKey(options.period) ? options.period : currentPeriodKey();
  const scope = documentScope(ds, session as never);

  const visitors: CommissionDashboardVisitor[] = ds.users
    .filter(user => user.role === "visitor" && scope.allowedOwner(user.id))
    .map(user => ({
      id: user.id, name: user.name, initials: user.initials, avatarColor: user.avatarColor,
      supervisorName: ds.users.find(owner => owner.id === user.supervisorId)?.name ?? null,
    }));

  const requested = options.visitorId ?? null;
  if (requested) {
    if (!visitors.some(visitor => visitor.id === requested)) {
      throw new CommissionScopeError(session.role === "visitor" ? "فقط اطلاعات پورسانت خودتان را می‌بینید" : "دسترسی به این ویزیتور ندارید");
    }
  }
  const focusVisitorId = session.role === "visitor" ? session.userId : requested ?? visitors[0]?.id ?? null;

  const summary = focusVisitorId ? buildCommissionSummary(ds, focusVisitorId, period, { trendMonths: 6 }) : null;
  const lines = focusVisitorId
    ? buildCommissionLines(ds, { visitorId: focusVisitorId, periodKey: period })
      .sort((a, b) => b.commission - a.commission || b.net - a.net)
      .slice(0, 40)
    : [];

  const targets = summary ? {
    amount: summary.targetAmount,
    achievedPct: summary.targetAchievedPct,
    remaining: summary.targetRemaining,
    achieved: summary.sales,
    assigned: (ds.salesTargets ?? []).some(target => target.ownerType === "visitor" && target.ownerId === focusVisitorId && target.periodKey === period),
    bonusEarned: summary.bonus.earned,
    bonusLabel: summary.bonus.label,
    bonusTiers: summary.bonus.tiers,
  } : null;

  const customerIds = focusVisitorId
    ? ds.customers.filter(customer => customer.assignedVisitorId === focusVisitorId).map(customer => customer.id)
    : [];
  const shopTargets = focusVisitorId
    ? buildCustomerTargets(ds, period, customerIds)
      .sort((a, b) => b.sales - a.sales)
      .map(row => row)
    : [];

  const board = buildCommissionBoard(ds, period);
  const boardRows = session.role === "visitor"
    ? board.rows.filter(row => row.visitorId === session.userId)
    : board.rows.filter(row => visitors.some(visitor => visitor.id === row.visitorId));
  const visibleBoard = session.role === "visitor"
    ? { rows: boardRows }
    : {
      rows: boardRows,
      totals: {
        sales: boardRows.reduce((sum, row) => sum + row.sales, 0),
        commission: boardRows.reduce((sum, row) => sum + row.commission, 0),
        bonus: boardRows.reduce((sum, row) => sum + row.bonus, 0),
        visitors: boardRows.length,
        withTarget: boardRows.filter(row => row.targetAmount != null).length,
      },
      ratePct: board.ratePct,
    };

  return {
    period, periodLabel: periodLabel(period),
    previousPeriod: shiftPeriod(period, -1), previousPeriodLabel: periodLabel(shiftPeriod(period, -1)),
    role: session.role,
    visitors, focusVisitorId,
    focusVisitorName: visitors.find(visitor => visitor.id === focusVisitorId)?.name ?? null,
    summary, targets, lines, shopTargets,
    daily: focusVisitorId ? buildDailyProgress(ds, focusVisitorId, period) : [],
    board: visibleBoard,
    meta: {
      visitorsWithTarget: (ds.salesTargets ?? []).filter(target => target.ownerType === "visitor" && target.periodKey === period).length,
      visitorsTotal: ds.users.filter(user => user.role === "visitor").length,
      currency: "IRR",
      note: "مبالغ این صفحه پیش‌نمایش محاسبهٔ سرور از گریدهای تنظیم‌شده است؛ پرداخت نهایی پس از تأیید مالی انجام می‌شود.",
    },
  };
}

/** Confirmed sales per day of the period — the visitor's month at a glance. */
function buildDailyProgress(ds: DemoDataset, visitorId: string, period: string) {
  const { days } = periodBounds(period);
  const rows = Array.from({ length: days }, (_, index) => ({
    date: `${period}-${String(index + 1).padStart(2, "0")}`, sales: 0, orders: 0, commission: 0,
  }));
  const byDate = new Map(rows.map(row => [row.date, row]));
  // Same rule as the commission engine: a sale lands in the day it was confirmed.
  for (const order of ds.orders) {
    if (order.visitorId !== visitorId || !CONFIRMED_SALE_STATUSES.includes(order.status)) continue;
    if (confirmedDayKey(order).slice(0, 7) !== period) continue;
    const row = byDate.get(confirmedDayKey(order));
    if (!row) continue;
    row.sales += order.total;
    row.orders += 1;
  }
  const orderById = new Map(ds.orders.map(order => [order.id, order]));
  for (const line of buildCommissionLines(ds, { visitorId, periodKey: period })) {
    const order = orderById.get(line.orderId);
    if (!order) continue;
    const row = byDate.get(confirmedDayKey(order));
    if (row) row.commission += line.commission;
  }
  let running = 0;
  return rows.map(row => { running += row.sales; return { ...row, cumulative: running }; });
}

const confirmedDayKey = (order: { createdAt: string; approvedAt?: string | null }) =>
  tehranDateKey(new Date(order.approvedAt ?? order.createdAt));
