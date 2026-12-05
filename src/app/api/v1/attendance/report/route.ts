// ─── گزارش مدیریتی حضور و غیاب ───
// GET /api/v1/attendance/report?from=YYYY-MM-DD&to=YYYY-MM-DD&userId=&mode=&month=
// Returns rows + daily buckets + per-person summaries + totals + anomalies + forecast, in one
// payload, so the page, the CSV and the print view all read identical numbers.
import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { attendanceViewGate, requireAuth } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { attendanceRecordUserId, attendanceSettingsOf, tehranDateKey } from "@/lib/attendance";
import {
  buildAttendanceDaily, buildAttendancePeople, buildAttendanceRows, buildAttendanceTotals,
  countAbsenceDays, countWorkingDays, detectAttendanceIssues, enumerateDays, forecastAttendance, weekdayKeyOf,
} from "@/lib/attendance-report";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = attendanceViewGate(req); if (gate) return gate;
  const { searchParams } = new URL(req.url);
  const now = new Date();
  const todayKey = tehranDateKey(now);
  const monthKey = /^\d{4}-\d{2}$/.test(searchParams.get("month") ?? "")
    ? searchParams.get("month")!
    : todayKey.slice(0, 7);

  const monthDays = new Date(Date.UTC(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0)).getUTCDate();
  const fromKey = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get("from") ?? "") ? searchParams.get("from")! : `${monthKey}-01`;
  const toKey = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get("to") ?? "")
    ? searchParams.get("to")!
    : `${monthKey}-${String(monthDays).padStart(2, "0")}`;
  const userId = searchParams.get("userId") || null;
  const modeParam = searchParams.get("mode");
  const mode = modeParam === "route_visitor" || modeParam === "fixed_staff" ? modeParam : null;

  const ds = demoStore.data;
  const settings = attendanceSettingsOf(ds);

  // Scope first (a visitor only ever sees their own records), then filter the window.
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { session } = auth;
  const scope = documentScope(ds, session);
  const scoped = ds.attendance.filter(record => {
    const owner = attendanceRecordUserId(record);
    if (session.role === "visitor") return owner === session.userId;
    if (session.role === "sales_supervisor") return owner === session.userId || scope.allowedOwner(owner);
    return true;
  });
  const rows = buildAttendanceRows(ds, scoped, { fromKey, toKey, userId, mode, now });
  const days = enumerateDays(fromKey, toKey);
  const workingDays = countWorkingDays(days, settings.weekendDays);
  const daily = buildAttendanceDaily(rows, fromKey, toKey);
  const distinctPeople = new Set(rows.map(row => row.userId)).size;
  const people = buildAttendancePeople(rows, workingDays);
  // A person can only be absent on days after their very first punch in the demo data.
  const firstSeen = new Map<string, string>();
  for (const record of ds.attendance) {
    const owner = attendanceRecordUserId(record);
    const current = firstSeen.get(owner);
    if (!current || record.date < current) firstSeen.set(owner, record.date);
  }
  const workingDayKeys = days.filter(day => !(settings.weekendDays ?? ["Fri"]).includes(weekdayKeyOf(day)));
  const absenceDays = countAbsenceDays(rows, workingDayKeys, { todayKey, firstSeen, settings });
  const totals = buildAttendanceTotals(rows, daily, distinctPeople, workingDays, settings, absenceDays);
  const issues = detectAttendanceIssues(ds, rows, { workingDays, fromKey, toKey, now });
  const forecast = forecastAttendance(rows, distinctPeople, monthKey, todayKey, settings);

  // «احتمالات»: only show the categories that actually occur, each with a count for the tabs.
  const issueCounts = issues.reduce<Record<string, number>>((acc, issue) => {
    acc[issue.kind] = (acc[issue.kind] ?? 0) + 1;
    return acc;
  }, {});

  return ok({
    range: { fromKey, toKey, monthKey, workingDays, days: days.length, todayKey },
    settings,
    rows: rows.map(row => ({
      id: row.record.id,
      userId: row.userId,
      name: row.userName,
      role: row.role,
      mode: row.mode,
      date: row.record.date,
      checkIn: row.record.checkIn,
      checkOut: row.record.checkOut,
      breakMinutes: row.record.breakMinutes ?? 0,
      workedMinutes: row.workedMinutes,
      openMinutes: row.openMinutes,
      lateMinutes: row.lateMinutes,
      earlyMinutes: row.earlyMinutes,
      overtimeMinutes: row.overtimeMinutes,
      label: row.label,
      locationLabel: row.locationLabel,
      gpsVerified: row.record.gpsVerified,
      manual: !!row.record.manualBy,
      manualReason: row.record.manualReason ?? null,
    })),
    daily,
    people,
    totals,
    issues: issues.slice(0, 200),
    issueCounts,
    forecast,
  });
});
