import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { visitorsManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const v = demoStore.data.users.find(u => u.id === id && u.role === "visitor");
  if (!v) return notFound("ویزیتور");
  const ds = demoStore.data;
  const myVisits = ds.visits.filter(x => x.visitorId === id);
  const myOrders = ds.orders.filter(o => o.visitorId === id && o.status !== "cancelled" && o.status !== "rejected");
  const completed = myVisits.filter(x => x.status === "completed").length;
  const missed = myVisits.filter(x => x.status === "missed").length;
  const sales = myOrders.reduce((s, o) => s + o.total, 0);
  return ok({
    ...v,
    stats: {
      totalVisits: myVisits.length, completedVisits: completed, missedVisits: missed,
      conversionRate: myVisits.length ? Math.round((completed / myVisits.length) * 100) : 0,
      totalOrders: myOrders.length, totalSales: sales,
      avgOrderValue: myOrders.length ? Math.round(sales / myOrders.length) : 0,
      newCustomers: ds.customers.filter(c => c.createdBy === id).length,
    },
    territory: ds.territories.filter(t => v.territoryIds.includes(t.id)),
    supervisor: ds.users.find(u => u.id === v.supervisorId) ?? null,
  });
});

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().regex(/^09\d{9}$/).optional(),
  status: z.enum(["online","offline","moving","at_customer","on_break","not_started","shift_completed","gps_disabled"]).optional(),
  supervisorId: z.string().nullable().optional(),
  territoryIds: z.array(z.string()).optional(),
  dailyTarget: z.number().int().min(0).max(50).optional(),
  title: z.string().optional(),
  active: z.boolean().optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = visitorsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const v = ds.users.find(u => u.id === id && u.role === "visitor");
    if (!v) return null;
    const { active, ...rest } = parsed.data;
    Object.assign(v, rest);
    if (active === false) v.status = "offline";
    return v;
  });
  return updated ? ok(updated) : notFound("ویزیتور");
});

export const DELETE = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = visitorsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const deleted = demoStore.mutate(ds => {
    const v = ds.users.find(u => u.id === id && u.role === "visitor");
    if (!v) return false;
    v.status = "offline"; v.title = v.title + " (غیرفعال)";
    return true;
  });
  return deleted ? ok({ deactivated: true }) : notFound("ویزیتور");
});
