// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ManagementDashboard } from "@/components/dashboard/ManagementDashboard";
import type { AuthUser } from "@/lib/store/auth";

const mock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({ api: mock }));
vi.mock("recharts", () => ({ ResponsiveContainer: () => null, AreaChart: () => null, Area: () => null, CartesianGrid: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null }));
afterEach(() => { cleanup(); mock.get.mockReset(); });
const user = { id: "user-gm-01", name: "مدیر نمونه", role: "general_manager" } as AuthUser;
const overview = { timezone: "Asia/Tehran", kpis: { totalVisitors: 1, onlineVisitors: 1, offlineVisitors: 0, todayCompletedVisits: 2, todayPendingVisits: 1, todayMissedVisits: 0, todayOrders: 3, todaySales: 10000, confirmedOrders: 1, pendingApproval: 2, overdueTasks: 1 }, salesByDay: [], visitsByDay: [], orderStatusDist: [], territoryPerformance: [], topVisitors: [], attendanceOverview: { present: 1, late: 0, absent: 0, gpsVerified: 1 }, recentOrders: [], recentCustomers: [], latestActivities: [] };
function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><ManagementDashboard user={user} /></QueryClientProvider>);
}

it("shows actionable scoped metrics and refetches when the manager changes filters", async () => {
  mock.get.mockImplementation(async (path: string, params: { range?: string }) => ({ data: path === "/visitors" ? [{ id: "v1", name: "ویزیتور نمونه" }] : path === "/territories" ? [{ id: "t1", name: "قلمرو نمونه" }] : { ...overview, range: params.range } }));
  const interaction = userEvent.setup(); renderDashboard();
  expect(await screen.findByText("فروش تأییدشده")).toBeTruthy();
  expect(screen.getByText(/بر اساس تاریخ ثبت سفارش و تاریخ برنامه/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /بررسی سفارش‌ها/ }).getAttribute("href")).toBe("/orders?status=pending_approval");
  expect(screen.getByText(/فیلترهای این داشبورد به آن‌ها منتقل نمی‌شود/)).toBeTruthy();
  await interaction.selectOptions(screen.getByLabelText("بازهٔ زمانی"), "7d");
  await interaction.selectOptions(screen.getByLabelText("فیلتر ویزیتور"), "v1");
  await interaction.selectOptions(screen.getByLabelText("فیلتر قلمرو"), "t1");
  await waitFor(() => expect(mock.get).toHaveBeenCalledWith("/dashboard/overview", { range: "7d", visitor_id: "v1", territory_id: "t1" }));
  expect(await screen.findByText("عملکرد ۷ روز اخیر")).toBeTruthy();
  await interaction.click(screen.getByRole("button", { name: "بازنشانی فیلترها" }));
  expect((screen.getByLabelText("بازهٔ زمانی") as HTMLSelectElement).value).toBe("today");
  expect((screen.getByLabelText("فیلتر ویزیتور") as HTMLSelectElement).value).toBe("");
});

it("offers a retry when overview data cannot be loaded", async () => {
  mock.get.mockImplementation(async (path: string) => path === "/dashboard/overview" ? Promise.reject(new Error("network")) : { data: [] });
  renderDashboard();
  expect((await screen.findByRole("alert")).textContent).toContain("دریافت اطلاعات داشبورد ممکن نشد");
  mock.get.mockImplementation(async (path: string) => ({ data: path === "/dashboard/overview" ? overview : [] }));
  await userEvent.click(screen.getByRole("button", { name: "تلاش دوباره" }));
  expect(await screen.findByText("فروش تأییدشده")).toBeTruthy();
});
