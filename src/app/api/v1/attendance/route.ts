import { documentScope } from "@/lib/document-scope";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, fail, withErrors, listQuery, apiMeta, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, attendanceViewGate, featureEditGate } from "@/lib/server-auth";
import {
  ATTENDANCE_GEOFENCE_RADIUS_M, ATTENDANCE_MAX_GPS_ACCURACY_M,
  attendanceModeFor, attendanceRecordUserId, classifyAttendanceCheckIn,
  classifyAttendanceCheckOut, distanceToAttendanceTarget, getAttendanceShift,
  getAttendanceTarget, tehranDateKey,
} from "@/lib/attendance";
import type { Attendance, AttendanceRecord, AttendanceTarget, DemoDataset, User } from "@/lib/types";

const pointSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().positive().max(10_000),
});
const actionSchema = z.object({ action: z.enum(["check_in", "check_out"]), location: pointSchema });

const enrich = (records: Attendance[], users: User[]): AttendanceRecord[] =>
  records.map(record => {
    const user = users.find(candidate => candidate.id === attendanceRecordUserId(record));
    return { ...record, userName: user?.name ?? "کاربر حذف‌شده", userRole: user?.role ?? "visitor" };
  });

function resolveTargets(ds: DemoDataset, userId: string, now: Date) {
  const user = ds.users.find(candidate => candidate.id === userId)!;
  const mode = attendanceModeFor(user);
  const date = tehranDateKey(now);
  const shift = getAttendanceShift(now, mode);
  return {
    user, mode, date, shift,
    checkInTarget: getAttendanceTarget(ds, user, "check_in", date),
    checkOutTarget: getAttendanceTarget(ds, user, "check_out", date),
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
    checkInTarget: selfData.checkInTarget,
    checkOutTarget: selfData.checkOutTarget,
    radiusM: ATTENDANCE_GEOFENCE_RADIUS_M,
    maxAccuracyM: ATTENDANCE_MAX_GPS_ACCURACY_M,
    shift: selfData.shift,
    record: selfData.record,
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
  const editGate = featureEditGate("attendance")(req); if (editGate) return editGate;
  const auth = requireAuth(req);
  if ("response" in auth) return auth.response;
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
  if (location.accuracy > ATTENDANCE_MAX_GPS_ACCURACY_M) {
    return fail(422, "GPS_ACCURACY_LOW", `دقت GPS کافی نیست؛ حداکثر خطای مجاز ${ATTENDANCE_MAX_GPS_ACCURACY_M} متر است`, {
      accuracyM: Math.round(location.accuracy), maxAccuracyM: ATTENDANCE_MAX_GPS_ACCURACY_M,
    });
  }

  const target: AttendanceTarget | null = action === "check_in" ? context.checkInTarget : context.checkOutTarget;
  if (!target) {
    return fail(409, "ATTENDANCE_LOCATION_NOT_CONFIGURED", mode === "route_visitor"
      ? "برای امروز مسیر یا ویزیت دارای مختصات ثبت نشده است"
      : "مختصات محل ثابت کار تنظیم نشده است");
  }
  const distanceM = distanceToAttendanceTarget([location.lng, location.lat], target);
  if (distanceM > ATTENDANCE_GEOFENCE_RADIUS_M) {
    return fail(422, "OUTSIDE_ATTENDANCE_GEOFENCE", `برای ثبت حضور باید حداکثر ${ATTENDANCE_GEOFENCE_RADIUS_M} متر با «${target.label}» فاصله داشته باشید`, {
      distanceM, radiusM: ATTENDANCE_GEOFENCE_RADIUS_M, target,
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
