// @vitest-environment jsdom
// ─── The reported bug: «مکان شرکت و شیفت‌ها» from the attendance report ───
// Clicking that link changed the query string on the *client* (/attendance → /settings
// ?section=attendance). The settings page called useSearchParams() during render, which in
// Next 16 forces a suspense boundary; the throw was caught by error.tsx and the manager saw
// «بارگذاری این صفحه ممکن نشد» — so they could never reach the location/shift editor.
//
// These tests drive the real page: first render (no query), then a client-side query change,
// then an in-page block switch. Rendering must never throw, and the block must follow the URL.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defaultAttendanceSettings } from "@/lib/attendance";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
}));

const levels = Object.fromEntries(
  ["settings", "settings_access", "settings_rules", "settings_forms", "settings_fields", "settings_sync",
    "operations_dashboard", "attendance", "reports", "commissions"].map(key => [key, "edit"]),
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
vi.mock("@/components/settings/LocationPickerMap", () => ({ LocationPickerMap: () => <div data-testid="picker-map" /> }));
vi.mock("@/components/settings/AccessLevelsManager", () => ({ AccessLevelsManager: () => <div /> }));
vi.mock("@/components/settings/FieldBuilder", () => ({ FieldBuilder: () => <div /> }));
vi.mock("@/components/settings/RulesManager", () => ({ RulesManager: () => <div /> }));
vi.mock("@/components/settings/CatalogManager", () => ({ CatalogManager: () => <div /> }));
vi.mock("@/components/settings/VisitFormBuilder", () => ({ VisitFormBuilder: () => <div /> }));
vi.mock("@/components/settings/SyncCenter", () => ({ SyncCenter: () => <div /> }));

import SettingsPage from "@/app/(app)/settings/page";

beforeEach(() => {
  replace.mockClear();
  window.history.replaceState(null, "", "/settings");
});
afterEach(() => cleanup());

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SettingsPage />
  </QueryClientProvider>,
);

describe("settings page navigation (the «بارگذاری صفحه ممکن نشد» regression)", () => {
  it("renders the default block without a query string", async () => {
    renderPage();
    expect(await screen.findByText("نام شرکت")).toBeTruthy();
  });

  it("survives a client-side query change and switches to the attendance block", async () => {
    const { rerender } = renderPage();
    await screen.findByText("نام شرکت");
    // this is what clicking the link does: same page, new search params, no full reload
    window.history.replaceState(null, "", "/settings?section=attendance");
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SettingsPage />
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText(/مکان‌های شرکت/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("نام شرکت")).toBeNull();
  });

  it("keeps the block in the URL when another block is opened", async () => {
    window.history.replaceState(null, "", "/settings?section=attendance");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /اطلاعات شرکت/ }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/settings?section=company", { scroll: false }));
  });

  it("falls back to the first block for an unknown section value", async () => {
    window.history.replaceState(null, "", "/settings?section=does-not-exist");
    renderPage();
    expect(await screen.findByText("نام شرکت")).toBeTruthy();
  });
});
