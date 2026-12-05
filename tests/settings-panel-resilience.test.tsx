// @vitest-environment jsdom
// ─── Two field reports, both reproduced here ───
// 1) Opening «مکان شرکت و شیفت‌ها» showed the route-level «بارگذاری این صفحه ممکن نشد».
// 2) The same card crashed with "Cannot read properties of undefined (reading 'Sat')" —
//    a weekday label read off an undefined import (the module that owns the labels is
//    the heavy attendance engine; a stale/mismatched client chunk leaves it undefined).
//
// The page must keep working around a broken card, and the card must never depend on a
// cross-module constant to render the week.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));

const levels = Object.fromEntries(
  ["settings", "settings_access", "settings_rules", "settings_forms", "settings_fields", "settings_sync",
    "operations_dashboard", "attendance", "reports", "commissions"].map(key => [key, "edit"]),
);

// A settings payload that is missing every optional list: the panel must still render.
const bareSettings = {
  allowVisitPunch: true, allowOfficePunch: true, fixedStaffUseOffice: true,
  visitRadiusM: 150, officeRadiusM: 200, maxAccuracyM: 150, graceMinutes: 15,
  allowWithoutGps: false, overtimeAfterMinutes: 540, standardDailyMinutes: 480,
  shiftStart: "08:30", shiftEnd: "17:00", minWorkMinutesForPresent: 240,
  absenceCountsWhenNoPunch: true,
};

vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      if (path === "/access-levels") return { data: { self: levels, canManage: true } };
      if (path === "/attendance/settings") {
        return { data: { settings: bareSettings, locations: undefined, visitors: undefined, canManage: true } };
      }
      return { data: [] };
    }),
    post: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(async () => ({ data: {} })),
  },
}));
vi.mock("@/lib/store/auth", () => ({
  useAuth: Object.assign(
    (selector?: (state: { user: unknown }) => unknown) => {
      const state = { user: { id: "user-gm-01", name: "مدیر", role: "general_manager", initials: "م", avatarColor: "#000", dailyTarget: 5 }, logout: vi.fn() };
      return selector ? selector(state) : state;
    },
    { getState: () => ({ user: { id: "user-gm-01", role: "general_manager" } }) },
  ),
  useSidebar: () => ({ collapsed: false, toggle: vi.fn(), mobileOpen: false, setMobileOpen: vi.fn() }),
}));
vi.mock("@/components/settings/LocationPickerMap", () => ({ LocationPickerMap: () => <div data-testid="picker-map" /> }));
vi.mock("@/components/settings/AccessLevelsManager", () => ({ AccessLevelsManager: () => <div /> }));
vi.mock("@/components/settings/FieldBuilder", () => ({ FieldBuilder: () => <div /> }));
vi.mock("@/components/settings/RulesManager", () => ({ RulesManager: () => <div /> }));
vi.mock("@/components/settings/CatalogManager", () => ({ CatalogManager: () => <div /> }));
vi.mock("@/components/settings/VisitFormBuilder", () => ({ VisitFormBuilder: () => <div /> }));
vi.mock("@/components/settings/SyncCenter", () => ({ SyncCenter: () => <div /> }));

import SettingsPage from "@/app/(app)/settings/page";
import { PanelBoundary } from "@/components/settings/PanelBoundary";

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SettingsPage />
  </QueryClientProvider>,
);

beforeEach(() => { window.history.replaceState(null, "", "/settings?section=attendance"); });
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/settings"); });

describe("«مکان شرکت و شیفت‌ها» opens even with a thin payload", () => {
  it("renders the shift card with the Persian week, without needing shared labels", async () => {
    renderPage();
    // the whole page must be there, not the route error
    expect(await screen.findByText("تنظیمات سامانه")).toBeTruthy();
    expect(await screen.findByText("شیفت‌ها و روزهای کاری")).toBeTruthy();
    // every weekday is named — this is the line that crashed with `reading 'Sat'`
    for (const day of ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"]) {
      expect(screen.getAllByText(new RegExp(day)).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText("بارگذاری این صفحه ممکن نشد")).toBeNull();
  });

  it("does not crash when the payload has no locations or weekend list", async () => {
    renderPage();
    expect(await screen.findByText("هنوز هیچ مکانی تعریف نشده است.")).toBeTruthy();
    // Friday stays the default weekend even though `weekendDays` is absent
    expect(screen.getAllByText(/جمعه — تعطیل/).length).toBeGreaterThan(0);
  });
});

describe("a broken card stays local", () => {
  it("names the card and shows the real error instead of blanking the page", () => {
    const Boom = () => { throw new TypeError("Cannot read properties of undefined (reading 'Sat')"); };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<PanelBoundary title="شیفت‌ها و روزهای کاری"><Boom /></PanelBoundary>);
    expect(screen.getByText(/کارت «شیفت‌ها و روزهای کاری» باز نشد/)).toBeTruthy();
    expect(screen.getByText(/reading 'Sat'/)).toBeTruthy();
    spy.mockRestore();
  });
});

describe("the settings route recovers from a stale module graph", () => {
  it("offers a full reload and shows the runtime message", async () => {
    const { default: SettingsError } = await import("@/app/(app)/settings/error");
    const reload = vi.fn();
    const original = window.location.reload;
    Object.defineProperty(window, "location", { value: { ...window.location, reload }, writable: true });
    const reset = vi.fn();
    render(<SettingsError error={new TypeError("Cannot read properties of undefined (reading 'Sat')")} reset={reset} />);
    expect(screen.getByText("این بخش از تنظیمات باز نشد")).toBeTruthy();
    expect(screen.getByText(/reading 'Sat'/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /بازخوانی صفحه/ }));
    expect(reload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /تلاش دوباره/ }));
    expect(reset).toHaveBeenCalledTimes(1);
    Object.defineProperty(window, "location", { value: original, writable: true });
  });
});
