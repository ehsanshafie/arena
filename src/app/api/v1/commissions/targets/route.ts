// ─── «تارگت‌ها» — admin-managed sales targets for visitors and shops ───
// GET  /api/v1/commissions/targets?period=YYYY-MM
// POST /api/v1/commissions/targets  { action: "save" | "delete" | "copyPrevious" }
//
// A target is a single number per owner per month. The dashboard compares it with the
// *confirmed* sales of that month; nothing here changes historical numbers.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { featureEditGate, featureViewGate, requireAuth, sessionCanView } from "@/lib/server-auth";
import { buildCustomerTargets, confirmedPeriodOf, currentPeriodKey, periodLabel, shiftPeriod } from "@/lib/commissions";
import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import type { SalesTarget } from "@/lib/types";

const targetSchema = z.object({
  ownerType: z.enum(["visitor", "customer"]),
  ownerId: z.string().min(1),
  periodKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "ماه معتبر نیست"),
  amount: z.number().min(0),
  qty: z.number().min(0).nullable().optional(),
  visitTarget: z.number().min(0).max(1000).nullable().optional(),
  note: z.string().max(300).default(""),
});

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), target: targetSchema }),
  z.object({ action: z.literal("delete"), id: z.string().min(1) }),
  z.object({ action: z.literal("copyPrevious"), periodKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), overwrite: z.boolean().default(false) }),
]);

/** Confirmed sales of one visitor inside one month (used to show context in the admin list). */
const visitorMonthSales = (period: string, visitorId: string) =>
  demoStore.data.orders
    .filter(order => order.visitorId === visitorId && CONFIRMED_SALE_STATUSES.includes(order.status) && confirmedPeriodOf(order) === period)
    .reduce((sum, order) => sum + order.total, 0);

export const GET = withErrors(async (req: NextRequest) => {
  const gate = featureViewGate("commissions")(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanView(auth.session, "commissions")) return fail(403, "FORBIDDEN", "دسترسی بسته است");

  const requestPeriod = req.nextUrl.searchParams.get("period");
  const period = requestPeriod && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestPeriod) ? requestPeriod : currentPeriodKey();
  const ds = demoStore.data;
  const previous = shiftPeriod(period, -1);

  const visitors = ds.users.filter(user => user.role === "visitor").map(visitor => {
    const target = (ds.salesTargets ?? []).find(entry => entry.ownerType === "visitor" && entry.ownerId === visitor.id && entry.periodKey === period) ?? null;
    const previousTarget = (ds.salesTargets ?? []).find(entry => entry.ownerType === "visitor" && entry.ownerId === visitor.id && entry.periodKey === previous) ?? null;
    const sales = visitorMonthSales(period, visitor.id);
    return {
      visitorId: visitor.id, name: visitor.name, initials: visitor.initials, avatarColor: visitor.avatarColor,
      supervisorName: ds.users.find(owner => owner.id === visitor.supervisorId)?.name ?? null,
      target, previousTargetAmount: previousTarget?.amount ?? null,
      sales, achievedPct: target && target.amount > 0 ? Number(((sales / target.amount) * 100).toFixed(1)) : null,
      defaultTarget: (ds.visitorCompensation ?? []).find(entry => entry.visitorId === visitor.id)?.monthlyTargetAmount ?? null,
    };
  });

  const customers = buildCustomerTargets(ds, period);
  const previousCustomerTargets = buildCustomerTargets(ds, previous);

  return ok({
    period, periodLabel: periodLabel(period), previousPeriod: previous, previousPeriodLabel: periodLabel(previous),
    visitors,
    customers,
    summary: {
      visitorTargets: visitors.filter(row => row.target).length,
      visitorsTotal: visitors.length,
      visitorAmount: visitors.reduce((sum, row) => sum + (row.target?.amount ?? 0), 0),
      customerTargets: customers.length,
      customerAmount: customers.reduce((sum, row) => sum + row.target.amount, 0),
      previousVisitorTargets: visitors.filter(row => row.previousTargetAmount != null).length,
      previousCustomerTargets: previousCustomerTargets.length,
      achievedVisitors: visitors.filter(row => (row.achievedPct ?? 0) >= 100).length,
    },
  });
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = featureEditGate("commissions")(req); if (gate) return gate;
  const parsed = await parseBody(req, bodySchema);
  if ("response" in parsed) return parsed.response;
  const body = parsed.data;
  const actor = requireAuth(req);
  const actorId = "session" in actor ? actor.session.userId : null;
  const ds = demoStore.data;

  if (body.action === "delete") {
    const removed = demoStore.mutate(data => {
      const before = data.salesTargets.length;
      data.salesTargets = data.salesTargets.filter(target => target.id !== body.id);
      return before !== data.salesTargets.length;
    });
    if (!removed) return fail(404, "NOT_FOUND", "این تارگت پیدا نشد");
    return ok({ deleted: body.id });
  }

  if (body.action === "copyPrevious") {
    const previous = shiftPeriod(body.periodKey, -1);
    const result = demoStore.mutate(data => {
      const source = data.salesTargets.filter(target => target.periodKey === previous);
      let copied = 0;
      for (const target of source) {
        const exists = data.salesTargets.some(entry => entry.ownerType === target.ownerType && entry.ownerId === target.ownerId && entry.periodKey === body.periodKey);
        if (exists && !body.overwrite) continue;
        const now = new Date().toISOString();
        const next: SalesTarget = {
          ...target, id: `tgt-${target.ownerType.slice(0, 3)}-${target.ownerId.replace(/[^a-z0-9]/gi, "")}-${body.periodKey}-${Date.now().toString(36).slice(-4)}`,
          periodKey: body.periodKey, createdAt: now, updatedAt: now, createdBy: actorId,
        };
        const index = data.salesTargets.findIndex(entry => entry.ownerType === target.ownerType && entry.ownerId === target.ownerId && entry.periodKey === body.periodKey);
        if (index >= 0) data.salesTargets[index] = { ...next, createdAt: data.salesTargets[index].createdAt };
        else data.salesTargets.push(next);
        copied += 1;
      }
      return { copied, source: source.length };
    });
    return ok({ ...result, periodKey: body.periodKey, periodLabel: periodLabel(body.periodKey) });
  }

  const input = body.target;
  if (input.ownerType === "visitor" && !ds.users.some(user => user.id === input.ownerId && user.role === "visitor")) {
    return fail(422, "UNKNOWN_OWNER", "ویزیتور انتخاب‌شده پیدا نشد");
  }
  if (input.ownerType === "customer" && !ds.customers.some(customer => customer.id === input.ownerId)) {
    return fail(422, "UNKNOWN_OWNER", "مشتری انتخاب‌شده پیدا نشد");
  }
  if (input.amount <= 0) return fail(422, "INVALID_TARGET", "مبلغ تارگت باید بزرگ‌تر از صفر باشد");

  const saved = demoStore.mutate(data => {
    const now = new Date().toISOString();
    const index = data.salesTargets.findIndex(entry => entry.ownerType === input.ownerType && entry.ownerId === input.ownerId && entry.periodKey === input.periodKey);
    if (index >= 0) {
      const existing = data.salesTargets[index];
      data.salesTargets[index] = { ...existing, ...input, qty: input.qty ?? null, visitTarget: input.visitTarget ?? null, updatedAt: now };
      return data.salesTargets[index];
    }
    const created: SalesTarget = {
      id: `tgt-${input.ownerType.slice(0, 3)}-${Date.now().toString(36)}`,
      ownerType: input.ownerType, ownerId: input.ownerId, periodType: "month", periodKey: input.periodKey,
      amount: input.amount, qty: input.qty ?? null, visitTarget: input.visitTarget ?? null,
      note: input.note, createdAt: now, updatedAt: now, createdBy: actorId,
    };
    data.salesTargets.push(created);
    return created;
  });

  return ok(saved);
});
