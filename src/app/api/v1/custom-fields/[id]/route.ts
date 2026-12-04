import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";

const conditionSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{1,40}$/),
  op: z.enum(["equals", "not_equals", "filled"]),
  value: z.string().max(120).nullable().optional(),
});
const patchSchema = z.object({
  label: z.string().min(2).max(80).optional(),
  description: z.string().max(200).optional(),
  placeholder: z.string().max(80).optional(),
  required: z.boolean().optional(),
  active: z.boolean().optional(),
  options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })).max(2000).optional(),
  displayOrder: z.number().int().min(0).optional(),
  searchable: z.boolean().optional(),
  reportable: z.boolean().optional(),
  appliesTo: z.enum(["all", "retail", "project"]).optional(),
  groupId: z.string().optional(),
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

export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const updated = demoStore.mutate(ds => {
    const f = ds.customerFieldDefinitions.find(f => f.id === id);
    if (!f) return null;
    if (parsed.data.groupId && !ds.customerFieldGroups.some(g => g.id === parsed.data.groupId)) return "group-not-found" as const;
    Object.assign(f, parsed.data, { version: (f.version ?? 1) + 1, updatedAt: new Date().toISOString() });
    return f;
  });
  if (updated === null) return notFound("فیلد");
  if (updated === "group-not-found") return fail(422, "UNKNOWN_GROUP", "گروه فیلد یافت نشد");
  return ok(updated);
});

export const DELETE = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const field = ds.customerFieldDefinitions.find(f => f.id === id);
  if (!field) return notFound("فیلد");
  // Never silently drop values: block delete when any customer holds a value for this key
  const inUse = ds.customers.some(c => c.customValues && Object.prototype.hasOwnProperty.call(c.customValues, field.key));
  if (inUse) return fail(409, "FIELD_IN_USE", `فیلد «${field.label}» در پروندهٔ مشتریان مقدار دارد؛ به‌جای حذف آن را غیرفعال کنید تا تاریخچه حفظ شود`);
  const deleted = demoStore.mutate(d2 => {
    const i = d2.customerFieldDefinitions.findIndex(f => f.id === id);
    if (i >= 0) { d2.customerFieldDefinitions.splice(i, 1); return true; }
    return false;
  });
  return ok({ deleted });
});
