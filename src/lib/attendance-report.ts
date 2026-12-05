// ─── حضور و غیاب: موتور گزارش ───
// Pure functions over the stored attendance records. Everything the /attendance/report page
// shows (daily hours, monthly totals, per-person summaries, anomalies, projections) is
// computed here so the numbers cannot drift between cards, tables and exports.
//
// Definitions (deliberate and documented for payroll):
//   workedMinutes = (checkOut − checkIn) − breakMinutes          … a closed shift
//   openMinutes   = now − checkIn                                 … still on shift (today only)
//   lateMinutes   = max(0, checkIn − shiftStart)                  … after the grace window
//   earlyMinutes  = max(0, shiftEnd − checkOut)
//   overtime      = max(0, workedMinutes − overtimeAfterMinutes)
import {
  attendanceRecordUserId, attendanceSettingsOf, tehranDateKey, tehranMinutesOfDay,
} from "@/lib/attendance";
import { ATTENDANCE_STATUS_LABELS as ATTENDANCE_STATUS_FA } from "@/lib/types";
import type { Attendance, AttendanceSettings, DemoDataset, Role } from "@/lib/types";

// Re-export the shared labels so screens never keep their own copy.
export { ATTENDANCE_STATUS_LABELS as ATTENDANCE_STATUS_LABELS_FA } from "@/lib/types";

const minutesBetween = (fromIso: string, toIso: string) => (Date.parse(toIso) - Date.parse(fromIso)) / 60_000;

export interface AttendanceRow {
  record: Attendance;
  userId: string;
  userName: string;
  role: Role | null;
  mode: Attendance["mode"];
  /** worked minutes of a closed shift; null while the shift is still open */
  workedMinutes: number | null;
  openMinutes: number | null;
  lateMinutes: number;
  earlyMinutes: number;
  overtimeMinutes: number;
  /** «حاضر» / «تأخیر» / «خروج زودتر» / «در حال کار» */
  label: string;
  locationLabel: string;
}

export function buildAttendanceRow(record: Attendance, users: DemoDataset["users"], settings: AttendanceSettings, now = new Date()): AttendanceRow {
  const userId = attendanceRecordUserId(record);
  const user = users.find(candidate => candidate.id === userId);
  const breakMinutes = record.breakMinutes ?? 0;
  const workedMinutes = record.checkIn && record.checkOut
    ? Math.max(0, Math.round(minutesBetween(record.checkIn, record.checkOut) - breakMinutes))
    : null;
  const isOpen = !!record.checkIn && !record.checkOut;
  const openMinutes = isOpen && record.checkIn && record.date === tehranDateKey(now)
    ? Math.max(0, Math.round(minutesBetween(record.checkIn, now.toISOString()) - breakMinutes))
    : null;
  const lateMinutes = record.lateMinutes ?? 0;
  const earlyMinutes = record.earlyDepartureMinutes ?? 0;
  const overtimeMinutes = workedMinutes != null ? Math.max(0, workedMinutes - settings.overtimeAfterMinutes) : 0;
  const label = !record.checkIn ? ATTENDANCE_STATUS_FA.absent
    : isOpen ? "در حال کار"
      : ATTENDANCE_STATUS_FA[record.status] ?? "حاضر";
  const locationLabel = record.checkInTarget?.label
    ?? (record.manualBy ? "ثبت دستی مدیر" : record.mode === "route_visitor" ? "موقعیت ویزیت" : "محل ثابت");
  return {
    record, userId, userName: user?.name ?? "کاربر حذف‌شده", role: user?.role ?? null, mode: record.mode,
    workedMinutes, openMinutes, lateMinutes, earlyMinutes, overtimeMinutes, label, locationLabel,
  };
}

export interface AttendanceDayBucket {
  date: string;
  /** کل ساعات بسته‌شدهٔ روز */
  minutes: number;
  /** ساعات در حال جریان (شیفت باز) */
  openMinutes: number;
  records: number;
  late: number;
  absent: number;
  overtimeMinutes: number;
  people: number;
}

export interface AttendanceReportOptions {
  fromKey: string;
  toKey: string;
  userId?: string | null;
  mode?: Attendance["mode"] | null;
  now?: Date;
}

/** Rows of the requested window, already enriched and scope-checked by the caller. */
export function buildAttendanceRows(ds: DemoDataset, records: Attendance[], options: AttendanceReportOptions): AttendanceRow[] {
  const settings = attendanceSettingsOf(ds);
  const now = options.now ?? new Date();
  return records
    .filter(record => record.date >= options.fromKey && record.date <= options.toKey)
    .filter(record => !options.userId || attendanceRecordUserId(record) === options.userId)
    .filter(record => !options.mode || record.mode === options.mode)
    .map(record => buildAttendanceRow(record, ds.users, settings, now))
    .sort((a, b) => b.record.date.localeCompare(a.record.date) || a.userName.localeCompare(b.userName, "fa"));
}

/** One bucket per calendar day of the window, including days without any record. */
export function buildAttendanceDaily(rows: AttendanceRow[], fromKey: string, toKey: string): AttendanceDayBucket[] {
  const days = enumerateDays(fromKey, toKey);
  const byDate = new Map(days.map(date => [date, {
    date, minutes: 0, openMinutes: 0, records: 0, late: 0, absent: 0, overtimeMinutes: 0, people: 0,
  }]));
  const peoplePerDay = new Map<string, Set<string>>();
  for (const row of rows) {
    const bucket = byDate.get(row.record.date);
    if (!bucket) continue;
    bucket.records += 1;
    bucket.minutes += row.workedMinutes ?? 0;
    bucket.openMinutes += row.openMinutes ?? 0;
    bucket.late += row.lateMinutes > 0 ? 1 : 0;
    bucket.absent += row.record.checkIn ? 0 : 1;
    bucket.overtimeMinutes += row.overtimeMinutes;
    const set = peoplePerDay.get(row.record.date) ?? new Set<string>();
    set.add(row.userId); peoplePerDay.set(row.record.date, set);
    bucket.people = set.size;
  }
  return days.map(date => byDate.get(date)!);
}

export interface AttendancePersonSummary {
  userId: string;
  name: string;
  role: Role | null;
  mode: Attendance["mode"];
  days: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  earlyDays: number;
  minutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  /** میانگین ساعات روزهای ثبت‌شده */
  avgMinutes: number | null;
  /** آخرین ثبت (برای «آخرین فعالیت») */
  lastCheckIn: string | null;
  /** درصد حضور نسبت به روزهای کاری پنجره */
  attendancePct: number | null;
}

export function buildAttendancePeople(rows: AttendanceRow[], workingDays: number): AttendancePersonSummary[] {
  const map = new Map<string, AttendancePersonSummary>();
  for (const row of rows) {
    const current = map.get(row.userId) ?? {
      userId: row.userId, name: row.userName, role: row.role, mode: row.mode,
      days: 0, presentDays: 0, lateDays: 0, absentDays: 0, earlyDays: 0,
      minutes: 0, overtimeMinutes: 0, lateMinutes: 0, avgMinutes: null,
      lastCheckIn: null, attendancePct: null,
    };
    current.days += 1;
    if (row.record.checkIn) current.presentDays += 1; else current.absentDays += 1;
    if (row.lateMinutes > 0) current.lateDays += 1;
    if (row.record.status === "early_departure") current.earlyDays += 1;
    current.minutes += row.workedMinutes ?? 0;
    current.overtimeMinutes += row.overtimeMinutes;
    current.lateMinutes += row.lateMinutes;
    if (row.record.checkIn && (!current.lastCheckIn || row.record.checkIn > current.lastCheckIn)) current.lastCheckIn = row.record.checkIn;
    map.set(row.userId, current);
  }
  for (const person of map.values()) {
    const closed = person.presentDays;
    person.avgMinutes = closed > 0 ? Math.round(person.minutes / closed) : null;
    person.attendancePct = workingDays > 0 ? Number(((person.presentDays / workingDays) * 100).toFixed(1)) : null;
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, "fa"));
}

export interface AttendanceTotals {
  records: number;
  people: number;
  workingDays: number;
  minutes: number;
  openMinutes: number;
  overtimeMinutes: number;
  lateDays: number;
  earlyDays: number;
  absentDays: number;
  /** میانگین ساعات هر نفر در روزهای حضور */
  avgMinutesPerDay: number | null;
  /** ساعت کاری مورد انتظار = افراد × روزهای کاری × ساعت استاندارد */
  expectedMinutes: number;
  /** تحقق ساعت کاری (٪) */
  coveragePct: number | null;
  /** تأخیر کل (دقیقه) */
  lateMinutes: number;
}

/**
 * Absences are counted per person and per *elapsed working day* without a punch — a day with
 * no record at all produces no row, so the row list alone cannot express the absence.
 *
 * Three guards keep this honest (all three were violated by the first implementation, which
 * reported 409 absences for a 17-person month):
 *   • future days are never absent,
 *   • a day before the person's first ever punch is not counted (they had not joined),
 *   • only people who appear in the window are considered.
 */
export function countAbsenceDays(
  rows: AttendanceRow[],
  workingDayKeys: string[],
  options: { todayKey: string; firstSeen: Map<string, string>; settings: AttendanceSettings },
): number {
  const { todayKey, firstSeen, settings } = options;
  const elapsed = workingDayKeys.filter(day => day <= todayKey);
  if (!settings.absenceCountsWhenNoPunch || elapsed.length === 0) {
    return rows.filter(row => !row.record.checkIn).length;
  }
  const presentByUser = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.record.checkIn) continue;
    const set = presentByUser.get(row.userId) ?? new Set<string>();
    set.add(row.record.date);
    presentByUser.set(row.userId, set);
  }
  let absences = 0;
  for (const [userId, presentDays] of presentByUser) {
    const joined = firstSeen.get(userId) ?? "";
    for (const day of elapsed) {
      if (day < joined) continue;
      if (!presentDays.has(day)) absences += 1;
    }
  }
  return absences;
}

export function buildAttendanceTotals(rows: AttendanceRow[], daily: AttendanceDayBucket[], people: number, workingDays: number, settings: AttendanceSettings, absenceDays?: number): AttendanceTotals {
  const minutes = rows.reduce((sum, row) => sum + (row.workedMinutes ?? 0), 0);
  const openMinutes = rows.reduce((sum, row) => sum + (row.openMinutes ?? 0), 0);
  const closedDays = rows.filter(row => row.record.checkIn).length;
  const expectedMinutes = people * workingDays * settings.standardDailyMinutes;
  return {
    records: rows.length,
    people,
    workingDays,
    minutes,
    openMinutes,
    overtimeMinutes: rows.reduce((sum, row) => sum + row.overtimeMinutes, 0),
    lateDays: rows.filter(row => row.lateMinutes > 0).length,
    earlyDays: rows.filter(row => row.record.status === "early_departure").length,
    absentDays: absenceDays ?? rows.filter(row => !row.record.checkIn).length,
    avgMinutesPerDay: closedDays > 0 ? Math.round(minutes / closedDays) : null,
    expectedMinutes,
    coveragePct: expectedMinutes > 0 ? Number(((minutes / expectedMinutes) * 100).toFixed(1)) : null,
    lateMinutes: rows.reduce((sum, row) => sum + row.lateMinutes, 0),
  };
}

export type AttendanceIssueKind = "open_shift" | "no_gps" | "long_day" | "short_day" | "late" | "no_record";
export interface AttendanceIssue {
  kind: AttendanceIssueKind;
  severity: "info" | "warning" | "critical";
  userId: string;
  userName: string;
  date: string;
  title: string;
  detail: string;
  minutes?: number;
}

/**
 * «احتمالات» — the things a manager must look at: a shift left open, a punch without GPS,
 * an unusually long or short day, repeated lateness, a person with no record at all.
 */
export function detectAttendanceIssues(
  ds: DemoDataset, rows: AttendanceRow[],
  options: { workingDays: number; fromKey: string; toKey: string; now?: Date },
): AttendanceIssue[] {
  const settings = attendanceSettingsOf(ds);
  const now = options.now ?? new Date();
  const todayKey = tehranDateKey(now);
  const issues: AttendanceIssue[] = [];

  for (const row of rows) {
    if (row.record.checkIn && !row.record.checkOut) {
      issues.push({
        kind: "open_shift", severity: row.record.date === todayKey ? "info" : "critical",
        userId: row.userId, userName: row.userName, date: row.record.date,
        title: row.record.date === todayKey ? "شیفت باز (امروز)" : "شیفت بسته‌نشده",
        detail: row.record.date === todayKey
          ? "در حال کار — خروج ثبت نشده است"
          : "شیفت این روز هرگز بسته نشد؛ برای حقوق باید اصلاح شود",
        minutes: row.openMinutes ?? undefined,
      });
    }
    if (row.record.checkIn && !row.record.gpsVerified) {
      issues.push({
        kind: "no_gps", severity: "warning", userId: row.userId, userName: row.userName, date: row.record.date,
        title: "بدون تأیید GPS", detail: "این ثبت بدون موقعیت معتبر انجام شده است",
      });
    }
    if (row.workedMinutes != null && row.workedMinutes > settings.overtimeAfterMinutes + 120) {
      issues.push({
        kind: "long_day", severity: "warning", userId: row.userId, userName: row.userName, date: row.record.date,
        title: "روز کاری بسیار طولانی", detail: `${Math.round((row.workedMinutes ?? 0) / 60 * 10) / 10} ساعت ثبت شده است`,
        minutes: row.workedMinutes,
      });
    }
    if (row.workedMinutes != null && row.workedMinutes > 0
      && row.workedMinutes < settings.standardDailyMinutes - 120
      && row.workedMinutes < settings.minWorkMinutesForPresent) {
      issues.push({
        kind: "short_day", severity: "info", userId: row.userId, userName: row.userName, date: row.record.date,
        title: "روز کاری کوتاه", detail: `کمتر از ${Math.round(settings.standardDailyMinutes / 60)} ساعت استاندارد`,
        minutes: row.workedMinutes,
      });
    }
    if (row.lateMinutes >= 30) {
      issues.push({
        kind: "late", severity: row.lateMinutes >= 60 ? "critical" : "warning",
        userId: row.userId, userName: row.userName, date: row.record.date,
        title: "تأخیر قابل توجه", detail: `${row.lateMinutes} دقیقه پس از شروع شیفت`, minutes: row.lateMinutes,
      });
    }
  }

  // People with no record at all in the window (only when the window has already started).
  const seen = new Set(rows.map(row => row.userId));
  for (const user of ds.users) {
    if (seen.has(user.id) || user.role === "visitor" && !ds.routes.some(route => route.visitorId === user.id)) continue;
    if (options.fromKey > todayKey) continue;
    issues.push({
      kind: "no_record", severity: "warning", userId: user.id, userName: user.name, date: options.fromKey,
      title: "بدون ثبت حضور", detail: `در بازهٔ ${options.fromKey} تا ${options.toKey} هیچ رکوردی ندارد`,
    });
  }

  const severityRank = { critical: 0, warning: 1, info: 2 } as const;
  return issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.date.localeCompare(a.date));
}

export interface AttendanceForecast {
  /** projection of the month's total hours at the current pace */
  projectedMinutes: number | null;
  /** minutes/day (per person) still needed to reach the expected hours */
  dailyNeededMinutes: number | null;
  /** working days already elapsed in the month, and the month's total working days */
  elapsedWorkingDays: number;
  totalWorkingDays: number;
  monthDays: number;
  /** hours expected so far (people × elapsed working days × standard day) */
  expectedToDateMinutes: number;
  /** hours expected for the whole month */
  expectedMinutes: number;
  /** worked / expected-to-date — below 1 means behind schedule */
  pace: number | null;
  /** prose hint shown next to the number */
  verdict: string;
  note: string;
}

/**
 * Projection for the *reported month only*. Mixing a 30-day window with a 31-day month (the
 * obvious bug) produced nonsense such as a 5× pace, so the elapsed and total working days are
 * both counted inside the month.
 */
export function forecastAttendance(
  rows: AttendanceRow[], people: number, monthKey: string, todayKey: string, settings: AttendanceSettings,
): AttendanceForecast {
  const monthStart = `${monthKey}-01`;
  const monthDays = new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0)).getUTCDate();
  const monthEnd = `${monthKey}-${String(monthDays).padStart(2, "0")}`;
  const inMonth = (date: string) => date >= monthStart && date <= monthEnd;
  const monthRows = rows.filter(row => inMonth(row.record.date));
  const minutes = monthRows.reduce((sum, row) => sum + (row.workedMinutes ?? 0), 0);

  const todayInMonth = inMonth(todayKey);
  const elapsedUntil = todayInMonth ? todayKey : monthEnd < todayKey ? monthEnd : monthStart;
  const elapsedWorkingDays = countWorkingDays(enumerateDays(monthStart, elapsedUntil), settings.weekendDays);
  const totalWorkingDays = countWorkingDays(enumerateDays(monthStart, monthEnd), settings.weekendDays);
  const expectedToDateMinutes = people * elapsedWorkingDays * settings.standardDailyMinutes;
  const expectedMinutes = people * totalWorkingDays * settings.standardDailyMinutes;

  const pace = expectedToDateMinutes > 0 ? Number((minutes / expectedToDateMinutes).toFixed(2)) : null;
  const remainingWorkingDays = Math.max(0, totalWorkingDays - elapsedWorkingDays);
  const dailyNeededMinutes = remainingWorkingDays > 0 && people > 0
    ? Math.max(0, Math.round((expectedMinutes - minutes) / remainingWorkingDays / people))
    : null;
  const projectedMinutes = elapsedWorkingDays > 0 && people > 0
    ? Math.round((minutes / (elapsedWorkingDays * people)) * totalWorkingDays * people)
    : null;

  const verdict = pace == null ? "داده‌ای برای پیش‌بینی نیست"
    : pace >= 1.05 ? "جلوتر از برنامه"
      : pace >= 0.9 ? "روی برنامه"
        : pace >= 0.75 ? "کمی عقب‌تر از برنامه" : "عقب‌تر از برنامه";

  return {
    projectedMinutes, dailyNeededMinutes, elapsedWorkingDays, totalWorkingDays, monthDays,
    expectedToDateMinutes, expectedMinutes, pace, verdict,
    note: `ساعت استاندارد روزانه ${Math.round(settings.standardDailyMinutes / 60)} ساعت و روزهای کاری شنبه تا پنجشنبه در نظر گرفته شده است.`,
  };
}

/** `YYYY-MM-DD` days, inclusive. */
export function enumerateDays(fromKey: string, toKey: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${fromKey}T00:00:00Z`);
  const end = new Date(`${toKey}T00:00:00Z`);
  if (!Number.isFinite(cursor.getTime()) || !Number.isFinite(end.getTime())) return days;
  while (cursor.getTime() <= end.getTime() && days.length < 400) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** Working days of the window: everything except the configured weekend (Fri by default). */
export function countWorkingDays(days: string[], weekendDays: string[] = ["Fri"]): number {
  return days.filter(day => !weekendDays.includes(weekdayKeyOf(day))).length;
}

/** `Sat` … `Fri` for a `YYYY-MM-DD` key (UTC noon avoids DST edges). */
export const weekdayKeyOf = (day: string): string =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/** Minutes of an ISO timestamp in the Tehran business day (for charts / heat rows). */
export const minutesOfDayTehran = (iso: string): number => tehranMinutesOfDay(new Date(iso));

/** `HH:mm` from minutes. */
export const minutesToClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.round(minutes % 60)).padStart(2, "0")}`;
