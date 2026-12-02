import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const c = ds.customers.find(c => c.id === id);
  if (!c) return notFound("مشتری");
  const visits = ds.visits.filter(v => v.customerId === id).sort((a, b) => b.plannedAt.localeCompare(a.plannedAt));
  const orders = ds.orders.filter(o => o.customerId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tasks = ds.tasks.filter(t => t.customerId === id);
  return ok({
    ...c,
    assignedVisitor: ds.users.find(u => u.id === c.assignedVisitorId) ?? null,
    territory: ds.territories.find(t => t.id === c.territoryId) ?? null,
    visits, orders, tasks,
  });
});

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().optional(),
  contactPerson: z.string().optional(),
  phones: z.array(z.string()).optional(),
  address: z.string().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  territoryId: z.string().nullable().optional(),
  assignedVisitorId: z.string().nullable().optional(),
  status: z.enum(["active","inactive","prospect"]).optional(),
  tags: z.array(z.string()).optional(),
  addNote: z.string().optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const c = ds.customers.find(c => c.id === id);
    if (!c) return null;
    const { addNote, ...rest } = parsed.data;
    Object.assign(c, rest);
    if (addNote) c.notes.push(`${new Date().toLocaleDateString("fa-IR")}: ${addNote}`);
    return c;
  });
  return updated ? ok(updated) : notFound("مشتری");
});
