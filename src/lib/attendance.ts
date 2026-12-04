import { haversineM, type LngLat } from "@/infrastructure/maps/geo";
import { HQ } from "@/infrastructure/mock/reference-data";
import type {
  Attendance, AttendanceMode, AttendanceShift, AttendanceTarget, DemoDataset, User,
} from "@/lib/types";

const configuredTimezone = process.env.NEXT_PUBLIC_ATTENDANCE_TIMEZONE;
export const ATTENDANCE_TIMEZONE = (() => {
  if (!configuredTimezone) return "Asia/Tehran";
  try { new Intl.DateTimeFormat("en-US", { timeZone: configuredTimezone }); return configuredTimezone; }
  catch { return "Asia/Tehran"; }
})();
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

export function getAttendanceShift(now: Date, mode: AttendanceMode): AttendanceShift {
  const weekday = weekdayFormatter.format(now);
  if (mode === "route_visitor") {
    return { start: VISITOR_SHIFT_START, end: VISITOR_SHIFT_END, workingDay: true, graceMinutes: ATTENDANCE_GRACE_MINUTES, timezone: ATTENDANCE_TIMEZONE };
  }
  const workingDay = FIXED_WORKING_DAYS.has(weekday);
  return {
    start: FIXED_SHIFT_START,
    end: weekday === FIXED_SHORT_DAY ? FIXED_SHORT_DAY_END : FIXED_SHIFT_END,
    workingDay,
    graceMinutes: ATTENDANCE_GRACE_MINUTES,
    timezone: ATTENDANCE_TIMEZONE,
  };
}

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
  return {
    status: earlyDepartureMinutes > shift.graceMinutes ? "early_departure" : priorStatus === "late" ? "late" : "present",
    earlyDepartureMinutes,
  };
}

function targetFromCustomer(ds: DemoDataset, customerId: string, labelPrefix: string): AttendanceTarget | null {
  const customer = ds.customers.find(c => c.id === customerId);
  if (!customer || customer.lat == null || customer.lng == null) return null;
  return { label: `${labelPrefix}: ${customer.name}`, lat: customer.lat, lng: customer.lng };
}

export function getAttendanceTarget(
  ds: DemoDataset,
  user: User,
  action: "check_in" | "check_out",
  dateKey: string,
): AttendanceTarget | null {
  if (user.role !== "visitor") return ATTENDANCE_FIXED_HQ;

  const route = ds.routes
    .filter(r => r.visitorId === user.id && r.date.slice(0, 10) === dateKey && r.status !== "cancelled")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  const routeStops = route
    ? [...route.stops].sort((a, b) => a.sequence - b.sequence)
    : [];
  const routeCustomers = routeStops
    .map(stop => ds.customers.find(c => c.id === stop.customerId))
    .filter((c): c is NonNullable<typeof c> => !!c && c.lat != null && c.lng != null);

  if (routeCustomers.length) {
    const customer = action === "check_in" ? routeCustomers[0] : routeCustomers[routeCustomers.length - 1];
    return { label: `${action === "check_in" ? "اولین ویزیت" : "آخرین ویزیت"}: ${customer.name}`, lat: customer.lat!, lng: customer.lng! };
  }

  // A visitor may have today's planned visits without a route record. Use their first/last geocoded visit.
  const visits = ds.visits
    .filter(v => v.visitorId === user.id && v.status !== "cancelled" && tehranDateKey(new Date(v.plannedAt)) === dateKey)
    .sort((a, b) => a.plannedAt.localeCompare(b.plannedAt));
  const orderedVisits = action === "check_in" ? visits : [...visits].reverse();
  for (const visit of orderedVisits) {
    const target = targetFromCustomer(ds, visit.customerId, action === "check_in" ? "اولین ویزیت" : "آخرین ویزیت");
    if (target) return target;
  }
  return null;
}

export function distanceToAttendanceTarget(point: LngLat, target: AttendanceTarget): number {
  return Math.round(haversineM(point, [target.lng, target.lat]));
}

export function attendanceRecordUserId(record: Pick<Attendance, "userId" | "visitorId">): string {
  return record.userId || record.visitorId || "";
}
