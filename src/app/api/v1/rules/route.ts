import { requirePermission, settingsViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { ok, created, withErrors, parseBody, fail, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";
import { RULE_TRIGGER_LABELS, type AutomationRule } from "@/lib/types";

// Automation rules: list (any role viewing settings) + create (settings.manage — GM).
export const GET = withErrors(async (req: NextRequest) => {
  const viewGate = settingsViewGate(req); if (viewGate) return viewGate;
  const auth = requirePermission(req, "settings.view"); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const rows = ds.automationRules.map(r => ({ ...r, triggerLabel: RULE_TRIGGER_LABELS[r.trigger] }));
  const l = listQuery(rows as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    searchFields: ["name"], sortDefault: "createdAt", perPageDefault: 50,
  });
  return ok(l.items, apiMeta(l));
});

const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "فرمت ساعت HH:mm است");
const schema = z.object({
  name: z.string().min(2).max(120),
  trigger: z.enum(["stale_gps", "long_stop", "missed_visit", "pending_approval_hours", "customer_inactive_days", "credit_exceeded", "overdue_followup_days"]),
  enabled: z.boolean().default(true),
  threshold: z.number().min(0).max(100000).default(15),
  severity: z.enum(["low", "medium", "high"]).default("medium"),
  targetRoles: z.array(z.enum(["general_manager", "sales_supervisor", "operations_manager", "visitor"])).max(4).default(["general_manager", "sales_supervisor"]),
  quietHours: z.object({ from: timeHHMM, to: timeHHMM }).nullable().default(null),
  cooldownMin: z.number().int().min(1).max(10080).default(60),
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const now = new Date().toISOString();
  const rule: AutomationRule = {
    id: `rule-${crypto.randomUUID()}`, ...d, quietHours: d.quietHours ?? null,
    createdAt: now, updatedAt: now, demo: true,
  };
  demoStore.mutate(ds => { ds.automationRules.push(rule); });
  return created(rule);
});
