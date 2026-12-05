import { documentScope } from "@/lib/document-scope";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, fail, withErrors, listQuery, apiMeta, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, attendanceViewGate, featureEditGate } from "@/lib/server-auth";
import {
  attendanceModeFor, attendanceRecordUserId, attendanceSettingsOf, classifyAttendanceCheckIn,
  classifyAttendanceCheckOut, distanceToAttendanceTarget, getAttendanceShift,
  getAttendanceTargets, nearestAttendanceTarget, tehranDateKey,
} from "@/lib/attendance";
import type { Attendance, AttendanceRecord, AttendanceTarget, DemoDataset, User } from "@/lib/types";

const pointSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().positive().max(10_000),
});
const actionSchema = z.object({ action: z.enum(["check_in", "check_out"]), location: pointSchema });

/** Admin-only manual correction: a punch the field could not register (no signal, forgotten). */
const manualSchema = z.object({
  action: z.literal("manual"),
  userId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkIn: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  checkOut: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  breakMinutes: z.number().int().min(0).max(600).default(0),
  reason: z.string().min(3).max(200),
});

const enrich = (records: Attendance[], users: User[]): AttendanceRecord[] =>
  records.map(record => {
    const user = users.find(candidate => candidate.id === attendanceRecordUserId(record));
    return { ...record, userName: user?.name ?? "کاربر حذف‌شده", userRole: user?.role ?? "visitor" };
  });

function resolveTargets(ds: DemoDataset, userId: string, now: Date) {
  const user = ds.users.find(candidate => candidate.id === userId)!;
  const mode = attendanceModeFor(user);
  const date = tehranDateKey(now);
  const settings = attendanceSettingsOf(ds);
  const shift = getAttendanceShift(now, mode, settings);
  return {
    user, mode, date, shift, settings,
    // every place the person may punch from today (all planned shops + the office)
    checkInTargets: getAttendanceTargets(ds, user, "check_in", date),
    checkOutTargets: getAttendanceTargets(ds, user, "check_out", date),
    record: ds.attendance.find(record => attendanceRecordUserId(record) === user.id && record.date === date) ?? null,
  };
}

export const GET = withErrors(async (req: NextRequest) => {
  const viewGate = attendanceViewGate(req); if (viewGate) return viewGate;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const now = new Date();
  const { session } = auth;
  const selfData = resolveTargets(ds, session.userId, now);

  let visible = ds.attendance;
  if (session.role === "visitor") {
    visible = visible.filter(record => attendanceRecordUserId(record) === session.userId);
  } else {
    if (session.role === "sales_supervisor") {
      const scope = documentScope(ds, session);
      visible = visible.filter(record => attendanceRecordUserId(record) === session.userId || scope.allowedOwner(attendanceRecordUserId(record)));
    }
    const userId = req.nextUrl.searchParams.get("user_id");
    const mode = req.nextUrl.searchParams.get("mode");
    if (userId) visible = visible.filter(record => attendanceRecordUserId(record) === userId);
    if (mode === "fixed_staff" || mode === "route_visitor") visible = visible.filter(record => record.mode === mode);
  }

  const l = listQuery(visible as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (record, sp) => {
      const date = sp.get("date"); if (date && record.date !== date) return false;
      const status = sp.get("status"); if (status && record.status !== status) return false;
      const visitorId = sp.get("visitor_id"); if (visitorId && record.visitorId !== visitorId) return false;
      return true;
    },
    sortDefault: "date", perPageDefault: 40,
  });
  const today = visible.filter(record => record.date === selfData.date && record.checkIn != null);
  const lateCount = today.filter(record => record.status === "late").length;
  const self = {
    mode: selfData.mode,
    modeLabel: selfData.mode === "route_visitor" ? "ویزیتور مسیرمحور" : "پرسنل ثابت — محل کار مشخص",
    checkInTarget: selfData.checkInTargets[0] ?? null,
    checkOutTarget: selfData.checkOutTargets[0] ?? null,
    // the full list: a visitor standing at shop #3 may punch there even if #1 is the default
    checkInTargets: selfData.checkInTargets,
    checkOutTargets: selfData.checkOutTargets,
    radiusM: selfData.mode === "route_visitor" ? selfData.settings.visitRadiusM : selfData.settings.officeRadiusM,
    maxAccuracyM: selfData.settings.maxAccuracyM,
    shift: selfData.shift,
    record: selfData.record,
    settings: {
      allowVisitPunch: selfData.settings.allowVisitPunch,
      allowOfficePunch: selfData.settings.allowOfficePunch,
      allowWithoutGps: selfData.settings.allowWithoutGps,
      overtimeAfterMinutes: selfData.settings.overtimeAfterMinutes,
      standardDailyMinutes: selfData.settings.standardDailyMinutes,
    },
  };
  return ok({
    items: enrich(l.items as unknown as Attendance[], ds.users),
    summary: {
      totalRecords: visible.length,
      todayPresent: today.length,
      todayLate: lateCount,
      gpsVerifiedToday: today.filter(record => record.gpsVerified).length,
    },
    self,
  }, apiMeta(l));
});

export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
  // Two very different rights share this endpoint:
  //   • a GPS punch is *self-service* — everyone punches only for themselves, so it needs
  //     view access (a visitor's baseline), not edit on the whole attendance section;
  //   • `manual` corrections touch someone else's payroll and need edit + a reason.
  const raw = await req.clone().json().catch(() => ({} as Record<string, unknown>));
  if ((raw as { action?: string }).action === "manual") {
    const editGate = featureEditGate("attendance")(req); if (editGate) return editGate;
    return handleManual(req, auth.session);
  }
  const punchGate = attendanceViewGate(req); if (punchGate) return punchGate;
  const parsed = await parseBody(req, actionSchema);
  if ("response" in parsed) return parsed.response;
  const { session } = auth;
  const ds = demoStore.data;
  const now = new Date();
  const context = resolveTargets(ds, session.userId, now);
  const { user, mode, date, shift } = context;
  const { action, location } = parsed.data;

  if (mode === "fixed_staff" && !shift.workingDay) {
    return fail(409, "ATTENDANCE_NON_WORKDAY", "امروز طبق برنامهٔ کاری، روز تعطیل پرسنل ثابت است");
  }
  const maxAccuracyM = context.settings.maxAccuracyM;
  if (location.accuracy > maxAccuracyM) {
    return fail(422, "GPS_ACCURACY_LOW", `دقت GPS کافی نیست؛ حداکثر خطای مجاز ${maxAccuracyM} متر است`, {
      accuracyM: Math.round(location.accuracy), maxAccuracyM,
    });
  }

  const candidates = action === "check_in" ? context.checkInTargets : context.checkOutTargets;
  if (!candidates.length) {
    return fail(409, "ATTENDANCE_LOCATION_NOT_CONFIGURED", mode === "route_visitor"
      ? "برای امروز نه ویزیت دارای مختصات دارید و نه دفتر/مکان ثابتی برای شما فعال است"
      : "مختصات محل ثابت کار تنظیم نشده است");
  }
  // Accept the *closest allowed place*: shop #3 is as valid as shop #1, and the office is valid everywhere.
  const nearest = nearestAttendanceTarget([location.lng, location.lat], candidates)!;
  const target: AttendanceTarget = nearest.target;
  const allowedRadius = target.radiusM ?? (target.kind === "office" ? context.settings.officeRadiusM : context.settings.visitRadiusM);
  const distanceM = nearest.distanceM;
  if (distanceM > allowedRadius) {
    const nearestAny = candidates.slice(0, 3).map(candidate => `${candidate.label} (${distanceToAttendanceTarget([location.lng, location.lat], candidate)} متر)`).join(" · ");
    return fail(422, "OUTSIDE_ATTENDANCE_GEOFENCE",
      `برای ثبت حضور باید حداکثر ${allowedRadius} متر با یکی از مکان‌های مجاز فاصله داشته باشید. نزدیک‌ترین گزینه‌ها: ${nearestAny}`, {
        distanceM, radiusM: allowedRadius, target,
        allowed: candidates.map(candidate => ({ label: candidate.label, kind: candidate.kind, radiusM: candidate.radiusM ?? allowedRadius })),
      });
  }

  const result = demoStore.mutate(ds2 => {
    let record = ds2.attendance.find(item => attendanceRecordUserId(item) === user.id && item.date === date);
    if (action === "check_in") {
      if (record?.checkIn) return { error: "ALREADY_CHECKED_IN" as const };
      if (record?.checkOut) return { error: "ATTENDANCE_ALREADY_CLOSED" as const };
      const checkIn = now.toISOString();
      const classification = classifyAttendanceCheckIn(now, shift);
      if (!record) {
        record = {
          id: `att-${randomUUID()}`, userId: user.id, visitorId: mode === "route_visitor" ? user.id : null,
          mode, date, checkIn, checkOut: null, breakMinutes: 0,
          status: classification.status, gpsVerified: true,
          checkInLocation: { lat: location.lat, lng: location.lng }, checkOutLocation: null,
          checkInAccuracyM: Math.round(location.accuracy), checkOutAccuracyM: null,
          checkInTarget: target, checkOutTarget: null,
          lateMinutes: classification.lateMinutes, earlyDepartureMinutes: 0, simulated: false,
        };
        ds2.attendance.push(record);
      } else {
        record.checkIn = checkIn;
        record.status = classification.status;
        record.gpsVerified = true;
        record.checkInLocation = { lat: location.lat, lng: location.lng };
        record.checkInAccuracyM = Math.round(location.accuracy);
        record.lateMinutes = classification.lateMinutes;
        record.simulated = false;
      }
      ds2.activities.unshift({
        id: `act-${randomUUID()}`, type: "attendance.checkin",
        message: `${user.name} ورود را در ${target.label} ثبت کرد${classification.status === "late" ? ` (${classification.lateMinutes} دقیقه پس از شروع شیفت)` : ""}`,
        visitorId: mode === "route_visitor" ? user.id : null, createdAt: checkIn, demo: true,
      });
      return { record };
    }

    if (!record?.checkIn) return { error: "CHECK_IN_REQUIRED" as const };
    if (record.checkOut) return { error: "ALREADY_CHECKED_OUT" as const };
    const checkOut = now.toISOString();
    const classification = classifyAttendanceCheckOut(now, shift, record.status);
    record.checkOut = checkOut;
    record.status = classification.status;
    record.gpsVerified = true;
    record.checkOutLocation = { lat: location.lat, lng: location.lng };
    record.checkOutAccuracyM = Math.round(location.accuracy);
    record.checkOutTarget = target;
    record.earlyDepartureMinutes = classification.earlyDepartureMinutes;
    record.simulated = false;
    ds2.activities.unshift({
      id: `act-${randomUUID()}`, type: "attendance.checkout",
      message: `${user.name} خروج را در ${target.label} ثبت کرد${classification.status === "early_departure" ? ` (${classification.earlyDepartureMinutes} دقیقه زودتر از پایان شیفت)` : ""}`,
      visitorId: mode === "route_visitor" ? user.id : null, createdAt: checkOut, demo: true,
    });
    return { record };
  });

  if ("error" in result && result.error) {
    if (result.error === "ALREADY_CHECKED_IN") return fail(409, result.error, "ورود امروز قبلاً ثبت شده است");
    if (result.error === "ATTENDANCE_ALREADY_CLOSED") return fail(409, result.error, "حضور امروز قبلاً بسته شده است و امکان ثبت ورود مجدد وجود ندارد");
    if (result.error === "CHECK_IN_REQUIRED") return fail(409, result.error, "ابتدا باید ورود امروز را ثبت کنید");
    return fail(409, result.error, "خروج امروز قبلاً ثبت شده است");
  }
  if (!result.record) return fail(500, "ATTENDANCE_SAVE_FAILED", "ذخیرهٔ حضور و غیاب انجام نشد");
  return created(enrich([result.record], demoStore.data.users)[0]);
});

/**
 * مدیر می‌تواند یک ثبت فراموش‌شده را اصلاح/ایجاد کند (بدون GPS، با دلیل اجباری).
 * این تنها راه ورود داده به حضور و غیاب بدون موقعیت است و در گزارش با برچسب «دستی» دیده می‌شود.
 */
async function handleManual(req: NextRequest, session: { userId: string }) {
  const parsed = await parseBody(req, manualSchema);
  if ("response" in parsed) return parsed.response;
  const input = parsed.data;
  if (session.userId === input.userId) {
    return fail(403, "MANUAL_SELF_PUNCH", "ثبت دستی فقط برای پرسنل دیگر توسط مدیر مجاز است");
  }
  const ds = demoStore.data;
  const target = ds.users.find(user => user.id === input.userId);
  if (!target) return fail(422, "UNKNOWN_USER", "کاربر انتخاب‌شده پیدا نشد");
  if (input.checkOut && input.checkOut <= input.checkIn) {
    return fail(422, "INVALID_WINDOW", "ساعت خروج باید بعد از ورود باشد");
  }
  const mode = attendanceModeFor(target);
  const shift = getAttendanceShift(new Date(`${input.date}T12:00:00Z`), mode, attendanceSettingsOf(ds));
  const toIso = (clock: string) => new Date(`${input.date}T${clock}:00+03:30`).toISOString();
  const saved = demoStore.mutate(data => {
    const existing = data.attendance.find(record => attendanceRecordUserId(record) === input.userId && record.date === input.date);
    const checkIn = toIso(input.checkIn);
    const checkOut = input.checkOut ? toIso(input.checkOut) : null;
    const lateMinutes = Math.max(0, (Number(input.checkIn.slice(0, 2)) * 60 + Number(input.checkIn.slice(3, 5))) - (Number(shift.start.slice(0, 2)) * 60 + Number(shift.start.slice(3, 5))));
    const earlyDepartureMinutes = checkOut
      ? Math.max(0, (Number(shift.end.slice(0, 2)) * 60 + Number(shift.end.slice(3, 5))) - (Number(input.checkOut!.slice(0, 2)) * 60 + Number(input.checkOut!.slice(3, 5))))
      : 0;
    const status: Attendance["status"] = lateMinutes > shift.graceMinutes ? "late" : earlyDepartureMinutes > shift.graceMinutes ? "early_departure" : "present";
    const record: Attendance = existing ?? {
      id: `att-${randomUUID()}`, userId: target.id, visitorId: mode === "route_visitor" ? target.id : null,
      mode, date: input.date, checkIn: null, checkOut: null, breakMinutes: 0,
      status: "present", gpsVerified: false, checkInLocation: null, checkOutLocation: null,
      checkInAccuracyM: null, checkOutAccuracyM: null, lateMinutes: 0, earlyDepartureMinutes: 0, simulated: false,
    };
    record.checkIn = checkIn;
    record.checkOut = checkOut;
    record.breakMinutes = input.breakMinutes;
    record.status = status;
    record.lateMinutes = lateMinutes;
    record.earlyDepartureMinutes = earlyDepartureMinutes;
    record.gpsVerified = false;
    record.checkInTarget = { kind: "manual", label: "ثبت دستی مدیر", lat: 0, lng: 0 };
    record.checkOutTarget = checkOut ? { kind: "manual", label: "ثبت دستی مدیر", lat: 0, lng: 0 } : null;
    record.manualBy = session.userId;
    record.manualReason = input.reason;
    if (!existing) data.attendance.push(record);
    return record;
  });
  return ok(enrich([saved], ds.users)[0]);
}
