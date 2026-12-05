// @vitest-environment jsdom
// UI contract for «پورسانت، تارگت و طرح»: the visitor dashboard card, the grade manager,
// and the commission dashboard must render the numbers the engine produced — in charts AND
// in lists — without inventing any value of their own.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as rtlRender, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";

vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const Leaf = () => null;
  return {
    ResponsiveContainer: Stub, AreaChart: Stub, Area: Leaf, BarChart: Stub, Bar: Leaf, ComposedChart: Stub, Line: Leaf,
    CartesianGrid: Leaf, Tooltip: Leaf, XAxis: Leaf, YAxis: Leaf, Cell: Leaf, Legend: Leaf,
  };
});

import { CommissionGradeManager, type CompensationRow, type PolicyOptions } from "@/components/commissions/CommissionGradeManager";
import { CommissionDashboard, type DashboardPayload } from "@/components/commissions/CommissionDashboard";
import { TargetsManager, type TargetsPayload } from "@/components/commissions/TargetsManager";
import type { CommissionGrade } from "@/lib/types";
import type { CommissionSummary, CommissionBoardRow } from "@/lib/commissions";

afterEach(() => cleanup());

// Every component here uses TanStack Query for its mutations, so wrap the tree.
const render = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

const grade = (over: Partial<CommissionGrade>): CommissionGrade => ({
  id: "g1", scope: "category", target: "سیم و کابل", ratePct: 0, priority: 50, visitorIds: [],
  startsAt: null, endsAt: null, active: true, note: "کالای راهبردی", createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z", demo: true, ...over,
});

const options: PolicyOptions = {
  products: [{ id: "prod-12", name: "چراغ خطی LED", category: "روشنایی", brand: "نوریا", sku: "CH-12" }],
  categories: ["سیم و کابل", "روشنایی"],
  brands: ["سیمند", "نوریا"],
  visitors: [{ id: "user-vis-01", name: "رضا احمدی", initials: "را", avatarColor: "#7c3aed" }],
};
const compensation: CompensationRow[] = [{
  visitorId: "user-vis-01", visitorName: "رضا احمدی", initials: "را", avatarColor: "#7c3aed",
  baseRatePct: 1.5, monthlyTargetAmount: null,
  bonusTiers: [{ minAchievedPct: 100, bonusAmount: 30_000_000, label: "پاداش ۱۰۰٪" }],
  active: true, note: "",
}];

describe("CommissionGradeManager", () => {
  const grades = [
    grade({ id: "zero", scope: "category", target: "سیم و کابل", ratePct: 0 }),
    grade({ id: "brand", scope: "brand", target: "سیمند", ratePct: 1, priority: 40, note: "استثنای برند" }),
    grade({ id: "prod", scope: "product", target: "prod-12", ratePct: 9, priority: 60 }),
  ];

  it("lists every grade with its rate and explains zero rates", () => {
    render(<CommissionGradeManager grades={grades} options={options} compensation={compensation} canEdit targetLabelOf={g => (g.scope === "product" ? "چراغ خطی LED" : g.target)} />);
    expect(screen.getByText("سیم و کابل")).toBeTruthy();
    expect(screen.getByText("سیمند")).toBeTruthy();
    // product grade shows the resolved product name, not the raw id
    expect(screen.getByText("چراغ خطی LED")).toBeTruthy();
    expect(screen.queryByText("prod-12")).toBeNull();
    expect(screen.getByText(/بدون پورسانت/)).toBeTruthy();
    expect(screen.getAllByText("۰٪").length).toBeGreaterThan(0);
  });

  it("hides mutation controls when the user may only view", () => {
    render(<CommissionGradeManager grades={grades} options={options} compensation={compensation} canEdit={false} targetLabelOf={g => g.target} />);
    expect(screen.queryByRole("button", { name: /گرید جدید/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /ویرایش گرید/ })).toBeNull();
  });

  it("opens the editor and warns that rate 0 pays nothing", async () => {
    const user = userEvent.setup();
    render(<CommissionGradeManager grades={grades} options={options} compensation={compensation} canEdit targetLabelOf={g => g.target} />);
    await user.click(screen.getByRole("button", { name: /گرید جدید/ }));
    const dialog = await screen.findByRole("dialog");
    const rate = within(dialog).getAllByRole("spinbutton")[0] as HTMLInputElement;
    await user.clear(rate);
    await user.type(rate, "0");
    expect(within(dialog).getByText(/با نرخ صفر/)).toBeTruthy();
  });
});

const summary: CommissionSummary = {
  periodKey: "2026-12", periodLabel: "آذر ۱۴۰۵", visitorId: "user-vis-01",
  sales: 522_358_550, lines: 10, commission: 44_780_027, zeroRatedSales: 8_297_000, baseRatePct: 1.5,
  targetAmount: 570_000_000, targetAchievedPct: 91.6, targetRemaining: 47_641_450,
  bySource: [{ key: "cg-elevator", label: "گرید دستهٔ «آسانسور و پروژه‌ای»", sales: 464_582_500, commission: 41_812_425, ratePct: 9, level: 1 }],
  byProduct: [{ productId: "prod-27", label: "موتور آسانسور", sales: 385_000_000, qty: 1, commission: 34_650_000, ratePct: 9, source: "گرید دستهٔ «آسانسور و پروژه‌ای»" }],
  byCategory: [{ key: "آسانسور و پروژه‌ای", label: "آسانسور و پروژه‌ای", sales: 464_582_500, commission: 41_812_425, ratePct: 9 }],
  bonus: { earned: 0, label: null, tiers: [{ minAchievedPct: 120, bonusAmount: 60_000_000, label: "پاداش ۱۲۰٪" }] },
  trend: [
    { periodKey: "2026-11", label: "آبان ۱۴۰۵", sales: 345_739_238, commission: 20_000_000 },
    { periodKey: "2026-12", label: "آذر ۱۴۰۵", sales: 522_358_550, commission: 44_780_027 },
  ],
};

const boardRow: CommissionBoardRow = {
  visitorId: "user-vis-01", name: "رضا احمدی", initials: "را", avatarColor: "#7c3aed",
  supervisorName: "امیرحسین کریمی", territoryIds: [],
  sales: 522_358_550, commission: 44_780_027, ratePct: 8.57,
  targetAmount: 570_000_000, targetAchievedPct: 91.6, targetSource: "assigned",
  bonus: 0, zeroRatedSales: 8_297_000, lines: 10,
};

const dashboard = (): DashboardPayload => ({
  period: "2026-12", periodLabel: "آذر ۱۴۰۵", previousPeriod: "2026-11", previousPeriodLabel: "آبان ۱۴۰۵",
  role: "visitor",
  visitors: [{ id: "user-vis-01", name: "رضا احمدی", initials: "را", avatarColor: "#7c3aed", supervisorName: null }],
  focusVisitorId: "user-vis-01", focusVisitorName: "رضا احمدی",
  summary,
  targets: {
    amount: 570_000_000, achievedPct: 91.6, remaining: 47_641_450, achieved: 522_358_550, assigned: true,
    bonusEarned: 0, bonusLabel: null,
    bonusTiers: [{ minAchievedPct: 120, bonusAmount: 60_000_000, label: "پاداش ۱۲۰٪" }],
  },
  lines: [{
    orderId: "o1", orderCode: "CH-1001", customerId: "c1", customerName: "فروشگاه برق توسکا",
    productId: "prod-27", productName: "موتور آسانسور", qty: 1, net: 385_000_000,
    gradeId: "cg-elevator", gradeLabel: "۹٪", source: "گرید دستهٔ «آسانسور و پروژه‌ای»",
    ratePct: 9, commission: 34_650_000, periodKey: "2026-12", originalPeriodKey: "2026-12", transferred: false,
  }],
  shopTargets: [{
    target: { ownerId: "c1", amount: 495_000_000, visitTarget: 4, note: "مشتری کلیدی" }, customerName: "فروشگاه برق توسکا",
    assignedVisitorId: "user-vis-01", sales: 419_847_000, achievedPct: 84.8, remaining: 75_153_000, orders: 3,
  }],
  daily: [
    { date: "2026-12-01", sales: 100_000_000, orders: 1, commission: 9_000_000, cumulative: 100_000_000 },
    { date: "2026-12-02", sales: 422_358_550, orders: 2, commission: 35_780_027, cumulative: 522_358_550 },
  ],
  board: { rows: [boardRow] },
  meta: { visitorsWithTarget: 10, visitorsTotal: 12, currency: "IRR", note: "پیش‌نمایش محاسبهٔ سرور" },
});

describe("CommissionDashboard", () => {
  it("shows the target ring, the money numbers and both views of the shops", () => {
    render(<CommissionDashboard data={dashboard()} />);
    expect(screen.getByText("۹۲٪")).toBeTruthy();          // 91.6 rounded for the ring
    expect(screen.getByText(/۹۲٪|۹۱٫۶/)).toBeTruthy();
    expect(screen.getAllByText("فروشگاه برق توسکا").length).toBeGreaterThanOrEqual(2); // card + table
    expect(screen.getByRole("img", { name: /سهم گریدها/ })).toBeTruthy();
    expect(screen.getAllByText("موتور آسانسور").length).toBeGreaterThan(0);
    expect(screen.getByText("پیش‌نمایش محاسبهٔ سرور")).toBeTruthy();
  });

  it("tells the visitor what the next bonus tier costs", () => {
    render(<CommissionDashboard data={dashboard()} />);
    expect(screen.getByText(/۱۲۰٪ تارگت/)).toBeTruthy();
  });
});

const targetsPayload: TargetsPayload = {
  period: "2026-12", periodLabel: "آذر ۱۴۰۵", previousPeriod: "2026-11", previousPeriodLabel: "آبان ۱۴۰۵",
  visitors: [{
    visitorId: "user-vis-01", name: "رضا احمدی", initials: "را", avatarColor: "#7c3aed", supervisorName: "امیرحسین کریمی",
    target: { id: "t1", ownerType: "visitor", ownerId: "user-vis-01", periodType: "month", periodKey: "2026-12", amount: 570_000_000, qty: null, visitTarget: 120, note: "", createdBy: "user-gm-01", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
    previousTargetAmount: 360_000_000, sales: 522_358_550, achievedPct: 91.6, defaultTarget: 570_000_000,
  }, {
    visitorId: "user-vis-02", name: "علی محمدی", initials: "عم", avatarColor: "#be123d", supervisorName: "امیرحسین کریمی",
    target: null, previousTargetAmount: null, sales: 81_684_150, achievedPct: null, defaultTarget: 70_000_000,
  }],
  customers: [{
    target: { id: "t2", ownerType: "customer", ownerId: "cust-0094", periodType: "month", periodKey: "2026-12", amount: 495_000_000, qty: null, visitTarget: 4, note: "کلیدی", createdBy: "user-gm-01", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
    customerName: "الکتریکی ستاره", assignedVisitorId: "user-vis-01", sales: 419_847_000, achievedPct: 84.8, remaining: 75_153_000, orders: 3,
  }],
  summary: { visitorTargets: 1, visitorsTotal: 2, visitorAmount: 570_000_000, customerTargets: 1, customerAmount: 495_000_000, previousVisitorTargets: 1, previousCustomerTargets: 0, achievedVisitors: 0 },
};

describe("TargetsManager", () => {
  it("flags visitors without a target and shows shop targets on switch", async () => {
    const user = userEvent.setup();
    render(<TargetsManager data={targetsPayload} customers={[{ id: "cust-0094", name: "الکتریکی ستاره", assignedVisitorId: "user-vis-01" }]} canEdit period="2026-12" onPeriodChange={() => {}} />);
    expect(screen.getByText("رضا احمدی")).toBeTruthy();
    expect(screen.getAllByText(/بدون تارگت/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /مغازه‌ها/ }));
    expect(screen.getByText("الکتریکی ستاره")).toBeTruthy();
  });

  it("offers no write affordance at all to a read-only role", () => {
    render(<TargetsManager data={targetsPayload} customers={[]} canEdit={false} period="2026-12" onPeriodChange={() => {}} />);
    // The copy-from-previous-month button only exists for editors, and inline editors are disabled.
    expect(screen.queryByRole("button", { name: /کپی از/ })).toBeNull();
    const edit = screen.getByRole("button", { name: /تعیین تارگت رضا احمدی/ }) as HTMLButtonElement;
    expect(edit.disabled).toBe(true);
  });
});

// ─── Layout regressions reported from screenshots ───
// The screenshots showed: a grade-summary ring that squeezed its own number, a ring whose
// `size` prop was ignored (so a 54px ring reserved 132px), grade-mix rows where the amount
// wrapped onto its own line, and card content flush against the header divider.
describe("commission layout", () => {
  it("respects the ring size instead of always reserving 132px", async () => {
    const { TargetRing } = await import("@/components/commissions/CommissionCharts");
    const { container } = render(<TargetRing achievedPct={42} size={54} />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.maxWidth).toBe("54px");
  });

  it("keeps every grade-mix row on one line (name right, amount left)", async () => {
    const { GradeMix } = await import("@/components/commissions/CommissionCharts");
    const { container } = render(<GradeMix rows={[
      { key: "a", label: "گرید دستهٔ «آسانسور و پروژه‌ای»", commission: 41_800_000, ratePct: 9 },
      { key: "b", label: "گرید برند «پارس‌سهیلیک»", commission: 139_160, ratePct: 7 },
    ]} />);
    const rows = container.querySelectorAll("li");
    expect(rows.length).toBe(2);
    // two-track grid, not a wrapping flex row
    expect(rows[0].className).toContain("grid-cols-[minmax(0,1fr)_auto]");
    // the amount is a single non-wrapping token (second grid track)
    const amount = rows[0].lastElementChild as HTMLElement;
    expect(amount.className).toContain("whitespace-nowrap");
    expect(amount.textContent).toContain("میلیون");
  });

  it("gives the dashboard cards real padding instead of flush content", () => {
    const payload = {
      period: "2026-11", periodLabel: "آذر ۱۴۰۵", previousPeriod: "2026-10", previousPeriodLabel: "آبان ۱۴۰۵",
      role: "general_manager", visitors: [], focusVisitorId: null, focusVisitorName: null,
      summary: {
        sales: 1_000_000, commission: 90_000, baseRatePct: 5, lines: 2, zeroRatedSales: 0,
        trend: [], bySource: [], byProduct: [], byCategory: [],
      },
      targets: {
        amount: 2_000_000, achievedPct: 50, remaining: 1_000_000, achieved: 1_000_000, assigned: true,
        bonusEarned: 0, bonusLabel: null, bonusTiers: [],
      },
      lines: [], shopTargets: [], daily: [],
      board: { rows: [] },
      meta: { visitorsWithTarget: 0, visitorsTotal: 0, currency: "تومان", note: "" },
    } as unknown as DashboardPayload;
    const { container } = render(<CommissionDashboard data={payload} />);
    // the ring + money block is padded, so nothing sits against the card border
    const ringCard = container.querySelector("div.grid.grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\], .grid") as HTMLElement;
    expect(ringCard).toBeTruthy();
    expect(container.querySelector(".p-3")).toBeTruthy();
  });
});
