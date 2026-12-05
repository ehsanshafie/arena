// ─── سیاست حضور و مکان‌های مجاز ثبت ───
// GET  /api/v1/attendance/settings   → policy + the punchable locations (+ who they apply to)
// POST /api/v1/attendance/settings   → { action: "saveSettings" | "saveLocation" | "deleteLocation" }
//
// Only the general manager (settings.manage) may change this: it decides where the whole
// team is allowed to punch in, which is payroll-relevant.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, fail, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, settingsManageGate } from "@/lib/server-auth";
import { attendanceSettingsOf } from "@/lib/attendance";
import { randomUUID } from "node:crypto";
import type { WorkLocation } from "@/lib/types";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "ساعت باید به شکل HH:mm باشد");

const shiftRuleSchema = z.object({
  workingDay: z.boolean(),
  start: clock,
  end: clock,
  graceMinutes: z.number().int().min(0).max(120),
  earlyGraceMinutes: z.number().int().min(0).max(120).optional(),
});

const settingsSchema = z.object({
  allowVisitPunch: z.boolean(),
  allowOfficePunch: z.boolean(),
  fixedStaffUseOffice: z.boolean(),
  visitRadiusM: z.number().int().min(30).max(3000),
  officeRadiusM: z.number().int().min(30).max(3000),
  maxAccuracyM: z.number().int().min(20).max(2000),
  graceMinutes: z.number().int().min(0).max(120),
  earlyGraceMinutes: z.number().int().min(0).max(120).default(15),
  allowWithoutGps: z.boolean(),
  overtimeAfterMinutes: z.number().int().min(240).max(16 * 60),
  standardDailyMinutes: z.number().int().min(240).max(12 * 60),
  shiftStart: clock,
  shiftEnd: clock,
  minWorkMinutesForPresent: z.number().int().min(30).max(12 * 60),
  absenceCountsWhenNoPunch: z.boolean(),
  weekendDays: z.array(z.enum(["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"])).max(3),
  shifts: z.object({ fixed_staff: shiftRuleSchema, route_visitor: shiftRuleSchema }).nullable(),
}).superRefine((value, ctx) => {
  // A shift whose end is not after its start would make every punch «late» and every
  // worked minute negative; reject it at the edge instead of storing nonsense.
  for (const [mode, rule] of Object.entries(value.shifts ?? { fixed_staff: value, route_visitor: value })) {
    if (rule.start >= rule.end) {
      ctx.addIssue({ code: "custom", path: ["shifts", mode], message: `ساعت پایان شیفت ${mode === "fixed_staff" ? "پرسنل ثابت" : "ویزیتور"} باید بعد از شروع باشد` });
    }
  }
});

const locationSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2).max(80),
  address: z.string().max(200).default(""),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  radiusM: z.number().int().min(30).max(3000),
  active: z.boolean().default(true),
  visitorIds: z.array(z.string()).default([]),
  note: z.string().max(200).default(""),
});

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveSettings"), settings: settingsSchema }),
  z.object({ action: z.literal("saveLocation"), location: locationSchema }),
  z.object({ action: z.literal("deleteLocation"), id: z.string().min(1) }),
]);

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const canManage = auth.session.role === "general_manager";
  return ok({
    settings: attendanceSettingsOf(ds),
    locations: ds.workLocations ?? [],
    visitors: ds.users.filter(user => user.role === "visitor").map(user => ({
      id: user.id, name: user.name, initials: user.initials, avatarColor: user.avatarColor,
    })),
    canManage,
    /** the report and the punch screen both read this to explain what is allowed */
    summary: {
      visitPunch: attendanceSettingsOf(ds).allowVisitPunch ? "ثبت در محل ویزیت‌های همان روز" : "غیرفعال",
      officePunch: attendanceSettingsOf(ds).allowOfficePunch ? "ثبت در دفتر / مکان ثابت" : "غیرفعال",
      earlyGraceMinutes: attendanceSettingsOf(ds).earlyGraceMinutes ?? attendanceSettingsOf(ds).graceMinutes,
      activeLocations: (ds.workLocations ?? []).filter(location => location.active).length,
    },
  });
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const parsed = await parseBody(req, bodySchema);
  if ("response" in parsed) return parsed.response;
  const body = parsed.data;
  const now = new Date().toISOString();
  const ds = demoStore.data;

  if (body.action === "saveSettings") {
    const saved = demoStore.mutate(data => {
      data.attendanceSettings = { ...body.settings, updatedAt: now, updatedBy: auth.session.userId };
      return data.attendanceSettings;
    });
    return ok(saved);
  }

  if (body.action === "deleteLocation") {
    const removed = demoStore.mutate(data => {
      const before = (data.workLocations ?? []).length;
      data.workLocations = (data.workLocations ?? []).filter(location => location.id !== body.id);
      return before !== data.workLocations.length;
    });
    if (!removed) return fail(404, "NOT_FOUND", "این مکان پیدا نشد");
    return ok({ deleted: body.id });
  }

  const input = body.location;
  const unknownVisitor = input.visitorIds.find(id => !ds.users.some(user => user.id === id && user.role === "visitor"));
  if (unknownVisitor) return fail(422, "UNKNOWN_VISITOR", "ویزیتور انتخاب‌شده پیدا نشد");

  const saved = demoStore.mutate(data => {
    data.workLocations = data.workLocations ?? [];
    const existingIndex = input.id ? data.workLocations.findIndex(location => location.id === input.id) : -1;
    if (existingIndex >= 0) {
      data.workLocations[existingIndex] = { ...data.workLocations[existingIndex], ...input, id: input.id!, radiusM: input.radiusM };
      return data.workLocations[existingIndex];
    }
    const created: WorkLocation = {
      id: `loc-${randomUUID().slice(0, 8)}`, ...input, demo: true,
    };
    data.workLocations.push(created);
    return created;
  });
  return ok(saved);
});
