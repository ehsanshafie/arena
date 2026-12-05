// @vitest-environment jsdom
// ─── Where the attendance & analysis entries appear, and who may punch ───
// Two things the client reported as "missing": the «تحلیل و مدیریت» group in the sidebar and
// the ability for a field visitor to punch. Both are enforced/derived from the access matrix,
// so this test reads the same source the sidebar does.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as rtlRender, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({
  usePathname: () => "/attendance",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
/** Set by each test before rendering; the sidebar reads it through useAuth. */
let currentRole: "general_manager" | "visitor" = "general_manager";
vi.mock("@/lib/store/auth", () => ({
  // one module holds both stores; the sidebar needs the collapsed flag from it
  useSidebar: () => ({ collapsed: false, toggle: vi.fn(), mobileOpen: false, setMobileOpen: vi.fn() }),
  useAuth: (selector?: (state: { user: unknown }) => unknown) => {
    const state = {
      user: {
        id: currentRole === "visitor" ? "user-vis-01" : "user-gm-01",
        name: currentRole === "visitor" ? "ویزیتور" : "مدیر",
        role: currentRole, initials: "م", avatarColor: "#000",
      },
    };
    return selector ? selector(state) : state;
  },
}));

const levels = Object.fromEntries(
  ["operations_dashboard", "my_day", "live_map", "customers_list", "customer_profile", "customer_contacts",
    "customer_ledger", "customer_create", "customer_edit", "customer_market", "visits", "visit_planner",
    "visit_reports", "orders", "order_create", "order_approve", "order_accounting", "order_fulfill", "routes",
    "territories", "products", "visitors", "attendance", "tasks", "reports", "promotions", "notifications",
    "commissions", "settings", "settings_access", "settings_rules", "settings_forms", "settings_fields",
    "settings_sync", "data_reset"].map(key => [key, "edit"]),
);
// The real visitor baseline has `settings: "none"`, so the configuration link must vanish.
const visitorLevels = { ...levels, settings: "none", settings_access: "none", reports: "none", visitors: "none", territories: "none", operations_dashboard: "none" };
vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async () => ({
      data: { self: currentRole === "visitor" ? visitorLevels : levels, canManage: currentRole !== "visitor", matrix: {} },
    })),
  },
}));

import { Sidebar } from "@/components/layout/Sidebar";

/** The sidebar reads access levels through react-query. */
const render = (ui: React.ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

afterEach(() => { cleanup(); currentRole = "general_manager"; });

describe("sidebar navigation", () => {
  it("shows the «تحلیل و مدیریت» group with commissions and targets to the manager", () => {
    render(<Sidebar role="general_manager" mobileOpen={false} onCloseMobile={() => {}} />);
    expect(screen.getByText("تحلیل و مدیریت")).toBeTruthy();
    expect(screen.getByText("پورسانت، تارگت و طرح")).toBeTruthy();
    expect(screen.getByRole("link", { name: /پورسانت، تارگت و طرح/ }).getAttribute("href")).toBe("/commissions");
    // the grade editor has its own, separately named entry («گرید کالا»)
    expect(screen.getByRole("link", { name: /گرید کالا/ }).getAttribute("href")).toBe("/commission-grades");
  });

  it("puts the analysis group before the long operations list, so it is not below the fold", () => {
    render(<Sidebar role="general_manager" mobileOpen={false} onCloseMobile={() => {}} />);
    const html = document.body.innerHTML;
    expect(html.indexOf("تحلیل و مدیریت")).toBeLessThan(html.indexOf("عملیات میدانی"));
  });

  it("keeps attendance and the company-location/settings entries reachable", () => {
    render(<Sidebar role="general_manager" mobileOpen={false} onCloseMobile={() => {}} />);
    expect(screen.getByText("حضور و غیاب")).toBeTruthy();
    expect(screen.getByRole("link", { name: /مکان شرکت و شیفت‌ها/ }).getAttribute("href")).toBe("/settings?section=attendance");
    expect(screen.getByText("پیکربندی سامانه")).toBeTruthy();
  });

  it("hides configuration links from a visitor", () => {
    currentRole = "visitor";
    render(<Sidebar role="visitor" mobileOpen={false} onCloseMobile={() => {}} />);
    expect(screen.queryByRole("link", { name: /مکان شرکت و شیفت‌ها/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /پورسانت، تارگت و طرح/ })).toBeTruthy(); // visitors see their own commission tab
  });
});

describe("punch rights", () => {
  const route = readFileSync(join(process.cwd(), "src/app/api/v1/attendance/route.ts"), "utf8");

  it("no longer requires edit rights on the whole section to punch in", () => {
    // a visitor's baseline is «view»; a self-punch must not be locked behind edit
    expect(route).toMatch(/attendanceViewGate\(req\)/);
    expect(route).not.toMatch(/const editGate = featureEditGate\("attendance"\)\(req\); if \(editGate\) return editGate;\s*\n\s*const auth = requireAuth/);
  });

  it("still gates manual corrections behind edit rights plus a reason", () => {
    expect(route).toMatch(/action === "manual"/);
    expect(route).toMatch(/featureEditGate\("attendance"\)/);
    expect(route).toMatch(/reason: z\.string\(\)/);
  });
});
