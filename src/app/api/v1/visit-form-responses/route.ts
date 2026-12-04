import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { ok, created, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { can } from "@/lib/permissions";
import { sanitizeAnswers, validateVisitFormAnswers } from "@/lib/visit-forms";
import type { VisitFormResponse } from "@/lib/types";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const sp = req.nextUrl.searchParams;
  const visitId = sp.get("visitId"), customerId = sp.get("customerId"), formId = sp.get("formId");
  const items = ds.visitFormResponses
    .filter(r => scope.allowedOwner(r.visitorId) && scope.customerId(r.customerId) && (!r.visitId || ds.visits.some(v => v.id === r.visitId && scope.visit(v))))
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
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const session = auth.session;
  if (!can(session.role, "visits.view")) return fail(403, "FORBIDDEN", "دسترسی به ثبت گزارش وجود ندارد");
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  const scope = documentScope(ds, session);
  const visit = d.visitId ? ds.visits.find(v => v.id === d.visitId) : null;
  if (d.visitId && (!visit || !scope.visit(visit))) return notFound("ویزیت");
  if (visit && d.customerId && d.customerId !== visit.customerId) return fail(422, "CUSTOMER_MISMATCH", "مشتری با ویزیت مطابقت ندارد");
  const customerId = visit?.customerId ?? d.customerId ?? null;
  if (customerId && !scope.customer(ds.customers.find(c => c.id === customerId))) return notFound("مشتری");
  if (!visit && session.role !== "visitor") return fail(422, "VISIT_REQUIRED", "برای ثبت گزارش توسط مدیر، ویزیت را انتخاب کنید");
  const def = ds.visitFormDefinitions.find(f => f.id === d.formId);
  if (!def) return notFound("فرم");
  if (!def.active) return fail(409, "FORM_INACTIVE", "این فرم غیرفعال است؛ پاسخ جدید پذیرفته نمی‌شود");
  const clean = sanitizeAnswers(def, d.answers);
  const errors = validateVisitFormAnswers(def, clean);
  if (errors.length) return fail(422, "FORM_VALIDATION", errors[0].message, errors);
  const resp: VisitFormResponse = {
    id: `vfresp-${crypto.randomUUID()}`, visitId: d.visitId ?? null, formId: def.id, formVersion: def.version ?? 1,
    customerId, visitorId: visit?.visitorId ?? session.userId, submittedBy: session.userId, submittedAt: new Date().toISOString(),
    answers: clean, formSnapshot: { name: def.name, fields: structuredClone(def.fields) }, demo: true,
  };
  demoStore.mutate(d2 => { d2.visitFormResponses.unshift(resp); });
  return created(resp);
});
