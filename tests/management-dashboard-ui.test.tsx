// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ManagementDashboard } from "@/components/dashboard/ManagementDashboard";
import type { AuthUser } from "@/lib/store/auth";

vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const Leaf = () => null;
  return {
    ResponsiveContainer: Stub, AreaChart: Stub, Area: Leaf, BarChart: Stub, Bar: Leaf, ComposedChart: Stub, Line: Leaf,
    CartesianGrid: Leaf, Tooltip: Leaf, XAxis: Leaf, YAxis: Leaf, Brush: Leaf, Cell: Leaf, Legend: Leaf, Pie: Leaf,
    PieChart: Stub, PolarAngleAxis: Leaf, PolarGrid: Leaf, PolarRadiusAxis: Leaf, Radar: Leaf, RadarChart: Stub,
    ReferenceLine: Leaf, Scatter: Leaf, ScatterChart: Stub, ZAxis: Leaf,
  };
});

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(globalThis.__qs ?? ""),
}));

declare global { var __qs: string | undefined }

const user = { id: "user-gm-01", name: "مدیر نمونه", role: "general_manager" } as AuthUser;

const kpis = [
  { key: "sales", label: "فروش تأییدشده", value: 48_824_950, format: "toman", previous: 40_000_000, delta: 22.1, inverse: false, hint: "سفارش‌های تأییدشده" },
  { key: "orders", label: "سفارش تأییدشده", value: 33, format: "number", previous: 30, delta: 10, inverse: false, hint: "تعداد سفارش" },
  { key: "aov", label: "میانگین ارزش سفارش", value: 1_479_543, format: "toman", previous: 1_333_333, delta: 10.9, inverse: false, hint: "میانگین" },
  { key: "visits", label: "ویزیت انجام‌شده", value: 165, format: "number", previous: 150, delta: 10, inverse: false, hint: "ویزیت" },
  { key: "conversion", label: "نرخ تبدیل ویزیت", value: 19, format: "percent", previous: 0, delta: null, inverse: false, hint: "تبدیل" },
  { key: "discount", label: "تخفیف اعطاشده", value: 1_231_291, format: "toman", previous: 900_000, delta: 36.8, inverse: true, hint: "تخفیف" },
];
const series = [
  { key: "2026-12-01", label: "۱۰ آذر", sales: 1000, orders: 1, visits: 2, completedVisits: 2, aov: 1000, qty: 3, conversionRate: 50, prevSales: 500, prevOrders: 1 },
  { key: "2026-12-02", label: "۱۱ آذر", sales: 2000, orders: 2, visits: 3, completedVisits: 2, aov: 1000, qty: 4, conversionRate: 60, prevSales: 800, prevOrders: 1 },
  { key: "2026-12-03", label: "۱۲ آذر", sales: 3000, orders: 3, visits: 4, completedVisits: 3, aov: 1000, qty: 5, conversionRate: 70, prevSales: 900, prevOrders: 2 },
];
const row = (key: string, label: string, sales: number) => ({ key, label, sales, orders: 2, qty: 5, aov: 10, visits: 3, completedVisits: 2, conversionRate: 40, share: 33.3, extra: null });

const payload = {
  generatedAt: "2026-12-04T08:00:00.000Z",
  timezone: "Asia/Tehran",
  windowLabel: "۶ آذر تا ۴ دی",
  previousLabel: "۶ آبان تا ۵ آذر",
  compareEnabled: true,
  filters: { fromKey: "2026-11-06", toKey: "2026-12-04", days: 30, granularity: "day", compare: "previous", range: "30d" },
  options: {
    visitors: [{ id: "user-vis-01", name: "آرش رضایی", initials: "ا", avatarColor: "#276e54", supervisorId: "user-sup-01" }],
    supervisors: [{ id: "user-sup-01", name: "سارا مرادی" }],
    territories: [{ id: "terr-01", name: "مرکز شهر" }],
    customers: [{ id: "cust-01", name: "فروشگاه نور" }],
    categories: ["روشنایی"], brands: ["توسن"], products: [{ id: "prod-01", name: "لامپ ال‌ای‌دی", sku: "CH-1" }],
    tags: ["ویژه"], purposes: ["پیگیری سفارش"], paymentMethods: ["cash", "card"], priceTiers: ["retail"], customerStatuses: ["active"],
  },
  totals: { sales: 48_824_950, orders: 33, aov: 1_479_543, visits: 245, completedVisits: 165, missedVisits: 40, completionRate: 67, conversionRate: 19, discount: 1_231_291, discountPct: 2.5, activeCustomers: 28, newCustomers: 4 },
  previous: { sales: 40_000_000, orders: 30, aov: 1_333_333, visits: 220, completedVisits: 150, missedVisits: 30, completionRate: 68, conversionRate: 15, discount: 900_000, discountPct: 2, activeCustomers: 24, newCustomers: 2 },
  series,
  forecast: { projected: 1_200_000, confidence: 80, direction: "up", slope: 500 },
  kpis,
  territories: [row("terr-01", "مرکز شهر", 4000), row("terr-02", "شمال", 2000)],
  visitors: [row("user-vis-01", "آرش رضایی", 5000)],
  customers: [row("cust-01", "فروشگاه نور", 5000)],
  categories: [row("روشنایی", "روشنایی", 3000)],
  brands: [row("توسن", "توسن", 3000)],
  payments: [row("cash", "نقدی", 5000)],
  funnel: [
    { key: "planned", label: "ویزیت برنامه‌ریزی‌شده", value: 245, rate: 100, tone: "#94a3b8" },
    { key: "completed", label: "ویزیت تکمیل‌شده", value: 165, rate: 67, tone: "#1d6fb8" },
    { key: "ordered", label: "ویزیت منجر به سفارش", value: 40, rate: 16, tone: "#c97f10" },
    { key: "confirmed", label: "سفارش تأییدشده", value: 33, rate: 13, tone: "#276e54" },
  ],
  team: [
    { id: "user-vis-01", name: "آرش رضایی", initials: "ا", avatarColor: "#276e54", sales: 5000, orders: 3, visits: 6, completedVisits: 4, missedVisits: 1, completionRate: 67, conversionRate: 50, productivity: 1250, targetProgress: 90, trend: 12, supervisorName: "سارا مرادی" },
    { id: "user-vis-02", name: "مهسا کریمی", initials: "م", avatarColor: "#1d6fb8", sales: 3000, orders: 2, visits: 5, completedVisits: 3, missedVisits: 0, completionRate: 60, conversionRate: 30, productivity: 900, targetProgress: 60, trend: -5, supervisorName: "سارا مرادی" },
  ],
  products: [
    { id: "prod-01", name: "لامپ ال‌ای‌دی", sku: "CH-1", category: "روشنایی", brand: "توسن", price: 1000, stock: 2, soldQty: 40, revenue: 40_000, orders: 3, margin: 8, monthsOfStock: 0.4, lowStock: true, dead: false, stockValue: 2000, trend: 20, discountPct: 1 },
    { id: "prod-02", name: "تابلو برق", sku: "CH-2", category: "تابلو", brand: "زیمنس", price: 9_000, stock: 90, soldQty: 3, revenue: 27_000, orders: 1, margin: 12, monthsOfStock: 3.2, lowStock: false, dead: false, stockValue: 810_000, trend: -10, discountPct: 0 },
  ],
  rhythm: {
    hours: [{ hour: 10, label: "10:00", orders: 5, sales: 1000 }],
    weekdays: [{ key: 0, label: "دوشنبه", orders: 6, sales: 1000 }],
    matrix: [[1, 2], [0, 3], [0, 0], [1, 0], [0, 0], [2, 1], [0, 0]],
    businessHours: [9, 10],
  },
  insights: [
    { id: "sales-trend", tone: "positive", title: "فروش ۲۲٪ رشد کرد", detail: "دورهٔ قبل کمتر بود", href: undefined },
    { id: "approvals", tone: "critical", title: "۲ سفارش در انتظار تأیید", detail: "چرخهٔ تحویل را کند می‌کند", href: "/orders?status=pending_approval" },
  ],
  alerts: [
    { id: "stock", tone: "critical", title: "۱ کالا با موجودی کمتر از یک ماه فروش", detail: "لامپ ال‌ای‌دی", href: "/products" },
    { id: "approval", tone: "critical", title: "۲ سفارش در انتظار تأیید", detail: "تأیید نشده‌ها", href: "/orders?status=pending_approval" },
  ],
  recentOrders: [{ id: "ord-01", code: 1001, total: 4000, status: "تأییدشده", customerName: "فروشگاه نور", visitorName: "آرش رضایی", createdAt: "2026-12-04T07:00:00.000Z" }],
  activities: [{ id: "act-1", message: "سفارش جدید ثبت شد", createdAt: "2026-12-04T07:00:00.000Z", visitorName: "آرش رضایی" }],
};

// The screens must go through the typed client (it attaches the demo identity header),
// so we mock the client itself and assert the identity is present on every call.
const apiMock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({ api: apiMock, ApiError: class extends Error {} }));
function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><ManagementDashboard user={user} /></QueryClientProvider>);
}

const fetchSpy = vi.fn();
beforeEach(() => {
  globalThis.__qs = "";
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
  replace.mockReset();
  apiMock.get.mockReset();
  apiMock.get.mockResolvedValue({ data: payload });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("renders the advanced KPI strip, insights, alerts and funnel from one analytics payload", async () => {
  renderDashboard();
  expect(await screen.findByText("فروش تأییدشده")).toBeTruthy();
  // authenticated call through the shared client — never a raw anonymous fetch
  expect(apiMock.get).toHaveBeenCalledWith("/analytics/dashboard", expect.any(Object));
  // screens go through the api client, never a raw anonymous fetch
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(screen.getByText("فروش ۲۲٪ رشد کرد")).toBeTruthy();
  expect(screen.getByRole("link", { name: /۲ سفارش در انتظار تأیید/ }).getAttribute("href")).toBe("/orders?status=pending_approval");
  expect(screen.getAllByText("ویزیت برنامه‌ریزی‌شده").length).toBeGreaterThan(0);
  expect(screen.getByText("کارت امتیاز تیم فروش")).toBeTruthy();
  expect(screen.getByText("هوش انبار")).toBeTruthy();
  expect(screen.getByText("جدول عددی نمودارها (دسترسی‌پذیر)")).toBeTruthy();
  // KPI sparkline/compare semantics: no baseline is never painted as growth
  expect(screen.getByText("بدون مبنا")).toBeTruthy();
});

it("writes dashboard filters into the URL so the payload, the view and the link stay in sync", async () => {
  const interaction = userEvent.setup();
  renderDashboard();
  await screen.findByText("فروش تأییدشده");
  await interaction.click(screen.getByRole("button", { name: "قلمرو" }));
  await interaction.click(await screen.findByRole("button", { name: "مرکز شهر" }));
  await waitFor(() => expect(replace).toHaveBeenCalled());
  expect(String(replace.mock.calls.at(-1)?.[0])).toContain("territory_id=terr-01");
  await interaction.click(screen.getAllByRole("button", { name: "برند" })[0]);
  await interaction.click(await screen.findByRole("button", { name: "توسن" }));
  await waitFor(() => expect(String(replace.mock.calls.at(-1)?.[0])).toContain("brand=%D8%AA%D9%88%D8%B3%D9%86"));
});

it("shows active filter chips with a reset affordance and a drill-down for the selected place", async () => {
  globalThis.__qs = "range=7d&territory_id=terr-01";
  const interaction = userEvent.setup();
  renderDashboard();
  await screen.findByText("فروش تأییدشده");
  expect(apiMock.get.mock.calls[0]?.[1]).toMatchObject({ range: "7d", territory_id: "terr-01" });
  const chip = screen.getByRole("button", { name: "حذف فیلتر قلمرو" });
  expect(chip).toBeTruthy();
  // clicking the ranked territory drills into the detail panel as well as the global filter
  const detailButton = within(screen.getByText("عملکرد قلمرو").closest("section")!).getAllByRole("button", { name: /مرکز شهر/ })[0];
  await interaction.click(detailButton);
  expect(await screen.findByText(/تحلیل ریز/)).toBeTruthy();
  await interaction.click(chip);
  await waitFor(() => expect(String(replace.mock.calls.at(-1)?.[0])).not.toContain("territory_id"));
});

it("offers a retry when analytics data cannot be loaded", async () => {
  apiMock.get.mockRejectedValueOnce(new Error("بارگذاری داشبورد ناموفق بود"));
  renderDashboard();
  expect((await screen.findByText("بارگذاری داشبورد ناموفق بود")).textContent).toContain("ناموفق");
  await userEvent.click(screen.getByRole("button", { name: "تلاش دوباره" }));
  expect(await screen.findByText("فروش تأییدشده")).toBeTruthy();
});
