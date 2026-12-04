import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";

const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "فرمت ساعت HH:mm است");
const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  trigger: z.enum(["stale_gps", "long_stop", "missed_visit", "pending_approval_hours", "customer_inactive_days", "credit_exceeded", "overdue_followup_days"]).optional(),
  enabled: z.boolean().optional(),
  threshold: z.number().min(0).max(100000).optional(),
  severity: z.enum(["low", "medium", "high"]).optional(),
  targetRoles: z.array(z.enum(["general_manager", "sales_supervisor", "operations_manager", "visitor"])).max(4).optional(),
  quietHours: z.object({ from: timeHHMM, to: timeHHMM }).nullable().optional(),
  cooldownMin: z.number().int().min(1).max(10080).optional(),
});

export const PATCH = withErrors(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  let found = false;
  demoStore.mutate(ds => {
    const r = ds.automationRules.find(x => x.id === id);
    if (!r) return;
    Object.assign(r, d, { updatedAt: new Date().toISOString() });
    found = true;
  });
  if (!found) return fail(404, "RULE_NOT_FOUND", "قاعده یافت نشد");
  return ok(demoStore.data.automationRules.find(x => x.id === id));
});

export const DELETE = withErrors(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await params;
  let found = false;
  demoStore.mutate(ds => {
    const i = ds.automationRules.findIndex(x => x.id === id);
    if (i >= 0) { ds.automationRules.splice(i, 1); found = true; }
  });
  if (!found) return fail(404, "RULE_NOT_FOUND", "قاعده یافت نشد");
  return ok({ deleted: true });
});
