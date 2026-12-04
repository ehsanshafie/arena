import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { canPlanCustomer } from "@/lib/visit-planning";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, hasPermission } from "@/lib/server-auth";

const patchSchema = z.object({
  title: z.string().min(3).optional(),
  description: z.string().optional(),
  status: z.enum(["open","in_progress","done","overdue"]).optional(),
  priority: z.enum(["low","medium","high","urgent"]).optional(),
  dueDate: z.string().optional(),
  visitorId: z.string().optional(),
  customerId: z.string().nullable().optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const { session } = auth;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const t0 = demoStore.data.tasks.find(t => t.id === id);
  if (!t0 || !documentScope(demoStore.data, session).task(t0)) return notFound("وظیفه");
  const scope = documentScope(demoStore.data, session);
  if (d.visitorId && !scope.visitor(demoStore.data.users.find(u => u.id === d.visitorId))) return notFound("ویزیتور");
  if (d.customerId && !scope.customer(demoStore.data.customers.find(c => c.id === d.customerId))) return notFound("مشتری");
  if (session.role === "visitor" && t0.customerId) {
    const visitor = demoStore.data.users.find(u => u.id === session.userId && u.role === "visitor");
    const customer = demoStore.data.customers.find(c => c.id === t0.customerId);
    if (!visitor || !customer || !canPlanCustomer(visitor, customer)) return notFound("وظیفه");
  }
  if (d.dueDate && !Number.isFinite(Date.parse(d.dueDate))) return fail(422, "INVALID_DATE", "تاریخ نامعتبر است");
  const statusOnly = Object.keys(d).every(k => k === "status");
  const isOwner = t0.visitorId === session.userId;
  // owner may only flip status of their own task; anything broader needs tasks.manage
  if (!(statusOnly && isOwner) && !hasPermission(session.role, "tasks.manage")) {
    return fail(403, "FORBIDDEN", "فقط مدیر/سرپرست می‌تواند محتوای وظیفه را تغییر دهد؛ شما می‌توانید وضعیت وظیفهٔ خودتان را تغییر دهید");
  }
  const updated = demoStore.mutate(ds => {
    const t = ds.tasks.find(t => t.id === id);
    if (!t) return null;
    const d = parsed.data;
    if (d.status === "done" && t.status !== "done") t.completedAt = new Date().toISOString();
    else if (d.status && d.status !== "done") t.completedAt = null;
    Object.assign(t, { ...d, dueDate: d.dueDate ? new Date(d.dueDate).toISOString() : t.dueDate });
    return t;
  });
  return updated ? ok(updated) : notFound("وظیفه");
});
