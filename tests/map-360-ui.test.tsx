// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Map360 } from "@/components/map/Map360";

const mock = vi.hoisted(() => ({ get: vi.fn(), canvas: vi.fn(), role: "visitor" }));
vi.mock("@/infrastructure/api/client", () => ({ api: { get: mock.get } }));
vi.mock("@/lib/store/auth", () => ({ useAuth: (selector: (s: unknown) => unknown) => selector({ user: { id: "v1", role: mock.role } }) }));
vi.mock("@/components/map/Map360Canvas", () => ({ Map360Canvas: (props: unknown) => { mock.canvas(props); return <div>نقشه آزمایشی</div>; } }));
const data = { scope: "self", range: { timezone: "Asia/Tehran" }, visitors: [{ id: "v1", name: "ویزیتور" }], territories: [{ id: "t1", name: "منطقه شمال", color: "red", polygon: [], sales: 50, customerCount: 2 }], customers: [
  { id: "c1", name: "فروشگاه الف", category: "فروشگاه", address: "خیابان اول", lat: 32, lng: 51, territoryId: "t1", balance: 20, sales: 50, orderCount: 1, completedVisits: 1, plannedVisits: 0, nextVisit: null },
  { id: "c2", name: "فروشگاه ب", category: "فروشگاه", address: "خیابان دوم", lat: null, lng: null, territoryId: "t1", balance: 0, sales: 0, orderCount: 0, completedVisits: 0, plannedVisits: 1, nextVisit: null },
], tracks: [], routes: [], stops: [], totals: {} };
const liveData = { asOf: "2026-12-04T08:00:00Z", timezone: "Asia/Tehran", visitors: [{ id: "v1", name: "ویزیتور نمونه", initials: "و", status: "moving", routePoints: [[51,32],[52,33]], lastSample: null, activeVisits: [{ id: "visit1", customerName: "فروشگاه الف", startedAt: "2026-12-04T07:00:00Z" }] }] };
function useMockData(scope = "self") { mock.get.mockImplementation(async (path: string) => ({ data: path === "/map-360/live" ? liveData : { ...data, scope } })); }
function renderMap() { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Map360 /></QueryClientProvider>); }
afterEach(() => { cleanup(); vi.clearAllMocks(); mock.role = "visitor"; });

it("filters customers and configures heat layers without hiding the unlocated list", async () => {
  useMockData(); const user = userEvent.setup(); renderMap();
  await screen.findByText("نقشه آزمایشی");
  expect(screen.getAllByText(/بدون مختصات/).length).toBeGreaterThan(0);
  await user.click(screen.getByRole("button", { name: "فیلترها" }));
  expect(screen.queryByLabelText("ویزیتور")).toBeNull();
  await user.selectOptions(screen.getByLabelText("وضعیت مشتری"), "unvisited");
  expect(screen.queryByRole("button", { name: /فروشگاه الف/ })).toBeNull();
  expect(screen.getByRole("button", { name: /فروشگاه ب/ })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "لایه‌ها" }));
  await user.selectOptions(screen.getByLabelText("معیار نقشه حرارتی"), "sales");
  await user.click(screen.getByRole("checkbox", { name: "نقشه حرارتی" }));
  await waitFor(() => expect(mock.canvas).toHaveBeenLastCalledWith(expect.objectContaining({ metric: "sales", layers: expect.objectContaining({ heat: true }), customers: [expect.objectContaining({ id: "c2" })] })));
  await user.click(screen.getByRole("button", { name: "بستن پنل" }));
  await user.click(screen.getByRole("button", { name: /فروشگاه ب/ }));
  expect(screen.getByRole("link", { name: "پرونده مشتری" }).getAttribute("href")).toBe("/customers/c2");
});

it("exposes visitor selector to manager and lets users choose future period", async () => {
  mock.role = "general_manager"; useMockData("all"); const user = userEvent.setup(); renderMap();
  await screen.findByText("نقشه آزمایشی"); await user.click(screen.getByRole("button", { name: "فیلترها" }));
  const panel = screen.getByRole("region", { name: "فیلترهای نقشه" });
  expect(within(panel).getByLabelText("ویزیتور")).toBeTruthy();
  await user.click(within(panel).getByRole("button", { name: "۷ روز آینده" }));
  await waitFor(() => expect(mock.get.mock.calls.length).toBeGreaterThan(1));
  expect(mock.get.mock.calls.at(-1)?.[1].from < mock.get.mock.calls.at(-1)?.[1].to).toBe(true);
});

it("shows recorded ongoing visits and controls a clearly simulated map layer", async () => {
  useMockData(); const user = userEvent.setup(); renderMap();
  await screen.findByRole("button", { name: /ویزیتور نمونه/ });
  await user.click(screen.getByRole("button", { name: "مکث شبیه‌سازی" }));
  expect(screen.getByRole("button", { name: "شروع شبیه‌سازی" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /ویزیتور نمونه/ }));
  expect(screen.getByText("ویزیت‌های ثبت‌شده در حال انجام")).toBeTruthy();
  expect(screen.getByRole("link", { name: /فروشگاه الف/ }).getAttribute("href")).toBe("/visits/visit1");
  expect(mock.canvas).toHaveBeenLastCalledWith(expect.objectContaining({ selectedLive: "v1", liveMarkers: [expect.objectContaining({ id: "v1", source: "simulation", activeCount: 1 })] }));
});
