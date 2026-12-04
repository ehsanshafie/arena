import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { authGate, settingsManageGate } from "@/lib/server-auth";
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

export const GET = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  const activeOnly = req.nextUrl.searchParams.get("active") === "1";
  const ds = demoStore.data;
  const forms = ds.visitFormDefinitions.filter(f => !activeOnly || f.active);
  return ok(forms);
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const schema = z.object({
    name: z.string().min(2).max(120),
    description: z.string().max(300).default(""),
    fields: z.array(fieldSchema).min(1).max(80),
  });
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const fields: VisitFormField[] = d.fields.map((f, i) => ({
    ...f, id: f.id ?? `vff-${crypto.randomUUID()}`, section: f.section.trim() || "سایر", maxRows: f.maxRows ?? null, placeholder: f.placeholder ?? "",
  }));
  const err = validateFormDefinition(d.name, fields);
  if (err) return fail(422, "FORM_INVALID", err);
  const now = new Date().toISOString();
  const def = { id: `vform-${crypto.randomUUID()}`, name: d.name.trim(), description: d.description, active: true, version: 1, createdAt: now, updatedAt: now, fields, demo: true as const };
  demoStore.mutate(ds => { ds.visitFormDefinitions.push(def); });
  return created(def);
});
