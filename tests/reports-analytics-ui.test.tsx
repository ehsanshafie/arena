// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ReportsPage from "@/app/(app)/reports/page";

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
let queryString = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(queryString),
}));

const row = (key: string, label: string, sales: number, extra: Partial<Record<string, unknown>> = {}) => ({
  key, label, sales, orders: 4, qty: 12, aov: 2500, visits: 6, completedVisits: 4, conversionRate: 50, share: 40, extra: null, ...extra,
});
const matrixRow = (key: string, label: string, total: number, cells: Record<string, number>) => ({ key, label, total, cells });

const payload = {
  generatedAt: "2026-12-04T08:00:00.000Z",
  windowLabel: "۶ آذر تا ۴ دی",
  previousLabel: "۶ آبان تا ۵ آذر",
  filters: { fromKey: "2026-11-06", toKey: "2026-12-04", days: 30, granularity: "day", compare: "previous", range: "30d" },
  options: {
    visitors: [{ id: "user-vis-01", name: "آرش رضایی" }], supervisors: [], territories: [{ id: "terr-01", name: "مرکز شهر" }],
    customers: [{ id: "cust-01", name: "فروشگاه نور" }], categories: ["روشنایی"], brands: ["توسن"],
    products: [{ id: "prod-01", name: "لامپ ال‌ای‌دی" }], tags: ["ویژه"], purposes: ["پیگیری سفارش"],
    paymentMethods: ["cash", "card"], priceTiers: ["retail"], customerStatuses: ["active"],
  },
  totals: { sales: 48_824_950, orders: 33, aov: 1_479_543, visits: 245, completedVisits: 165, missedVisits: 40, completionRate: 67, conversionRate: 19, discount: 1_231_291, discountPct: 2.5, activeCustomers: 28, newCustomers: 4, qty: 380 },
  previous: { sales: 40_000_000, orders: 30, aov: 1_333_333, visits: 220, completedVisits: 150, missedVisits: 30, completionRate: 68, conversionRate: 15, discount: 900_000, discountPct: 2, activeCustomers: 24, newCustomers: 2, qty: 300 },
  series: [
    { key: "2026-12-01", label: "۱۰ آذر", sales: 1000, orders: 1, visits: 2, completedVisits: 2, aov: 1000, qty: 3, conversionRate: 50, prevSales: 500, prevOrders: 1 },
    { key: "2026-12-02", label: "۱۱ آذر", sales: 2000, orders: 2, visits: 3, completedVisits: 2, aov: 1000, qty: 4, conversionRate: 60, prevSales: 800, prevOrders: 1 },
  ],
  forecast: { projected: 1_200_000, confidence: 74, direction: "up", slope: 400, history: [] },
  breakdown: [row("user-vis-01", "آرش رضایی", 30_000), row("user-vis-02", "مهسا کریمی", 18_000)],
  matrix: {
    rows: [matrixRow("terr-01", "مرکز شهر", 30_000, { approved: 20_000, delivered: 10_000 })],
    columns: [{ key: "approved", label: "approved" }, { key: "delivered", label: "delivered" }],
  },
  team: [
    { id: "user-vis-01", name: "آرش رضایی", initials: "ا", avatarColor: "#276e54", sales: 30_000, orders: 4, aov: 7500, visits: 6, completedVisits: 4, missedVisits: 1, completionRate: 67, conversionRate: 50, productivity: 3000, targetProgress: 90, trend: 12, daysActive: 12, newCustomers: 2 },
  ],
  customers: [
    { id: "cust-01", name: "فروشگاه نور", category: "روشنایی", territoryName: "مرکز شهر", status: "active", priceTier: "retail", orders: 4, sales: 30_000, aov: 7500, daysSinceOrder: 3, visits: 6, outstandingBalance: 5_000, creditUsagePct: 85, health: "excellent", trend: 20, tags: ["ویژه"] },
    { id: "cust-02", name: "برق شهر", category: "تابلو", territoryName: "شمال", status: "active", priceTier: "wholesale", orders: 0, sales: 0, aov: 0, daysSinceOrder: 70, visits: 2, outstandingBalance: 0, creditUsagePct: 0, health: "dormant", trend: -100, tags: [] },
  ],
  products: [
    { id: "prod-01", name: "لامپ ال‌ای‌دی", sku: "CH-1", category: "روشنایی", brand: "توسن", price: 1000, stock: 2, soldQty: 40, revenue: 40_000, orders: 3, margin: 8, monthsOfStock: 0.4, lowStock: true, dead: false, stockValue: 2000, trend: 20, discountPct: 1 },
  ],
  territories: [row("terr-01", "مرکز شهر", 30_000)],
  categories: [row("روشنایی", "روشنایی", 30_000)],
  brands: [row("توسن", "توسن", 30_000)],
  purposes: [row("پیگیری سفارش", "پیگیری سفارش", 0, { visits: 6 })],
  payments: [row("cash", "نقدی", 30_000), row("card", "کارت‌خوان", 18_000)],
  rhythm: {
    hours: [{ label: "10:00", orders: 5, sales: 1000 }],
    weekdays: [{ label: "دوشنبه", orders: 6, sales: 1000 }],
    matrix: [[1, 2], [0, 3], [0, 0], [1, 0], [0, 0], [2, 1], [0, 0]],
    businessHours: [9, 10],
  },
  insights: [{ id: "sales", tone: "positive", title: "فروش ۲۲٪ رشد کرد", detail: "رشد پایدار" }],
  retention: { newCustomers: 4, returningCustomers: 9, newSales: 12_000, returningSales: 36_000, repeatRate: 55 },
  pareto: { products: 3, revenueShare: 80 },
  weekdayBest: { label: "دوشنبه", sales: 30_000 },
  hourBest: { label: "10:00", orders: 5 },
};

const fetchMock = vi.fn();
function renderReports() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><ReportsPage /></QueryClientProvider>);
}

beforeEach(() => {
  queryString = "";
  replace.mockReset();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true, data: payload }) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("renders the report overview with retention, pareto and forecast from the shared analytics contract", async () => {
  renderReports();
  expect(await screen.findByText("فروش خالص")).toBeTruthy();
  expect(fetchMock.mock.calls[0][0]).toContain("/api/v1/analytics/reports?");
  expect(screen.getByText("نرخ نگهداشت و تکرار خرید")).toBeTruthy();
  expect(screen.getByText(/پیش‌بینی بازهٔ بعد/)).toBeTruthy();
  expect(screen.getByText("بینش‌های تحلیلی")).toBeTruthy();
  expect(screen.getByText("غارتو: تمرکز درآمد")).toBeTruthy();
  // the payment mix chart always reflects the payment breakdown of the active filters
  expect(screen.getAllByText("روش پرداخت").length).toBeGreaterThan(0);
  expect(screen.getAllByText("نقدی").length).toBeGreaterThan(0);
});

it("switches to the pivot tab, requests the chosen dimension and keeps it in the query", async () => {
  renderReports();
  await screen.findByText("فروش خالص");
  await userEvent.click(screen.getByRole("tab", { name: /جدول محوری/ }));
  const pivotTab = screen.getByRole("tabpanel", { hidden: false });
  await userEvent.click(within(pivotTab).getByRole("button", { name: "برند" }));
  await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("dimension=brand"));
  expect(await screen.findByText(/جدول کامل برند/)).toBeTruthy();
  expect(window.location.search).toContain("dimension=brand");
  expect(screen.getByText("تمرکز برند")).toBeTruthy();
});

it("opens the customer intelligence tab with RFM scatter, credit risk and the sortable table", async () => {
  renderReports();
  await screen.findByText("فروش خالص");
  await userEvent.click(screen.getByRole("tab", { name: /هوش مشتری/ }));
  expect(await screen.findByText("ارزش در برابر تازگی خرید")).toBeTruthy();
  expect(screen.getByText("مشتریان پرخطر")).toBeTruthy();
  expect(screen.getByText("جدول هوش مشتری")).toBeTruthy();
  expect(screen.getAllByText("برق شهر").length).toBeGreaterThan(0);
});

it("opens the product intelligence tab and flags stock risk", async () => {
  renderReports();
  await screen.findByText("فروش خالص");
  await userEvent.click(screen.getByRole("tab", { name: /هوش کالا/ }));
  expect(await screen.findByText("ریسک موجودی")).toBeTruthy();
  expect(screen.getByText("جدول هوش کالا")).toBeTruthy();
  expect(screen.getAllByText("لامپ ال‌ای‌دی").length).toBeGreaterThan(0);
});

it("opens the two-dimensional matrix tab with translated column headers", async () => {
  renderReports();
  await screen.findByText("فروش خالص");
  await userEvent.click(screen.getByRole("tab", { name: /ماتریس دوبعدی/ }));
  expect(await screen.findByText("ماتریس دوبعدی فروش")).toBeTruthy();
  expect(screen.getAllByText("تأییدشده").length).toBeGreaterThan(0);
  expect(screen.getByText("سهم هر ستون")).toBeTruthy();
});

it("uses the tab from the URL and survives a failed request with a retry", async () => {
  queryString = "tab=team";
  fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: { message: "گزارش در دسترس نیست" } }) });
  renderReports();
  expect(await screen.findByText("گزارش در دسترس نیست")).toBeTruthy();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true, data: payload }) });
  await userEvent.click(screen.getByRole("button", { name: "تلاش دوباره" }));
  expect(await screen.findByText("مقایسهٔ شاخص‌های تیم")).toBeTruthy();
});
