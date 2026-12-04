import { requireAuth, territoriesViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { territoriesManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = territoriesViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const t = demoStore.data.territories.find(t => t.id === id);
  return t ? ok(t) : notFound("قلمرو");
});

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional(),
  color: z.string().optional(),
  priority: z.number().int().min(1).max(5).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  supervisorId: z.string().nullable().optional(),
  polygon: z.array(z.tuple([z.number(), z.number()])).min(3).optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = territoriesManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const t = ds.territories.find(t => t.id === id);
    if (!t) return null;
    Object.assign(t, parsed.data);
    return t;
  });
  return updated ? ok(updated) : notFound("قلمرو");
});

export const DELETE = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = territoriesManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const deleted = demoStore.mutate(ds => {
    const i = ds.territories.findIndex(t => t.id === id);
    if (i === -1) return false;
    ds.territories.splice(i, 1);
    return true;
  });
  return deleted ? ok({ deleted: true }) : notFound("قلمرو");
});
