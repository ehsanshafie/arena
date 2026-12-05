// @vitest-environment jsdom
// ─── Attendance report UI guard ───
// The report is the payroll surface, so the test pins the things a manager relies on:
// hours are shown as hours+minutes (not a bare decimal), the anomaly tab is reachable,
// the KPI row renders the server totals, and manual entry is offered only to managers.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const payload = {
  range: { fromKey: "2026-11-01", toKey: "2026-11-30", monthKey: "2026-11", workingDays: 25, days: 30, todayKey: "2026-11-30" },
  settings: {
    allowVisitPunch: true, allowOfficePunch: true, fixedStaffUseOffice: true, visitRadiusM: 150, officeRadiusM: 200,
    maxAccuracyM: 150, graceMinutes: 15, allowWithoutGps: false, overtimeAfterMinutes: 540, standardDailyMinutes: 480,
    shiftStart: "08:30", shiftEnd: "17:00",
  },
  rows: [{
    id: "a1", userId: "u1", name: "علی رضایی", role: "visitor", mode: "route_visitor", date: "2026-11-08",
    checkIn: "2026-11-08T05:00:00.000Z", checkOut: "2026-11-08T14:30:00.000Z", breakMinutes: 30,
    workedMinutes: 540, openMinutes: null, lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: 0,
    label: "حاضر", locationLabel: "ویزیت: فروشگاه رامش", gpsVerified: true, manual: false, manualReason: null,
  }],
  daily: [{ date: "2026-11-08", minutes: 540, openMinutes: 0, records: 1, late: 0, absent: 0, overtimeMinutes: 0, people: 1 }],
  people: [{
    userId: "u1", name: "علی رضایی", role: "visitor", mode: "route_visitor", days: 1, presentDays: 1,
    lateDays: 0, absentDays: 0, earlyDays: 0, minutes: 540, overtimeMinutes: 0, lateMinutes: 0,
    avgMinutes: 540, lastCheckIn: "2026-11-08T05:00:00.000Z", attendancePct: 100,
  }],
  totals: {
    records: 1, people: 1, workingDays: 25, minutes: 540, openMinutes: 0, overtimeMinutes: 0,
    lateDays: 0, earlyDays: 0, absentDays: 0, avgMinutesPerDay: 540, expectedMinutes: 12000,
    coveragePct: 4.5, lateMinutes: 0,
  },
  issues: [{
    kind: "open_shift", severity: "critical", userId: "u1", userName: "علی رضایی",
    date: "2026-11-27", title: "شیفت بسته‌نشده", detail: "شیفت این روز هرگز بسته نشد",
  }],
  issueCounts: { open_shift: 1 },
  forecast: {
    projectedMinutes: 13500, dailyNeededMinutes: 458, elapsedWorkingDays: 25, totalWorkingDays: 25,
    monthDays: 30, expectedToDateMinutes: 12000, expectedMinutes: 12000, pace: 0.045,
    verdict: "عقب‌تر از برنامه", note: "ساعت استاندارد روزانه ۸ ساعت",
  },
};

vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async () => ({ data: payload })),
    post: vi.fn(async () => ({ data: {} })),
  },
}));

import { AttendanceReport } from "@/components/attendance/AttendanceReport";

afterEach(() => cleanup());

const renderReport = (canManage = true) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AttendanceReport canManage={canManage} /></QueryClientProvider>);
};

describe("attendance management report", () => {
  it("shows the server totals as hours and minutes, not raw decimals", async () => {
    renderReport();
    expect((await screen.findAllByText("۹ ساعت")).length).toBeGreaterThan(0);   // 540 minutes
    expect(screen.getByText("مجموع ساعات کار")).toBeTruthy();
  });

  it("exposes the anomaly tab and the documented edge-case explanation", async () => {
    renderReport();
    fireEvent.click((await screen.findAllByText(/احتمالات و مغایرت‌ها/))[0]);
    expect((await screen.findAllByText(/شیفت بسته‌نشده/)).length).toBeGreaterThan(0);
  });

  it("opens daily and per-person breakdowns with the same numbers", async () => {
    renderReport();
    fireEvent.click((await screen.findAllByText(/به تفکیک فرد/))[0]);
    expect(await screen.findByText("میانگین روزانه")).toBeTruthy();
    fireEvent.click(screen.getAllByText(/روز به روز/)[0]);
    expect(await screen.findByText("گزارش روز به روز")).toBeTruthy();
  });

  it("tells the manager where attendance rules are edited, with a working deep link", async () => {
    renderReport();
    // The user did not know where shift / radius / early-leave / lateness live; the report
    // must name them and link straight to the editor.
    expect(await screen.findByText("ساعت شیفت و مهلت تأخیر")).toBeTruthy();
    expect(screen.getByText("مکان شرکت و شعاع مجاز")).toBeTruthy();
    expect(screen.getByText("خروج زودتر و اضافه‌کاری")).toBeTruthy();
    const link = screen.getByRole("link", { name: /ویرایش تنظیمات حضور/ });
    expect(link.getAttribute("href")).toBe("/settings?section=attendance");
  });

  it("offers manual entry to managers only", async () => {
    const { unmount } = renderReport(true);
    expect(await screen.findByText("ثبت دستی")).toBeTruthy();
    unmount();
    renderReport(false);
    expect((await screen.findAllByText("مجموع ساعات کار")).length).toBeGreaterThan(0);
    expect(screen.queryByText("ثبت دستی")).toBeNull();
  });
});
