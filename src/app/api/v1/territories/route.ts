import { requireAuth, territoriesViewGate } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { territoriesManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = territoriesViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const territories = ds.territories.map(t => {
    const tCustomers = ds.customers.filter(c => c.territoryId === t.id && scope.customer(c));
    const tOrders = ds.orders.filter(o => scope.visit(o) && tCustomers.some(c => c.id === o.customerId) && o.status !== "cancelled" && o.status !== "rejected");
    const tVisits = ds.visits.filter(v => scope.visit(v) && tCustomers.some(c => c.id === v.customerId));
    return {
      ...t,
      customerCount: tCustomers.length,
      sales: tOrders.reduce((s, o) => s + o.total, 0),
      visitCount: tVisits.filter(v => v.status === "completed").length,
      visitors: ds.users.filter(u => scope.visitor(u) && u.territoryIds.includes(t.id)).map(u => ({ id: u.id, name: u.name })),
    };
  });
  return ok(territories);
});

const createSchema = z.object({
  name: z.string().min(2), description: z.string().default(""),
  polygon: z.array(z.tuple([z.number(), z.number()])).min(3),
  color: z.string().default("#276e54"), priority: z.number().int().min(1).max(5).default(2),
});
export const POST = withErrors(async (req: NextRequest) => {
  const gate = territoriesManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  if (parsed.data.polygon.length < 3) return fail(422, "POLYGON_TOO_SMALL", "چندضلعی باید حداقل ۳ رأس داشته باشد");
  const t = demoStore.mutate(ds => {
    const t = {
      id: `terr-${Date.now().toString(36)}`, name: parsed.data.name, description: parsed.data.description,
      polygon: parsed.data.polygon, color: parsed.data.color, priority: parsed.data.priority,
      status: "active" as const, supervisorId: null,
    };
    ds.territories.push(t);
    return t;
  });
  return created(t);
});
