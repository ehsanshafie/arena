import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { ok, created, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { authGate } from "@/lib/server-auth";
import { getSession } from "@/lib/server-auth";
import { sanitizeAnswers, validateVisitFormAnswers } from "@/lib/visit-forms";
import type { VisitFormResponse } from "@/lib/types";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  const ds = demoStore.data;
  const sp = req.nextUrl.searchParams;
  const visitId = sp.get("visitId"), customerId = sp.get("customerId"), formId = sp.get("formId");
  const items = ds.visitFormResponses
    .filter(r => (!visitId || r.visitId === visitId) && (!customerId || r.customerId === customerId) && (!formId || r.formId === formId))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  return ok(items);
});

const schema = z.object({
  visitId: z.string().nullable().optional(),
  formId: z.string().min(1),
  customerId: z.string().nullable().optional(),
  answers: z.record(z.string(), z.union([
    z.string(), z.number(), z.boolean(), z.null(), z.array(z.string()),
    z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))),
  ])),
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = authGate(req); if (gate) return gate;
  const session = getSession(req);
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  const def = ds.visitFormDefinitions.find(f => f.id === d.formId);
  if (!def) return notFound("فرم");
  if (!def.active) return fail(409, "FORM_INACTIVE", "این فرم غیرفعال است؛ پاسخ جدید پذیرفته نمی‌شود");
  const clean = sanitizeAnswers(def, d.answers);
  const errors = validateVisitFormAnswers(def, clean);
  if (errors.length) return fail(422, "FORM_VALIDATION", errors[0].message, errors);
  const customerId = d.customerId ?? (d.visitId ? ds.visits.find(v => v.id === d.visitId)?.customerId ?? null : null);
  const resp: VisitFormResponse = {
    id: `vfresp-${crypto.randomUUID()}`, visitId: d.visitId ?? null, formId: def.id, formVersion: def.version ?? 1,
    customerId, visitorId: session?.userId ?? "unknown", submittedAt: new Date().toISOString(),
    answers: clean, demo: true,
  };
  demoStore.mutate(d2 => { d2.visitFormResponses.unshift(resp); });
  return created(resp);
});
