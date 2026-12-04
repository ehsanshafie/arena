import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, requirePermission, tasksViewGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = tasksViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  // Auto-flag overdue tasks
  const nowIso = new Date().toISOString();
  demoStore.mutate(d2 => {
    d2.tasks.forEach(t => { if (t.status !== "done" && t.dueDate < nowIso) t.status = "overdue"; });
  });
  const scope = documentScope(ds, auth.session);
  const visible = ds.tasks.filter(v => scope.task(v));
  const l = listQuery(visible as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (t, sp) => {
      const st = sp.get("status"); if (st && t.status !== st) return false;
      const v = sp.get("visitor_id"); if (v && t.visitorId !== v) return false;
      const p = sp.get("priority"); if (p && t.priority !== p) return false;
      return true;
    },
    searchFields: ["title", "description"],
    sortDefault: "dueDate", perPageDefault: 30,
  });
  return ok(l.items, apiMeta(l));
});

const createSchema = z.object({
  title: z.string().min(3),
  description: z.string().default(""),
  visitorId: z.string(),
  customerId: z.string().nullable().optional(),
  priority: z.enum(["low","medium","high","urgent"]).default("medium"),
  dueDate: z.string().min(8),
});
export const POST = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "tasks.manage"); if ("response" in auth) return auth.response;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const scope = documentScope(demoStore.data, auth.session);
  if (!scope.visitor(demoStore.data.users.find(u => u.id === d.visitorId))) return notFound("ویزیتور");
  if (d.customerId && !scope.customer(demoStore.data.customers.find(c => c.id === d.customerId))) return notFound("مشتری");
  if (!Number.isFinite(Date.parse(d.dueDate))) return fail(422, "INVALID_DATE", "تاریخ نامعتبر است");
  const task = demoStore.mutate(ds => {
    const t = {
      id: `task-${Date.now().toString(36)}`, title: d.title, description: d.description,
      visitorId: d.visitorId, customerId: d.customerId ?? null, priority: d.priority,
      dueDate: new Date(d.dueDate).toISOString(), status: "open" as const,
      createdAt: new Date().toISOString(), completedAt: null,
    };
    ds.tasks.push(t);
    return t;
  });
  return created(task);
});
