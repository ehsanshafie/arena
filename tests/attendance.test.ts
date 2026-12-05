import { describe, expect, it } from "vitest";
import { generateDataset } from "@/infrastructure/mock/generator";
import { HQ } from "@/infrastructure/mock/reference-data";
import * as targets from "@/lib/attendance";
import {
  attendanceModeFor, classifyAttendanceCheckIn, classifyAttendanceCheckOut,
  distanceToAttendanceTarget, getAttendanceShift, getAttendanceTarget, tehranDateKey,
} from "@/lib/attendance";

describe("attendance policy", () => {
  it("uses Iran-local dates even when UTC has crossed midnight", () => {
    expect(tehranDateKey(new Date("2026-12-04T21:00:00.000Z"))).toBe("2026-12-05");
  });

  it("assigns the fixed-staff weekly schedule and a route-day schedule", () => {
    const saturdayMorning = new Date("2026-12-05T04:10:00.000Z"); // 07:40 in Tehran
    expect(getAttendanceShift(saturdayMorning, "fixed_staff")).toMatchObject({ start: "08:00", end: "17:00", workingDay: true });
    expect(getAttendanceShift(saturdayMorning, "route_visitor")).toMatchObject({ start: "08:30", end: "17:00", workingDay: true });
    expect(getAttendanceShift(new Date("2026-12-04T08:00:00.000Z"), "fixed_staff").workingDay).toBe(false); // Friday in Tehran
  });

  it("marks late arrivals after the grace period and early departures before shift end", () => {
    const shift = getAttendanceShift(new Date("2026-12-05T04:10:00.000Z"), "fixed_staff");
    expect(classifyAttendanceCheckIn(new Date("2026-12-05T04:45:00.000Z"), shift)).toEqual({ status: "present", lateMinutes: 15 });
    expect(classifyAttendanceCheckIn(new Date("2026-12-05T04:46:00.000Z"), shift)).toEqual({ status: "late", lateMinutes: 16 });
    expect(classifyAttendanceCheckOut(new Date("2026-12-05T12:30:00.000Z"), shift, "present")).toEqual({ status: "early_departure", earlyDepartureMinutes: 60 });
  });

  it("uses the depot for staff and every geocoded route stop for visitors", () => {
    const ds = generateDataset();
    const staff = ds.users.find(user => user.role !== "visitor")!;
    const visitor = ds.users.find(user => user.role === "visitor")!;
    const date = tehranDateKey(new Date());
    expect(attendanceModeFor(staff)).toBe("fixed_staff");
    expect(getAttendanceTarget(ds, staff, "check_in", date)).toMatchObject({ lat: HQ.lat, lng: HQ.lng });
    expect(attendanceModeFor(visitor)).toBe("route_visitor");
    // A visitor may punch at any shop of the day, plus the office when policy allows it.
    const { getAttendanceTargets } = targets;
    const checkIn = getAttendanceTargets(ds, visitor, "check_in", date);
    const checkOut = getAttendanceTargets(ds, visitor, "check_out", date);
    expect(checkIn.length).toBeGreaterThan(1);
    expect(checkIn.every(target => target.kind === "visit" || target.kind === "office")).toBe(true);
    expect(checkOut.length).toBe(checkIn.length);
    // the legacy single-target helper still yields the first shot in priority order
    expect(getAttendanceTarget(ds, visitor, "check_in", date)?.label).toBe(checkIn[0].label);
    expect(distanceToAttendanceTarget([checkIn[0].lng, checkIn[0].lat], checkIn[0])).toBe(0);
  });
});
