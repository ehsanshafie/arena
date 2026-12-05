import { describe, it, expect } from "vitest";
import {
  buildAttendanceDaily, buildAttendancePeople, buildAttendanceRows, buildAttendanceTotals,
  countAbsenceDays, countWorkingDays, detectAttendanceIssues, enumerateDays, forecastAttendance,
  minutesToClock, weekdayKeyOf,
} from "@/lib/attendance-report";
import { attendanceSettingsOf, classifyAttendanceCheckOut, getAttendanceShift, getAttendanceTargets } from "@/lib/attendance";
import { defaultAttendanceSettings } from "@/lib/attendance";
import type { Attendance, DemoDataset } from "@/lib/types";

const ISO = (date: string, clock: string) => new Date(`${date}T${clock}:00+03:30`).toISOString();

function record(over: Partial<Attendance> & { id: string; userId: string; date: string }): Attendance {
  return {
    visitorId: null, mode: "fixed_staff", checkIn: ISO(over.date, "08:30"), checkOut: ISO(over.date, "17:00"),
    breakMinutes: 30, status: "present", gpsVerified: true, checkInLocation: { lat: 32.67, lng: 51.7 },
    checkOutLocation: { lat: 32.67, lng: 51.7 }, checkInAccuracyM: 10, checkOutAccuracyM: 10,
    lateMinutes: 0, earlyDepartureMinutes: 0, simulated: true,
    ...over,
  };
}

const dataset = {
  users: [
    { id: "u1", name: "علی رضایی", role: "fixed_staff" },
    { id: "u2", name: "سارا کریمی", role: "fixed_staff" },
    { id: "u3", name: "رضا احمدی", role: "visitor" },
  ],
  attendance: [
    record({ id: "a1", userId: "u1", date: "2026-11-07" }),                                  // 8h − 30m
    record({ id: "a2", userId: "u1", date: "2026-11-08", checkIn: ISO("2026-11-08", "09:20"), lateMinutes: 50, status: "late" }),
    record({ id: "a3", userId: "u1", date: "2026-11-09", checkIn: null, checkOut: null, status: "absent" }), // absence
    record({ id: "a4", userId: "u2", date: "2026-11-07", checkOut: ISO("2026-11-07", "13:00"), earlyDepartureMinutes: 240, status: "early_departure" }),
    record({ id: "a5", userId: "u2", date: "2026-11-08", checkOut: null, gpsVerified: false }), // open shift
    record({ id: "a6", userId: "u3", date: "2026-11-07", mode: "route_visitor", breakMinutes: 0,
      checkIn: ISO("2026-11-07", "08:00"), checkOut: ISO("2026-11-07", "19:30"),
      checkInTarget: { kind: "visit", label: "ویزیت: فروشگاه رامش", lat: 32.6, lng: 51.6, customerId: "c1", radiusM: 150 } }),
  ],
  attendanceSettings: { ...defaultAttendanceSettings() },
  workLocations: [],
  customers: [
    { id: "c1", name: "فروشگاه رامش", lat: 32.6, lng: 51.6 },
    { id: "c2", name: "فروشگاه پارسه", lat: 32.62, lng: 51.65 },
  ],
  routes: [{ visitorId: "u3", date: "2026-11-08T00:00:00.000Z", status: "planned", createdAt: "2026-11-07T00:00:00.000Z",
    stops: [{ customerId: "c1", sequence: 1 }, { customerId: "c2", sequence: 2 }] }],
  visits: [],
} as unknown as DemoDataset;

const settings = attendanceSettingsOf(dataset);
const rows = buildAttendanceRows(dataset, dataset.attendance, { fromKey: "2026-11-07", toKey: "2026-11-10", now: new Date("2026-11-10T09:00:00Z") });

describe("attendance report — hours", () => {
  it("subtracts the break from a closed shift", () => {
    // 08:30 → 17:00 is 510 minutes; minus a 30-minute lunch break
    expect(rows.find(row => row.record.id === "a1")!.workedMinutes).toBe(510 - 30);
  });

  it("leaves an open shift without worked minutes but exposes the running time", () => {
    const open = rows.find(row => row.record.id === "a5")!;
    expect(open.workedMinutes).toBeNull();
    expect(open.openMinutes).toBeNull();          // not today → no live counter
    expect(open.label).toBe("در حال کار");
  });

  it("carries late minutes and computes overtime only past the threshold", () => {
    expect(rows.find(row => row.record.id === "a2")!.lateMinutes).toBe(50);
    const overtime = rows.find(row => row.record.id === "a6")!;
    expect(overtime.overtimeMinutes).toBe(11 * 60 + 30 - settings.overtimeAfterMinutes);
    expect(rows.find(row => row.record.id === "a1")!.overtimeMinutes).toBe(0);
  });

  it("labels the punch location and marks manual entries", () => {
    expect(rows.find(row => row.record.id === "a6")!.locationLabel).toContain("رامش");
    expect(rows.find(row => row.record.id === "a1")!.locationLabel).toBe("محل ثابت");
  });

  it("filters by person and by mode", () => {
    expect(buildAttendanceRows(dataset, dataset.attendance, { fromKey: "2026-11-07", toKey: "2026-11-10", userId: "u1" })).toHaveLength(3);
    expect(buildAttendanceRows(dataset, dataset.attendance, { fromKey: "2026-11-07", toKey: "2026-11-10", mode: "route_visitor" })).toHaveLength(1);
  });

  it("ignores days outside the window", () => {
    expect(buildAttendanceRows(dataset, dataset.attendance, { fromKey: "2026-11-08", toKey: "2026-11-08" })).toHaveLength(2);
  });
});

describe("attendance report — daily and totals", () => {
  const daily = buildAttendanceDaily(rows, "2026-11-07", "2026-11-10");
  const people = buildAttendancePeople(rows, 4);
  const totals = buildAttendanceTotals(rows, daily, people.length, 4, settings);

  it("emits one bucket per day, including empty days", () => {
    expect(daily.map(day => day.date)).toEqual(["2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10"]);
    expect(daily[3]).toMatchObject({ records: 0, minutes: 0 });
  });

  it("sums the day's minutes and counts lateness and absences", () => {
    expect(daily[0].records).toBe(3);
    expect(daily[0].people).toBe(3);
    expect(daily[1].late).toBe(1);
    expect(daily[2].absent).toBe(1);
  });

  it("aggregates per person with average and attendance percentage", () => {
    const ali = people.find(person => person.userId === "u1")!;
    expect(ali.presentDays).toBe(2);
    expect(ali.absentDays).toBe(1);
    expect(ali.lateDays).toBe(1);
    expect(ali.avgMinutes).toBe(Math.round(ali.minutes / 2));
    expect(ali.attendancePct).toBe(50);
  });

  it("computes the expected minutes from people × working days × standard day", () => {
    expect(totals.expectedMinutes).toBe(people.length * 4 * settings.standardDailyMinutes);
    expect(totals.coveragePct).toBeGreaterThan(0);
    expect(totals.minutes).toBe(daily.reduce((sum, day) => sum + day.minutes, 0));
  });
});

describe("attendance report — anomalies («احتمالات»)", () => {
  const issues = detectAttendanceIssues(dataset, rows, { workingDays: 4, fromKey: "2026-11-07", toKey: "2026-11-10", now: new Date("2026-11-10T09:00:00Z") });

  it("flags an unclosed shift as critical", () => {
    const open = issues.find(issue => issue.kind === "open_shift")!;
    expect(open.severity).toBe("critical");
  });

  it("flags a GPS-less punch", () => {
    expect(issues.some(issue => issue.kind === "no_gps")).toBe(true);
  });

  it("flags a notable lateness and a long day", () => {
    expect(issues.some(issue => issue.kind === "late")).toBe(true);
    expect(issues.some(issue => issue.kind === "long_day")).toBe(true);
  });

  it("sorts critical before warnings before info", () => {
    const rank = { critical: 0, warning: 1, info: 2 } as const;
    const severities = issues.map(issue => rank[issue.severity]);
    expect(severities).toEqual([...severities].sort((a, b) => a - b));
  });
});

describe("attendance report — forecast", () => {
  it("projects the month from the elapsed working days only", () => {
    const forecast = forecastAttendance(rows, 3, "2026-11", "2026-11-10", settings);
    expect(forecast.elapsedWorkingDays).toBeGreaterThan(0);
    expect(forecast.totalWorkingDays).toBeGreaterThanOrEqual(forecast.elapsedWorkingDays);
    expect(forecast.projectedMinutes).not.toBeNull();
    expect(forecast.expectedMinutes).toBe(3 * forecast.totalWorkingDays * settings.standardDailyMinutes);
    // the bug that was fixed: a 30-day window must not be scaled into a 31-day month
    expect(forecast.pace!).toBeLessThan(5);
  });
});

describe("attendance report — helpers", () => {
  it("enumerates inclusive days and counts Fri as the weekend", () => {
    const days = enumerateDays("2026-11-06", "2026-11-12");
    expect(days).toHaveLength(7);
    expect(countWorkingDays(days)).toBe(6);        // 2026-11-06 is a Friday
    expect(weekdayKeyOf("2026-11-06")).toBe("Fri");
  });

  it("honours a configured weekend (e.g. Thu+Fri) instead of assuming Friday", () => {
    const days = enumerateDays("2026-11-05", "2026-11-12"); // Thu … Thu
    expect(countWorkingDays(days, ["Fri", "Thu"])).toBe(countWorkingDays(days) - 2);
  });

  it("never counts a Sunday-vs-Friday shift of the weekend as the same week", () => {
    expect(countWorkingDays(["2026-11-06"], ["Fri"])).toBe(0);
    expect(countWorkingDays(["2026-11-06"], ["Thu"])).toBe(1);
  });

  it("formats minutes as a clock", () => {
    expect(minutesToClock(545)).toBe("09:05");
  });
});

describe("attendance report — absence policy", () => {
  const workingDayKeys = ["2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10"];
  const firstSeen = new Map([["u1", "2026-11-07"], ["u2", "2026-11-07"], ["u3", "2026-11-07"]]);

  it("counts a working day with no punch at all as an absence", () => {
    // u1 punched 2 of 4 days (one explicit absent row), u2 2 of 4, u3 1 of 4
    const absences = countAbsenceDays(rows, workingDayKeys, { todayKey: "2026-11-12", firstSeen, settings });
    expect(absences).toBeGreaterThanOrEqual(5);
  });

  it("never counts future days or days before a person joined", () => {
    const future = countAbsenceDays(rows, workingDayKeys, { todayKey: "2026-11-08", firstSeen, settings });
    const laterJoiner = countAbsenceDays(rows, workingDayKeys, {
      todayKey: "2026-11-12", settings, firstSeen: new Map([["u1", "2026-11-09"], ["u2", "2026-11-09"], ["u3", "2026-11-09"]]),
    });
    expect(future).toBeLessThanOrEqual(countAbsenceDays(rows, workingDayKeys, { todayKey: "2026-11-12", firstSeen, settings }));
    // everyone joined on 09, so only 09 and 10 can be absent → 2 days × 3 people
    expect(laterJoiner).toBe(6);
  });

  it("falls back to explicit absence rows when the rule is switched off", () => {
    const off = { ...settings, absenceCountsWhenNoPunch: false };
    expect(countAbsenceDays(rows, workingDayKeys, { todayKey: "2026-11-12", firstSeen, settings: off })).toBe(1);
  });
});

describe("attendance targets — every shop of the day, plus the office", () => {
  it("offers all planned shops, not just the first/last stop", () => {
    const targets = getAttendanceTargets(dataset, dataset.users[2], "check_in", "2026-11-08");
    const shops = targets.filter(target => target.kind === "visit");
    expect(shops.map(shop => shop.label)).toHaveLength(2);
    // the fixture defines no office, so a visitor gets only today's shops
    expect(targets.every(target => target.kind === "visit")).toBe(true);
  });

  it("marks each target with its own radius from the policy", () => {
    const targets = getAttendanceTargets(dataset, dataset.users[2], "check_in", "2026-11-08");
    expect(targets.every(target => target.radiusM === settings.visitRadiusM || target.radiusM === settings.officeRadiusM)).toBe(true);
  });

  it("uses the configured shift clock and grace for each staff type", () => {
    const custom = {
      ...dataset,
      attendanceSettings: {
        ...defaultAttendanceSettings(),
        shifts: {
          fixed_staff: { workingDay: true, start: "09:00", end: "18:00", graceMinutes: 5 },
          route_visitor: { workingDay: true, start: "07:30", end: "16:00", graceMinutes: 30 },
        },
        weekendDays: ["Fri", "Thu"],
      },
    } as unknown as DemoDataset;
    const saturday = new Date("2026-11-07T06:00:00Z");   // Saturday 09:30 Tehran
    const staffShift = getAttendanceShift(saturday, "fixed_staff", attendanceSettingsOf(custom));
    expect(staffShift).toMatchObject({ start: "09:00", end: "18:00", graceMinutes: 5, source: "settings", workingDay: true });
    const visitorShift = getAttendanceShift(saturday, "route_visitor", attendanceSettingsOf(custom));
    expect(visitorShift).toMatchObject({ start: "07:30", graceMinutes: 30 });
    // Thursday becomes a weekend, and the reason is explainable in the UI
    const thursday = new Date("2026-11-05T06:00:00Z");
    const closed = getAttendanceShift(thursday, "fixed_staff", attendanceSettingsOf(custom));
    expect(closed.workingDay).toBe(false);
    expect(closed.closedReason).toContain("پنجشنبه");
  });

  it("gives fixed staff the office even without a route", () => {
    const withOffice = { ...dataset, workLocations: [{ id: "loc", name: "دفتر", lat: 32.67, lng: 51.7, radiusM: 200, active: true, visitorIds: [], address: "", note: "" }] } as unknown as DemoDataset;
    const targets = getAttendanceTargets(withOffice, withOffice.users[0], "check_in", "2026-11-08");
    expect(targets).toHaveLength(1);
    expect(targets[0].kind).toBe("office");
    expect(targets[0].radiusM).toBe(200);
  });
});

describe("early-departure grace is independent of late grace", () => {
  const shift = { start: "08:00", end: "17:00", workingDay: true, graceMinutes: 10, earlyGraceMinutes: 30, timezone: "Asia/Tehran" };

  it("leaving 20 minutes early with a 30-minute allowance is not early departure", () => {
    // 16:40 Tehran = 13:10 UTC
    const result = classifyAttendanceCheckOut(new Date("2026-11-02T13:10:00Z"), shift, "present");
    expect(result.earlyDepartureMinutes).toBe(20);
    expect(result.status).toBe("present");
  });

  it("leaving 45 minutes early is early departure even though late grace is only 10", () => {
    const result = classifyAttendanceCheckOut(new Date("2026-11-02T12:45:00Z"), shift, "present");
    expect(result.status).toBe("early_departure");
  });

  it("falls back to the late grace when no early grace is configured", () => {
    const legacy = { ...shift, earlyGraceMinutes: undefined };
    expect(classifyAttendanceCheckOut(new Date("2026-11-02T13:10:00Z"), legacy, "present").status).toBe("early_departure");
  });
});
