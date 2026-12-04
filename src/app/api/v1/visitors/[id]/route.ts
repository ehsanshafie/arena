import { documentScope } from "@/lib/document-scope";
import { requireAuth, visitorsViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { visitorMetrics } from "@/lib/report-scope";
import { visitorsManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = visitorsViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const v = demoStore.data.users.find(u => u.id === id && u.role === "visitor");
  if (!documentScope(demoStore.data, auth.session).visitor(v)) return notFound("ویزیتور");
  const ds = demoStore.data;
  return ok({
    ...v,
    stats: visitorMetrics(ds,id),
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
