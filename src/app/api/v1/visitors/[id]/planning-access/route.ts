import { NextRequest } from "next/server";
import { z } from "zod";
import { demoStore } from "@/infrastructure/mock/store";
import { fail, notFound, ok, parseBody, withErrors } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/server-auth";
import { defaultPlanningAccess } from "@/lib/visit-planning";

const schema = z.object({ mode: z.enum(["all", "assigned", "selected"]), territoryIds: z.array(z.string()).max(100), customerIds: z.array(z.string()).max(1000) });
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const visitor = demoStore.data.users.find(u => u.id === id && u.role === "visitor");
  if (!visitor) return notFound("ویزیتور");
  if (auth.session.role !== "general_manager" && !(auth.session.role === "sales_supervisor" && visitor.supervisorId === auth.session.userId)) return fail(403, "FORBIDDEN", "تنها مدیرعامل یا سرپرست این ویزیتور می‌تواند دسترسی برنامه‌ریزی را تغییر دهد");
  const parsed = await parseBody(req, schema); if ("response" in parsed) return parsed.response;
  const ds = demoStore.data;
  if (parsed.data.territoryIds.some(id => !ds.territories.some(t => t.id === id)) || parsed.data.customerIds.some(id => !ds.customers.some(c => c.id === id))) return fail(422, "INVALID_SCOPE", "مشتری یا قلمرو انتخاب‌شده وجود ندارد");
  const policy = parsed.data.mode === "selected" ? { ...parsed.data, territoryIds: [...new Set(parsed.data.territoryIds)], customerIds: [...new Set(parsed.data.customerIds)] } : { ...defaultPlanningAccess, mode: parsed.data.mode };
  demoStore.mutate(d => { d.users.find(u => u.id === id)!.visitPlanningAccess = policy; });
  return ok(policy);
});
