// ─── «سیاست پورسانت» — the admin's settings surface ───
// GET  /api/v1/commissions/policy   → grades + per-visitor compensation + options
// POST /api/v1/commissions/policy   → create/update/delete one grade (requires commissions.edit)
//
// The visitor sees the *effect* of this policy on their own dashboard; nothing else.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { featureEditGate, featureViewGate } from "@/lib/server-auth";
import { MAX_RATE_PCT } from "@/lib/commissions";
import type { CommissionGrade, DemoDataset, VisitorCompensation } from "@/lib/types";

const gradeSchema = z.object({
  /** when present the existing grade is updated, otherwise a new one is created */
  id: z.string().optional(),
  scope: z.enum(["product", "category", "brand"]),
  target: z.string().min(1, "انتخاب کالا/دسته/برند الزامی است"),
  ratePct: z.number().min(0).max(MAX_RATE_PCT, `درصد پورسانت باید بین ۰ و ${MAX_RATE_PCT} باشد`),
  visitorIds: z.array(z.string()).default([]),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
  priority: z.number().int().min(0).max(1000).default(10),
  active: z.boolean().default(true),
  note: z.string().max(400).default(""),
});

const compSchema = z.object({
  visitorId: z.string().min(1),
  baseRatePct: z.number().min(0).max(MAX_RATE_PCT),
  monthlyTargetAmount: z.number().min(0).nullable().optional(),
  bonusTiers: z.array(z.object({
    minAchievedPct: z.number().min(1).max(500),
    bonusAmount: z.number().min(0),
    label: z.string().min(1),
  })).max(8).optional(),
  active: z.boolean().optional(),
  note: z.string().max(400).optional(),
});

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveGrade"), grade: gradeSchema }),
  z.object({ action: z.literal("deleteGrade"), id: z.string().min(1) }),
  z.object({ action: z.literal("saveCompensation"), compensation: compSchema }),
]);

const decorate = (grades: CommissionGrade[], ds: DemoDataset) => grades.map(grade => ({
  ...grade,
  targetLabel: grade.scope === "product"
    ? ds.products.find(product => product.id === grade.target)?.name ?? grade.target
    : grade.target,
  visitorNames: grade.visitorIds.map(id => ds.users.find(user => user.id === id)?.name ?? id),
}));

export const GET = withErrors(async (req: NextRequest) => {
  const gate = featureViewGate("commissions")(req); if (gate) return gate;
  const ds = demoStore.data;
  return ok({
    grades: decorate(ds.commissionGrades ?? [], ds),
    compensation: (ds.visitorCompensation ?? []).map(entry => ({
      ...entry,
      visitorName: ds.users.find(user => user.id === entry.visitorId)?.name ?? entry.visitorId,
      initials: ds.users.find(user => user.id === entry.visitorId)?.initials ?? "—",
      avatarColor: ds.users.find(user => user.id === entry.visitorId)?.avatarColor ?? "#64748b",
    })),
    options: {
      products: ds.products.map(product => ({ id: product.id, name: product.name, category: product.category, brand: product.brand, sku: product.sku })),
      categories: [...new Set(ds.products.map(product => product.category))].sort((a, b) => a.localeCompare(b, "fa")),
      brands: [...new Set(ds.products.map(product => product.brand))].sort((a, b) => a.localeCompare(b, "fa")),
      visitors: ds.users.filter(user => user.role === "visitor").map(user => ({ id: user.id, name: user.name, initials: user.initials, avatarColor: user.avatarColor })),
    },
    maxRatePct: MAX_RATE_PCT,
  });
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = featureEditGate("commissions")(req); if (gate) return gate;
  const parsed = await parseBody(req, bodySchema);
  if ("response" in parsed) return parsed.response;
  const body = parsed.data;

  if (body.action === "deleteGrade") {
    const removed = demoStore.mutate(ds => {
      const before = ds.commissionGrades.length;
      ds.commissionGrades = ds.commissionGrades.filter(grade => grade.id !== body.id);
      return before !== ds.commissionGrades.length;
    });
    if (!removed) return fail(404, "NOT_FOUND", "این گرید پیدا نشد");
    return ok({ deleted: body.id });
  }

  if (body.action === "saveCompensation") {
    const ds = demoStore.data;
    const visitor = ds.users.find(user => user.id === body.compensation.visitorId && user.role === "visitor");
    if (!visitor) return fail(422, "UNKNOWN_VISITOR", "ویزیتور انتخاب‌شده پیدا نشد");
    const saved = demoStore.mutate(data => {
      const entry: VisitorCompensation = { ...body.compensation, monthlyTargetAmount: body.compensation.monthlyTargetAmount ?? null, bonusTiers: body.compensation.bonusTiers ?? [], note: body.compensation.note ?? "", active: body.compensation.active ?? true, updatedAt: new Date().toISOString() };
      const index = data.visitorCompensation.findIndex(item => item.visitorId === entry.visitorId);
      if (index >= 0) data.visitorCompensation[index] = entry;
      else data.visitorCompensation.push(entry);
      data.activities.unshift({
        id: `act-${Date.now().toString(36)}`, type: "access.updated", demo: true,
        message: `سیاست پورسانت ${visitor.name} به‌روزرسانی شد (نرخ پایه ${entry.baseRatePct}٪)`,
        createdAt: new Date().toISOString(),
      });
      return entry;
    });
    return ok(saved);
  }

  const input = body.grade;
  if ([input.startsAt, input.endsAt].some(value => value && !Number.isFinite(Date.parse(value)))) {
    return fail(422, "INVALID_DATE", "بازهٔ اعتبار گرید معتبر نیست");
  }
  if (input.startsAt && input.endsAt && Date.parse(input.startsAt) > Date.parse(input.endsAt)) {
    return fail(422, "INVALID_DATE", "تاریخ شروع بعد از تاریخ پایان است");
  }

  const ds = demoStore.data;
  // The target must exist, otherwise a typo would silently create a dead grade.
  if (input.scope === "product" && !ds.products.some(product => product.id === input.target)) return fail(422, "UNKNOWN_TARGET", "کالای انتخاب‌شده پیدا نشد");
  if (input.scope === "category" && !ds.products.some(product => product.category === input.target)) return fail(422, "UNKNOWN_TARGET", "دستهٔ انتخاب‌شده کالایی ندارد");
  if (input.scope === "brand" && !ds.products.some(product => product.brand === input.target)) return fail(422, "UNKNOWN_TARGET", "برند انتخاب‌شده کالایی ندارد");
  if (input.visitorIds.some(id => !ds.users.some(user => user.id === id && user.role === "visitor"))) return fail(422, "UNKNOWN_VISITOR", "یکی از ویزیتورهای انتخاب‌شده معتبر نیست");

  const saved = demoStore.mutate(data => {
    const now = new Date().toISOString();
    const record: CommissionGrade = {
      id: input.id ?? `cg-${Date.now().toString(36)}`,
      scope: input.scope, target: input.target, ratePct: input.ratePct,
      visitorIds: [...new Set(input.visitorIds)],
      startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null,
      priority: input.priority, active: input.active, note: input.note,
      createdAt: now, updatedAt: now, demo: true,
    };
    const index = data.commissionGrades.findIndex(grade => grade.id === record.id);
    if (index >= 0) {
      record.createdAt = data.commissionGrades[index].createdAt;
      data.commissionGrades[index] = record;
    } else {
      data.commissionGrades.push(record);
    }
    const scopeLabel = record.scope === "product" ? "کالا" : record.scope === "brand" ? "برند" : "دستهٔ";
    data.activities.unshift({
      id: `act-${Date.now().toString(36)}`, type: "access.updated", demo: true,
      message: `گرید پورسانت ${scopeLabel} ${record.target} روی ${record.ratePct}٪ تنظیم شد`,
      createdAt: now,
    });
    return record;
  });

  return ok(decorate([saved], demoStore.data)[0]);
});
