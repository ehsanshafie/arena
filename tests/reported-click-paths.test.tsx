// @vitest-environment jsdom
// ─── The two click paths the manager reported as broken ───
// 1) «گرید کالا» must be visible in the sidebar, under «تحلیل و مدیریت».
// 2) «مکان شرکت و شیفت‌ها» must open the settings block with the location/shift editor.
// These drive the real Sidebar and the real SettingsPage — only the network and the router
// are mocked — so the assertions match what the manager actually clicks.
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defaultAttendanceSettings } from "@/lib/attendance";

const gmLevels = Object.fromEntries(["operations_dashboard","live_map","customers_list","visits","visit_planner",
  "orders","order_create","order_approve","order_accounting","order_fulfill","routes","territories","products","visitors",
  "attendance","tasks","reports","promotions","commissions","notifications","settings","settings_access","settings_rules",
  "settings_forms","settings_fields","settings_sync","my_day"].map(k => [k, k === "my_day" ? "none" : "edit"]));

vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      if (path === "/access-levels") return { data: { self: gmLevels, canManage: true } };
      if (path === "/attendance/settings") return { data: { settings: defaultAttendanceSettings(), locations: [], visitors: [], canManage: true } };
      if (path.startsWith("/attendance")) return { data: { range: {}, rows: [], daily: [], people: [], totals: {}, issues: [], issueCounts: {}, forecast: {} } };
      return { data: [], meta: { total: 0 } };
    }),
    post: vi.fn(async () => ({ data: {} })),
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/store/auth", () => ({
  useAuth: Object.assign((sel?: (s: unknown) => unknown) => {
    const st = { user: { id: "user-gm-01", name: "مدیر", role: "general_manager", initials: "م", avatarColor: "#000", dailyTarget: 5 }, logout: vi.fn() };
    return sel ? sel(st) : st;
  }, { getState: () => ({ user: { id: "user-gm-01", role: "general_manager" } }) }),
  useSidebar: () => ({ collapsed: false, toggle: vi.fn(), mobileOpen: false, setMobileOpen: vi.fn() }),
}));
vi.mock("@/components/settings/LocationPickerMap", () => ({ LocationPickerMap: () => <div /> }));

import { Sidebar } from "@/components/layout/Sidebar";
import SettingsPage from "@/app/(app)/settings/page";

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>,
);

describe("the click path you reported", () => {
  it("sidebar shows «گرید کالا» under تحلیل و مدیریت", async () => {
    wrap(<Sidebar role="general_manager" mobileOpen onCloseMobile={() => {}} />);
    const link = await screen.findByRole("link", { name: /گرید کالا/ });
    expect(link.getAttribute("href")).toBe("/commission-grades");
    expect(screen.getByText("تحلیل و مدیریت")).toBeTruthy();
  });

  it("clicking «مکان شرکت و شیفت‌ها» lands on the settings block with the shift editor visible", async () => {
    window.history.replaceState(null, "", "/settings");
    const { rerender } = wrap(<SettingsPage />);
    // a fresh visit starts on the default block
    expect(await screen.findByText("نام شرکت")).toBeTruthy();
    // clicking the sidebar link is a soft navigation: same page, new query, no remount
    window.history.replaceState(null, "", "/settings?section=attendance");
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SettingsPage /></QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("مکان‌های شرکت (دفتر فروش، شعبه، انبار)")).toBeTruthy());
    expect(screen.getByText("شیفت‌ها و روزهای کاری")).toBeTruthy();
    expect(screen.getByText("روزهای تعطیل هفته")).toBeTruthy();
    expect(screen.queryByText("بارگذاری این صفحه ممکن نشد")).toBeNull();
    window.history.replaceState(null, "", "/settings");
  });
});
