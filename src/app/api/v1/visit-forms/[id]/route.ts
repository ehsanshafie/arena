import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";
import { validateFormDefinition } from "@/lib/visit-forms";
import type { VisitFormField } from "@/lib/types";

const fieldSchema = z.object({
  id: z.string().max(60).optional(),
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/),
  label: z.string().min(1).max(120),
  section: z.string().max(80).default("سایر"),
  type: z.enum(["text", "textarea", "number", "rating", "select", "boolean", "gps", "signature", "photo", "table"]),
  required: z.boolean().default(false),
  placeholder: z.string().max(120).default(""),
  options: z.array(z.object({ value: z.string().min(1).max(60), label: z.string().min(1).max(80) })).max(100).default([]),
  maxRows: z.number().int().min(1).max(100).nullable().optional(),
  displayOrder: z.number().int().min(0).max(10000),
});

const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(300).optional(),
  active: z.boolean().optional(),
  fields: z.array(fieldSchema).min(1).max(80).optional(),
});

export const PATCH = withErrors(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const current = demoStore.data.visitFormDefinitions.find(f => f.id === id);
  if (!current) return notFound("فرم");
  const nextFields: VisitFormField[] = d.fields
    ? d.fields.map(f => ({ ...f, id: f.id ?? `vff-${Math.random().toString(36).slice(2)}`, section: f.section.trim() || "سایر", maxRows: f.maxRows ?? null, placeholder: f.placeholder ?? "" }))
    : current.fields;
  const err = validateFormDefinition(d.name ?? current.name, nextFields);
  if (err) return fail(422, "FORM_INVALID", err);
  let found = false;
  demoStore.mutate(ds => {
    const f = ds.visitFormDefinitions.find(x => x.id === id);
    if (!f) return;
    if (d.name !== undefined) f.name = d.name.trim();
    if (d.description !== undefined) f.description = d.description;
    if (d.active !== undefined) f.active = d.active;
    if (d.fields !== undefined) f.fields = nextFields;
    f.version = (f.version ?? 1) + 1;
    f.updatedAt = new Date().toISOString();
    found = true;
  });
  if (!found) return notFound("فرم");
  return ok(demoStore.data.visitFormDefinitions.find(x => x.id === id));
});

export const DELETE = withErrors(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const { id } = await params;
  const ds = demoStore.data;
  const form = ds.visitFormDefinitions.find(f => f.id === id);
  if (!form) return notFound("فرم");
  const inUse = ds.visitFormResponses.some(r => r.formId === id);
  if (inUse) return fail(409, "FORM_IN_USE", "این فرم پاسخ ثبت‌شده دارد؛ به‌جای حذف آن را غیرفعال کنید تا پاسخ‌ها و تاریخچه حفظ شود");
  demoStore.mutate(d2 => {
    const i = d2.visitFormDefinitions.findIndex(x => x.id === id);
    if (i >= 0) d2.visitFormDefinitions.splice(i, 1);
  });
  return ok({ deleted: true });
});
