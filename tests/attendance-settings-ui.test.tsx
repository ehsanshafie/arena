// @vitest-environment jsdom
// ─── «مکان شرکت / شیفت / قوانین» must actually be operable from the UI ───
// The general manager reported that no company location could be created and no shift or
// lateness/overtime rule could be set. This test drives the real panel: add a location with
// coordinates taken from the map, edit both shifts, change the rules, and check the payload
// that would be POSTed to /attendance/settings.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defaultAttendanceSettings } from "@/lib/attendance";
import type { WorkLocation } from "@/lib/types";

// The map is MapLibre/WebGL — jsdom cannot render it. The stub still exposes the contract the
// panel depends on: it renders a pickable surface that reports a point.
vi.mock("@/components/settings/LocationPickerMap", () => ({
  LocationPickerMap: ({ lat, lng, radiusM, onChange }: { lat: number; lng: number; radiusM: number; onChange: (p: { lat: number; lng: number }) => void }) => (
    <div data-testid="picker-map">
      <span data-testid="map-point">{lat},{lng}</span>
      <span data-testid="map-radius">{radiusM}</span>
      <button type="button" onClick={() => onChange({ lat: 32.6412, lng: 51.6678 })}>pick-point</button>
    </div>
  ),
}));

const location: WorkLocation = {
  id: "loc-hq", name: "دفتر فروش مرکزی", address: "اصفهان، خیابان جی", lat: 32.6721, lng: 51.7005,
  radiusM: 200, active: true, visitorIds: [], note: "", demo: true,
};
const settings = defaultAttendanceSettings();

const post = vi.fn(async (_path: string, body: unknown) => ({ data: { ...((body as { location?: object }).location ?? {}), name: "دفتر جدید" } }));
const get = vi.fn(async () => ({ data: { settings, locations: [location], visitors: [{ id: "user-vis-01", name: "رضا احمدی", initials: "ر", avatarColor: "#000" }], canManage: true } }));

vi.mock("@/infrastructure/api/client", () => ({ api: { get: (...args: unknown[]) => get(...(args as [])), post: (...args: unknown[]) => post(...(args as [string, unknown])) } }));

import { AttendanceSettingsPanel } from "@/components/settings/AttendanceSettingsPanel";

afterEach(() => { cleanup(); post.mockClear(); });

const renderPanel = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AttendanceSettingsPanel />
  </QueryClientProvider>,
);

describe("attendance settings panel", () => {
  it("lists the company locations and the add-location action", async () => {
    renderPanel();
    expect(await screen.findByText("دفتر فروش مرکزی")).toBeTruthy();
    expect(screen.getAllByText(/مکان‌های شرکت/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /افزودن مکان/ })).toBeTruthy();
  });

  it("creates a location with a map-picked point, radius and name", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /افزودن مکان/ }));
    // the map stubbed above is rendered with the current point and radius
    expect(screen.getByTestId("picker-map")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("مثلاً دفتر فروش اصفهان"), { target: { value: "شعبهٔ شمال" } });
    fireEvent.click(screen.getByText("pick-point"));
    expect(screen.getByTestId("map-point").textContent).toBe("32.6412,51.6678");
    fireEvent.click(screen.getByRole("button", { name: /ذخیره مکان/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    const [path, body] = post.mock.calls.at(-1)! as [string, { action: string; location: { name: string; lat: number; lng: number; radiusM: number } }];
    expect(path).toBe("/attendance/settings");
    expect(body.action).toBe("saveLocation");
    expect(body.location.name).toBe("شعبهٔ شمال");
    expect(body.location.lat).toBe(32.6412);
    expect(body.location.lng).toBe(51.6678);
    expect(body.location.radiusM).toBe(defaultAttendanceSettings().officeRadiusM);
  });

  it("edits the shift clock, the grace window and the weekend days", async () => {
    renderPanel();
    // both staff types have their own start/end inputs
    const startInputs = await screen.findAllByLabelText("شروع شیفت (ساعت ۲۴ ساعته)");
    expect(startInputs).toHaveLength(2);
    // the visitor block comes first in MODES
    const visitorGrace = screen.getByLabelText(/مهلت تأخیر \(دقیقه\) — ویزیتور میدانی/);
    const staffGrace = screen.getByLabelText(/مهلت تأخیر \(دقیقه\) — پرسنل ثابت/);
    expect(visitorGrace).toBeTruthy();
    expect(staffGrace).toBeTruthy();
    fireEvent.change(visitorGrace, { target: { value: "25" } });
    // Thursday becomes a weekend day
    fireEvent.click(screen.getByRole("button", { name: /پنجشنبه/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /ذخیره تنظیمات/ })[0]);
    await waitFor(() => expect(post).toHaveBeenCalled());
    const [, body] = post.mock.calls.at(-1)! as [string, { action: string; settings: typeof settings }];
    expect(body.action).toBe("saveSettings");
    expect(body.settings.shifts?.route_visitor.graceMinutes).toBe(25);
    expect(body.settings.weekendDays).toEqual(expect.arrayContaining(["Fri", "Thu"]));
  });

  it("sets the lateness / absence / overtime rules", async () => {
    renderPanel();
    const standard = await screen.findByLabelText(/ساعت استاندارد روزانه/);
    fireEvent.change(standard, { target: { value: "480" } });
    fireEvent.change(screen.getByLabelText(/شروع اضافه‌کاری بعد از/), { target: { value: "600" } });
    fireEvent.change(screen.getByLabelText(/حداقل کار مفید برای «حضور»/), { target: { value: "240" } });
    fireEvent.click(screen.getByRole("switch", { name: /روز کاری بدون ثبت = غیبت/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /ذخیره تنظیمات/ })[0]);
    await waitFor(() => expect(post).toHaveBeenCalled());
    const [, body] = post.mock.calls.at(-1)! as [string, { settings: typeof settings }];
    expect(body.settings.standardDailyMinutes).toBe(480);
    expect(body.settings.overtimeAfterMinutes).toBe(600);
    expect(body.settings.minWorkMinutesForPresent).toBe(240);
    expect(body.settings.absenceCountsWhenNoPunch).toBe(false);
  });

  it("is read-only for a user without settings rights", async () => {
    get.mockResolvedValueOnce({ data: { settings, locations: [location], visitors: [], canManage: false } });
    renderPanel();
    expect(await screen.findByText("فقط نمایش")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /افزودن مکان/ })).toBeNull();
    expect(screen.queryAllByRole("button", { name: /ذخیره تنظیمات/ })).toHaveLength(0);
  });

  it("exposes the early-departure grace as its own, explained setting", async () => {
    renderPanel();
    const input = await screen.findByLabelText("مهلت خروج زودتر (دقیقه)");
    // it is a separate rule from the late grace, and the label says so
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: "25" } });
    expect((input as HTMLInputElement).value).toBe("25");
    expect(screen.getByText(/مستقل از مهلت تأخیر/)).toBeTruthy();
  });
});
