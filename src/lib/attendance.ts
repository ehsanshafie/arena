import { haversineM, type LngLat } from "@/infrastructure/maps/geo";
import { HQ } from "@/infrastructure/mock/reference-data";
import type {
  Attendance, AttendanceMode, AttendanceSettings, AttendanceShift, AttendanceTarget, DemoDataset, User, WorkLocation,
} from "@/lib/types";

export { ATTENDANCE_TIMEZONE } from "@/lib/timezone";
import { ATTENDANCE_TIMEZONE } from "@/lib/timezone";
export const ATTENDANCE_GEOFENCE_RADIUS_M = positiveInteger(process.env.NEXT_PUBLIC_ATTENDANCE_GEOFENCE_RADIUS_M, 150);
export const ATTENDANCE_MAX_GPS_ACCURACY_M = positiveInteger(process.env.NEXT_PUBLIC_ATTENDANCE_MAX_GPS_ACCURACY_M, 150);
export const ATTENDANCE_GRACE_MINUTES = nonNegativeInteger(process.env.NEXT_PUBLIC_ATTENDANCE_GRACE_MINUTES, 15);

const clockValue = (value: string | undefined, fallback: string) => {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return fallback;
  const [hours, minutes] = value.split(":").map(Number);
  return hours <= 23 && minutes <= 59 ? value : fallback;
};
const coordinateValue = (value: string | undefined, fallback: number, min: number, max: number) => {
  if (!value?.trim()) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
};
function positiveInteger(value: string | undefined, fallback: number): number {
  if (!value?.trim()) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
function nonNegativeInteger(value: string | undefined, fallback: number): number {
  if (!value?.trim()) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

const FIXED_SHIFT_START = clockValue(process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_SHIFT_START, "08:00");
const FIXED_SHIFT_END = clockValue(process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_SHIFT_END, "17:00");
const FIXED_SHORT_DAY = process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_SHORT_DAY || "Thu";
const FIXED_SHORT_DAY_END = clockValue(process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_SHORT_DAY_END, "13:00");
const VISITOR_SHIFT_START = clockValue(process.env.NEXT_PUBLIC_ATTENDANCE_VISITOR_SHIFT_START, "08:30");
const VISITOR_SHIFT_END = clockValue(process.env.NEXT_PUBLIC_ATTENDANCE_VISITOR_SHIFT_END, "17:00");
const WEEKDAY_KEYS = new Set(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
const FIXED_WORKING_DAYS = new Set(
  (process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_WORKDAYS || "Sat,Sun,Mon,Tue,Wed,Thu")
    .split(",").map(day => day.trim()).filter(day => WEEKDAY_KEYS.has(day)),
);

/** Defaults for the self-service attendance policy (all of it is editable in Settings). */
export function defaultAttendanceSettings(): AttendanceSettings {
  return {
    allowVisitPunch: true,
    allowOfficePunch: true,
    fixedStaffUseOffice: true,
    visitRadiusM: ATTENDANCE_GEOFENCE_RADIUS_M,
    officeRadiusM: ATTENDANCE_GEOFENCE_RADIUS_M,
    maxAccuracyM: ATTENDANCE_MAX_GPS_ACCURACY_M,
    graceMinutes: ATTENDANCE_GRACE_MINUTES,
    earlyGraceMinutes: ATTENDANCE_GRACE_MINUTES,
    allowWithoutGps: false,
    overtimeAfterMinutes: 9 * 60,
    standardDailyMinutes: 8 * 60,
    shiftStart: VISITOR_SHIFT_START,
    shiftEnd: VISITOR_SHIFT_END,
    minWorkMinutesForPresent: 180,
    absenceCountsWhenNoPunch: true,
    weekendDays: ["Fri"],
    // Each staff type gets its own clock and grace window; both are editable in Settings.
    shifts: {
      fixed_staff: { workingDay: true, start: FIXED_SHIFT_START, end: FIXED_SHIFT_END, graceMinutes: ATTENDANCE_GRACE_MINUTES },
      route_visitor: { workingDay: true, start: VISITOR_SHIFT_START, end: VISITOR_SHIFT_END, graceMinutes: ATTENDANCE_GRACE_MINUTES },
    },
    updatedAt: null, updatedBy: null,
  };
}

/**
 * Settings of a dataset, merged over the defaults *per field and per shift* so a snapshot
 * written before a field existed never yields `undefined` — and a partially stored
 * `shifts` object keeps the default clock for the missing side.
 */
export function attendanceSettingsOf(ds: Pick<DemoDataset, "attendanceSettings">): AttendanceSettings {
  const defaults = defaultAttendanceSettings();
  const stored = ds.attendanceSettings as Partial<AttendanceSettings> | undefined;
  if (!stored) return defaults;
  const shifts = stored.shifts;
  return {
    ...defaults,
    ...stored,
    weekendDays: Array.isArray(stored.weekendDays) && stored.weekendDays.length ? stored.weekendDays : defaults.weekendDays,
    shifts: shifts
      ? {
        fixed_staff: { ...defaults.shifts!.fixed_staff, ...(shifts.fixed_staff ?? {}) },
        route_visitor: { ...defaults.shifts!.route_visitor, ...(shifts.route_visitor ?? {}) },
      }
      : defaults.shifts,
  };
}

/**
 * Every active company location this person may punch from.
 * The first version returned only `.find(...)` — a single place — so a second or third
 * location the manager created was never offered and its geofence refused every punch.
 */
export function officeLocationsFor(ds: DemoDataset, user: User): WorkLocation[] {
  const settings = attendanceSettingsOf(ds);
  if (user.role === "visitor" ? !settings.allowOfficePunch : !settings.fixedStaffUseOffice) return [];
  return (ds.workLocations ?? []).filter(location =>
    location.active && (!location.visitorIds?.length || location.visitorIds.includes(user.id)),
  );
}

/** Primary company location (kept for callers that only need one, e.g. defaults in UI). */
export function officeLocationFor(ds: DemoDataset, user: User): WorkLocation | null {
  return officeLocationsFor(ds, user)[0] ?? null;
}

export const ATTENDANCE_FIXED_HQ: AttendanceTarget = {
  label: process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_HQ_NAME || HQ.name,
  lat: coordinateValue(process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_HQ_LAT, HQ.lat, -90, 90),
  lng: coordinateValue(process.env.NEXT_PUBLIC_ATTENDANCE_FIXED_HQ_LNG, HQ.lng, -180, 180),
};

const datePartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: ATTENDANCE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: ATTENDANCE_TIMEZONE, weekday: "short",
});
const clockFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: ATTENDANCE_TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function tehranDateKey(value: Date): string {
  const parts = Object.fromEntries(datePartsFormatter.formatToParts(value).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function tehranMinutesOfDay(value: Date): number {
  const parts = Object.fromEntries(clockFormatter.formatToParts(value).map(p => [p.type, p.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}

export function attendanceModeFor(user: Pick<User, "role">): AttendanceMode {
  return user.role === "visitor" ? "route_visitor" : "fixed_staff";
}

export function getAttendanceShift(
  now: Date,
  mode: AttendanceMode,
  settings: AttendanceSettings = defaultAttendanceSettings(),
): AttendanceShift {
  const weekday = weekdayFormatter.format(now);
  const rule = settings.shifts?.[mode];
  const weekend = (settings.weekendDays ?? ["Fri"]).includes(weekday);

  if (rule) {
    // The manager's rule wins: clock, grace and whether this weekday is a working day.
    const workingDay = rule.workingDay && !weekend;
    return {
      start: rule.start, end: rule.end, workingDay,
      graceMinutes: rule.graceMinutes ?? settings.graceMinutes,
      earlyGraceMinutes: settings.earlyGraceMinutes ?? rule.graceMinutes ?? settings.graceMinutes,
      timezone: ATTENDANCE_TIMEZONE, source: "settings",
      closedReason: workingDay ? null
        : weekend ? `${WEEKDAY_LABELS[weekday] ?? weekday} تعطیل است (تنظیمات هفتهٔ کاری)`
          : "این نوع پرسنل در تنظیمات، روز کاری ندارد",
    };
  }

  // Legacy defaults (no explicit rule stored).
  if (mode === "route_visitor") {
    return {
      start: VISITOR_SHIFT_START, end: VISITOR_SHIFT_END, workingDay: !weekend,
      graceMinutes: settings.graceMinutes, earlyGraceMinutes: settings.earlyGraceMinutes ?? settings.graceMinutes,
      timezone: ATTENDANCE_TIMEZONE, source: "default",
      closedReason: weekend ? `${WEEKDAY_LABELS[weekday] ?? weekday} تعطیل است` : null,
    };
  }
  const workingDay = FIXED_WORKING_DAYS.has(weekday) && !weekend;
  return {
    start: FIXED_SHIFT_START,
    end: weekday === FIXED_SHORT_DAY ? FIXED_SHORT_DAY_END : FIXED_SHIFT_END,
    workingDay,
    graceMinutes: settings.graceMinutes,
    earlyGraceMinutes: settings.earlyGraceMinutes ?? settings.graceMinutes,
    timezone: ATTENDANCE_TIMEZONE, source: "default",
    closedReason: workingDay ? null : `${WEEKDAY_LABELS[weekday] ?? weekday} تعطیل است`,
  };
}

/** نام فارسی روزهای هفته برای پیام «امروز تعطیل است». */
export const WEEKDAY_LABELS: Record<string, string> = {
  Sat: "شنبه", Sun: "یکشنبه", Mon: "دوشنبه", Tue: "سه‌شنبه",
  Wed: "چهارشنبه", Thu: "پنجشنبه", Fri: "جمعه",
};

const asMinutes = (hhmm: string) => {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
};

export function classifyAttendanceCheckIn(now: Date, shift: AttendanceShift): { status: "present" | "late"; lateMinutes: number } {
  const lateMinutes = Math.max(0, tehranMinutesOfDay(now) - asMinutes(shift.start));
  return { status: lateMinutes > shift.graceMinutes ? "late" : "present", lateMinutes };
}

export function classifyAttendanceCheckOut(
  now: Date,
  shift: AttendanceShift,
  priorStatus: Attendance["status"],
): { status: Attendance["status"]; earlyDepartureMinutes: number } {
  const earlyDepartureMinutes = Math.max(0, asMinutes(shift.end) - tehranMinutesOfDay(now));
  // Departing a few minutes early is normal; only past the configured early-leaving grace does
  // it count — a different rule from late arrival, which is why it has its own setting.
  const allowance = shift.earlyGraceMinutes ?? shift.graceMinutes;
  return {
    status: earlyDepartureMinutes > allowance ? "early_departure" : priorStatus === "late" ? "late" : "present",
    earlyDepartureMinutes,
  };
}

/**
 * Every place a person is allowed to punch today, in priority order:
 *   1. the planned shops of the day (first stop for check-in, last stop for check-out),
 *   2. the office/warehouse they are allowed to use (when the policy allows it).
 * The UI shows the list and the API accepts a punch near *any* of them, which is what the
 * field actually needs: a visitor standing at shop #3 must not be refused because the
 * geofence is pinned to shop #1.
 */
export function getAttendanceTargets(
  ds: DemoDataset,
  user: User,
  action: "check_in" | "check_out",
  dateKey: string,
): AttendanceTarget[] {
  const settings = attendanceSettingsOf(ds);
  const targets: AttendanceTarget[] = [];

  if (user.role === "visitor" && settings.allowVisitPunch) {
    const route = ds.routes
      .filter(r => r.visitorId === user.id && r.date.slice(0, 10) === dateKey && r.status !== "cancelled")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    const routeStops = route ? [...route.stops].sort((a, b) => a.sequence - b.sequence) : [];
    const routeCustomers = routeStops
      .map(stop => ds.customers.find(c => c.id === stop.customerId))
      .filter((c): c is NonNullable<typeof c> => !!c && c.lat != null && c.lng != null);

    if (routeCustomers.length) {
      const ordered = action === "check_in" ? routeCustomers : [...routeCustomers].reverse();
      for (const customer of ordered) {
        targets.push({
          kind: "visit", customerId: customer.id, radiusM: settings.visitRadiusM,
          label: `${action === "check_in" ? "ویزیت" : "ویزیت"}: ${customer.name}`,
          lat: customer.lat!, lng: customer.lng!,
        });
      }
    } else {
      // A visitor may have today's planned visits without a route record.
      const visits = ds.visits
        .filter(v => v.visitorId === user.id && v.status !== "cancelled" && tehranDateKey(new Date(v.plannedAt)) === dateKey)
        .sort((a, b) => a.plannedAt.localeCompare(b.plannedAt));
      const ordered = action === "check_in" ? visits : [...visits].reverse();
      const seen = new Set<string>(targets.map(target => target.customerId ?? ""));
      for (const visit of ordered) {
        if (seen.has(visit.customerId)) continue;
        const customer = ds.customers.find(c => c.id === visit.customerId);
        if (!customer || customer.lat == null || customer.lng == null) continue;
        seen.add(customer.id);
        targets.push({
          kind: "visit", customerId: customer.id, radiusM: settings.visitRadiusM,
          label: `ویزیت: ${customer.name}`, lat: customer.lat, lng: customer.lng,
        });
      }
    }
  }

  for (const office of officeLocationsFor(ds, user)) {
    targets.push({
      kind: "office", customerId: null, radiusM: office.radiusM || settings.officeRadiusM,
      label: `${office.name}`, lat: office.lat, lng: office.lng,
    });
  }

  if (!targets.length && user.role !== "visitor") {
    targets.push({ ...ATTENDANCE_FIXED_HQ, kind: "office", radiusM: settings.officeRadiusM, customerId: null });
  }
  return targets;
}

/** Backwards-compatible single target: the closest allowed place to a requested action. */
export function getAttendanceTarget(
  ds: DemoDataset,
  user: User,
  action: "check_in" | "check_out",
  dateKey: string,
): AttendanceTarget | null {
  const targets = getAttendanceTargets(ds, user, action, dateKey);
  return targets.find(target => target.kind === "visit") ?? targets[0] ?? null;
}

/** The allowed target closest to a reported position, with its distance in metres. */
export function nearestAttendanceTarget(
  point: LngLat,
  targets: AttendanceTarget[],
): { target: AttendanceTarget; distanceM: number } | null {
  let best: { target: AttendanceTarget; distanceM: number } | null = null;
  for (const target of targets) {
    const distanceM = distanceToAttendanceTarget(point, target);
    if (!best || distanceM < best.distanceM) best = { target, distanceM };
  }
  return best;
}

export function distanceToAttendanceTarget(point: LngLat, target: AttendanceTarget): number {
  return Math.round(haversineM(point, [target.lng, target.lat]));
}

export function attendanceRecordUserId(record: Pick<Attendance, "userId" | "visitorId">): string {
  return record.userId || record.visitorId || "";
}
