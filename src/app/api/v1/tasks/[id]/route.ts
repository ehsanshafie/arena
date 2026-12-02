import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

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
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const t = ds.tasks.find(t => t.id === id);
    if (!t) return null;
    const d = parsed.data;
    if (d.status === "done" && t.status !== "done") t.completedAt = new Date().toISOString();
    Object.assign(t, { ...d, dueDate: d.dueDate ? new Date(d.dueDate).toISOString() : t.dueDate });
    return t;
  });
  return updated ? ok(updated) : notFound("وظیفه");
});
