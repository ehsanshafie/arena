// @vitest-environment jsdom
// ─── Mobile layout guard for the commission widgets ───
// jsdom has no layout engine, so this cannot measure pixels. Instead it asserts the two
// *structural* invariants that caused the real mobile bugs on 320–360px screens:
//
//   1. no wrapper claims a minimum width it cannot get (a hard `min-w-[..rem]` outside a
//      scroll container turns into a page-level horizontal scrollbar);
//   2. every table that carries a large minimum width sits inside an overflow container,
//      so it scrolls inside its card instead of stretching the whole page.
//
// Plus behavioural checks: the ring and the money rows stay in the document (nothing is
// hidden to "fix" the layout), and each widget keeps its list view as well as its chart.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as rtlRender, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const Leaf = () => null;
  return {
    ResponsiveContainer: Stub, AreaChart: Stub, Area: Leaf, BarChart: Stub, Bar: Leaf, ComposedChart: Stub, Line: Leaf,
    CartesianGrid: Leaf, Tooltip: Leaf, XAxis: Leaf, YAxis: Leaf, Cell: Leaf, Legend: Leaf,
  };
});

afterEach(() => cleanup());

/** TargetsManager fires mutations, so it needs a query client. */
const render = (ui: React.ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** Parse the `className="…"` strings of a TSX file. */
const classNames = (source: string): string[] =>
  [...source.matchAll(/className=(?:"([^"]*)"|\{cn\(([^)]*)\)\})/g)]
    .map(match => `${match[1] ?? ""} ${match[2] ?? ""}`);

const files = [
  "src/components/commissions/CommissionDashboard.tsx",
  "src/components/commissions/CommissionCharts.tsx",
  "src/components/commissions/TargetsManager.tsx",
  "src/components/commissions/CommissionBoard.tsx",
  "src/components/commissions/CommissionGradeManager.tsx",
  "src/components/dashboard/VisitorDashboard.tsx",
];

describe("commission widgets — mobile layout invariants", () => {
  it.each(files)("%s never mixes grid columns with an unbounded min-width", file => {
    const source = read(file);
    // A grid item with `grid-cols-*` and a hard min-w-[..] on the same node forces overflow.
    const risky = classNames(source).filter(cls => /grid-cols-/.test(cls) && /min-w-\[\d/.test(cls));
    expect(risky).toEqual([]);
  });

  it.each(files)("%s keeps every wide element inside an overflow container", file => {
    const source = read(file);
    // Every fixed min-width (tables) must be preceded by an overflow-x-auto container.
    const minWidths = [...source.matchAll(/min-w-\[(\d+)rem\]/g)];
    for (const match of minWidths) {
      const before = source.slice(Math.max(0, (match.index ?? 0) - 400), match.index ?? 0);
      expect(before).toMatch(/overflow-x-auto|overflow-auto/);
    }
  });

  it("the dashboard page wrapper cannot create a page-level horizontal scrollbar", () => {
    const shell = read("src/components/layout/AppShell.tsx");
    expect(shell).toMatch(/min-w-0 max-w-\[1680px\] overflow-x-hidden/);
  });

  it("charts use compact axis labels instead of full sentences of money", () => {
    const charts = read("src/components/commissions/CommissionCharts.tsx");
    expect(charts).toContain("const axisMoney");
    // axes must call the compact formatter, not the verbose one
    const axisLines = charts.split("\n").filter(line => line.includes("<YAxis"));
    expect(axisLines.length).toBeGreaterThan(0);
    for (const line of axisLines) expect(line).toContain("axisMoney");
  });

  it("the target ring scales with its container instead of a fixed pixel width", () => {
    const charts = read("src/components/commissions/CommissionCharts.tsx");
    expect(charts).toContain('width="100%"');
    expect(charts).toContain("aspect-square");
  });
});

describe("rendered widgets keep content visible on a narrow screen", () => {
  it("renders the visitor commission card without dropping any figure", async () => {
    const { VisitorDashboard } = await import("@/components/dashboard/VisitorDashboard");
    const payload = {
      date: "2026-12-04",
      visitor: { id: "user-vis-01", name: "رضا احمدی", title: "ویزیتور", dailyTarget: 6 },
      self: { mode: "route_visitor", modeLabel: "", checkInTarget: null, checkOutTarget: null, radiusM: 150, maxAccuracyM: 50, shift: { start: "08:00", end: "17:00" }, record: null },
      route: null, visits: [], tasks: [], recentOrders: [],
      summary: { visitsTotal: 0, visitsPending: 0, visitsInProgress: 0, visitsCompleted: 0, visitsMissed: 0, openTasks: 0, overdueTasks: 0, todayOrders: 0, pendingOrders: 0, todaySales: 0 },
      commission: {
        period: "2026-12", periodLabel: "آذر ۱۴۰۵", previousPeriod: "2026-11", periodLabelPrevious: "آبان ۱۴۰۵",
        sales: 522_358_550, commission: 44_780_027, zeroRatedSales: 8_297_000, baseRatePct: 1.5,
        targetAmount: 570_000_000, targetAchievedPct: 91.6, targetRemaining: 47_641_450,
        bonus: { earned: 0, label: null, tiers: [] },
        trend: [{ periodKey: "2026-12", label: "آذر ۱۴۰۵", sales: 522_358_550, commission: 44_780_027 }],
        bySource: [{ key: "cg-elevator", label: "گرید دستهٔ «آسانسور و پروژه‌ای»", sales: 464_582_500, commission: 41_812_425, ratePct: 9, level: 1 }],
        byProduct: [{ productId: "prod-27", label: "موتور آسانسور", sales: 385_000_000, qty: 1, commission: 34_650_000, ratePct: 9, source: "گرید دسته" }],
        coverage: { zeroRated: [], baseRated: [], graded: [] },
        shopPlan: [{ customerId: "c1", customerName: "فروشگاه برق توسکا", amount: 495_000_000, sales: 419_847_000, achievedPct: 84.8, visitTarget: 4, note: "مشتری کلیدی" }],
      },
    };
    const { api } = await import("@/infrastructure/api/client");
    vi.spyOn(api, "get").mockResolvedValue({ data: payload } as never);
    render(<VisitorDashboard />);
    // both widgets are present with their numbers, in a single-column stack on mobile
    const ring = await screen.findByRole("img", { name: /تحقق تارگت/ });
    expect(ring).toBeTruthy();
    expect(screen.getByText("فروشگاه برق توسکا")).toBeTruthy();
    expect(screen.getByText(/سهم گریدها از پورسانت/)).toBeTruthy();
    expect(screen.getByText(/آسانسور و پروژه‌ای/)).toBeTruthy();
    const section = screen.getByLabelText("پورسانت و تارگت ماه");
    expect(section.className).toContain("grid-cols-1");
  });

  it("the ring exposes an accessible label and its percentage", async () => {
    const { TargetRing } = await import("@/components/commissions/CommissionCharts");
    render(<TargetRing achievedPct={91.6} label="تحقق تارگت" />);
    expect(screen.getByRole("img", { name: /تحقق تارگت/ })).toBeTruthy();
    expect(screen.getByText("۹۲٪")).toBeTruthy();
    const wrapper = screen.getByRole("img").closest("div")!.parentElement!;
    // the width is a *max*, so a narrow flex row shrinks the ring instead of overflowing it
    expect(wrapper.style.maxWidth).toMatch(/px$/);
    expect(wrapper.className).toContain("w-full");
  });

  it("the money rows wrap rather than overflow", async () => {
    const source = read("src/components/dashboard/VisitorDashboard.tsx");
    const rowFn = source.slice(source.indexOf("function Row("));
    expect(rowFn).toContain("flex-wrap");
    expect(rowFn).toContain("whitespace-nowrap");
  });

  it("the copy-from-previous-month control only exists for editors", async () => {
    const { TargetsManager } = await import("@/components/commissions/TargetsManager");
    const payload = {
      period: "2026-12", periodLabel: "آذر ۱۴۰۵", previousPeriod: "2026-11", previousPeriodLabel: "آبان ۱۴۰۵",
      visitors: [], customers: [],
      summary: { visitorTargets: 0, visitorsTotal: 0, visitorAmount: 0, customerTargets: 0, customerAmount: 0, previousVisitorTargets: 0, previousCustomerTargets: 0, achievedVisitors: 0 },
    };
    const { unmount } = render(<TargetsManager data={payload as never} customers={[]} canEdit={false} period="2026-12" onPeriodChange={() => {}} />);
    expect(screen.queryByRole("button", { name: /کپی از/ })).toBeNull();
    unmount();
  });
});
