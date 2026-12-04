import { requireAuth, settingsViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest) => {
  const viewGate = settingsViewGate(req); if (viewGate) return viewGate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const fields = [...ds.customerFieldDefinitions].sort((a, b) =>
    a.groupId.localeCompare(b.groupId) || a.displayOrder - b.displayOrder);
  const groups = [...ds.customerFieldGroups].sort((a, b) => a.displayOrder - b.displayOrder);
  return ok({ groups, fields });
});

const conditionSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{1,40}$/),
  op: z.enum(["equals", "not_equals", "filled"]),
  value: z.string().max(120).nullable().optional(),
});
const createSchema = z.object({
  groupId: z.string().min(1),
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{1,40}$/, "کلید باید با حرف شروع شود و فقط شامل حروف انگلیسی/اعداد/_ باشد"),
  label: z.string().min(2).max(80),
  description: z.string().max(200).default(""),
  placeholder: z.string().max(80).default(""),
  type: z.enum(["text","textarea","number","decimal","currency","percent","select","multiSelect","boolean","date","datetime","phone","email","url","address","gps","brand","product","productCategory","rating","image","file","table"]),
  required: z.boolean().default(false),
  // No artificial cap: the catalog/vocabulary grows with the market, not with a column type.
  options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })).max(2000).default([]),
  displayOrder: z.number().int().min(0).optional(),
  searchable: z.boolean().default(true),
  reportable: z.boolean().default(true),
  appliesTo: z.enum(["all", "retail", "project"]).default("all"),
  minLength: z.number().int().min(0).max(500).nullable().optional(),
  maxLength: z.number().int().min(1).max(2000).nullable().optional(),
  pattern: z.string().max(300).nullable().optional(),
  min: z.number().nullable().optional(),
  max: z.number().nullable().optional(),
  maxRows: z.number().int().min(1).max(100).nullable().optional(),
  visibleIf: conditionSchema.nullable().optional(),
  requiredIf: conditionSchema.nullable().optional(),
}).superRefine((d, ctx) => {
  if (d.pattern) { try { new RegExp(d.pattern); } catch { ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pattern"], message: "الگوی regex نامعتبر است" }); } }
  if (typeof d.min === "number" && typeof d.max === "number" && d.min > d.max) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["min"], message: "حداقل نباید از حداکثر بزرگ‌تر باشد" });
  if (typeof d.minLength === "number" && typeof d.maxLength === "number" && d.minLength > d.maxLength) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["minLength"], message: "حداقل طول نباید از حداکثر بزرگ‌تر باشد" });
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  if (!ds.customerFieldGroups.some(g => g.id === d.groupId)) return fail(422, "UNKNOWN_GROUP", "گروه فیلد یافت نشد");
  if (ds.customerFieldDefinitions.some(f => f.key === d.key)) return fail(409, "KEY_TAKEN", `کلید «${d.key}» قبلاً استفاده شده است`);
  if (["select", "multiSelect", "brand", "productCategory", "product", "table"].includes(d.type) && d.options.length === 0)
    return fail(422, "OPTIONS_REQUIRED", d.type === "table" ? "برای گروه تکرارشونده حداقل یک ستون لازم است" : "برای این نوع فیلد حداقل یک گزینه لازم است");
  const def = demoStore.mutate(d2 => {
    const order = d.displayOrder ?? Math.max(0, ...d2.customerFieldDefinitions.filter(f => f.groupId === d.groupId).map(f => f.displayOrder)) + 1;
    const f = {
      id: `fld-${Date.now().toString(36)}`, groupId: d.groupId, key: d.key, label: d.label,
      description: d.description, placeholder: d.placeholder, type: d.type,
      required: d.required, active: true, options: d.options,
      displayOrder: order, searchable: d.searchable, reportable: d.reportable, appliesTo: d.appliesTo,
      minLength: d.minLength ?? null, maxLength: d.maxLength ?? null, pattern: d.pattern ?? null,
      min: d.min ?? null, max: d.max ?? null, maxRows: d.maxRows ?? null,
      visibleIf: d.visibleIf ?? null, requiredIf: d.requiredIf ?? null,
      version: 1, updatedAt: new Date().toISOString(),
    };
    d2.customerFieldDefinitions.push(f);
    return f;
  });
  return created(def);
});
