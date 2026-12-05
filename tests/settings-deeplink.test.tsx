// @vitest-environment jsdom
// ─── The settings deep link must land on «حضور و غیاب و مکان‌های ثبت» ───
// Both the sidebar entry («مکان شرکت و شیفت‌ها») and the attendance report link to
// /settings?section=attendance. If that link opened the default «اطلاعات شرکت» block, the
// manager would conclude — as the client did — that no company location can be created.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defaultAttendanceSettings } from "@/lib/attendance";

// The page must read the query from the platform (not useSearchParams — that crashed on a
// client-side query change). jsdom's own location is the real input here.
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const levels = Object.fromEntries(
  ["settings", "settings_access", "settings_rules", "settings_forms", "settings_fields", "settings_sync",
    "operations_dashboard", "attendance", "reports", "commissions", "visitors", "customers_list"].map(key => [key, "edit"]),
);
vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      if (path === "/access-levels") return { data: { self: levels, canManage: true } };
      if (path === "/attendance/settings") {
        return {
          data: {
            settings: defaultAttendanceSettings(),
            locations: [{ id: "loc-hq", name: "دفتر مرکزی", address: "", lat: 32.6, lng: 51.6, radiusM: 200, active: true, visitorIds: [], note: "" }],
            visitors: [], canManage: true,
          },
        };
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
vi.mock("@/components/settings/LocationPickerMap", () => ({
  LocationPickerMap: () => <div data-testid="picker-map" />,
}));
vi.mock("@/components/settings/AccessLevelsManager", () => ({ AccessLevelsManager: () => <div /> }));
vi.mock("@/components/settings/FieldBuilder", () => ({ FieldBuilder: () => <div /> }));
vi.mock("@/components/settings/RulesManager", () => ({ RulesManager: () => <div /> }));
vi.mock("@/components/settings/CatalogManager", () => ({ CatalogManager: () => <div /> }));
vi.mock("@/components/settings/VisitFormBuilder", () => ({ VisitFormBuilder: () => <div /> }));
vi.mock("@/components/settings/SyncCenter", () => ({ SyncCenter: () => <div /> }));

import SettingsPage from "@/app/(app)/settings/page";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/settings?section=attendance");
});

beforeEach(() => { window.history.replaceState(null, "", "/settings?section=attendance"); });

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SettingsPage />
  </QueryClientProvider>,
);

describe("settings deep link", () => {
  it("opens the attendance block from ?section=attendance", async () => {
    renderPage();
    expect((await screen.findAllByText(/مکان‌های شرکت/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /افزودن مکان/ })).toBeTruthy();
    // the default company block must not be the one rendered
    expect(screen.queryByText("نام شرکت")).toBeNull();
  });

  it("keeps the section list visible with a Persian label for the attendance block", async () => {
    renderPage();
    const navButton = await screen.findByRole("button", { name: /حضور و غیاب و مکان‌های ثبت/ });
    expect(navButton.className).toContain("bg-brand-700");
  });
});
