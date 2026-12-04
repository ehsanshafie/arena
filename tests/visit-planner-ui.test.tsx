// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";
import { VisitPlanner } from "@/components/visit-planner/VisitPlanner";
import type { AuthUser } from "@/lib/store/auth";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({ api: mocks, ApiError: class ApiError extends Error { status = 422; } }));
vi.mock("next/dynamic", () => ({ default: () => () => <div>نقشه تست</div> }));
const user = { id: "user-vis-01", role: "visitor", name: "ویزیتور نمونه" } as AuthUser;
const data = { visitor: { id: user.id, name: user.name }, policy: { mode: "all", territoryIds: [], customerIds: [] }, timezone: "Asia/Tehran", customers: [{ id: "c1", name: "مشتری الف", address: "اصفهان", category: "فروشگاه", inside: true, lat: 32, lng: 51 }, { id: "c2", name: "مشتری ب", address: "خیابان دیگر", category: "فروشگاه", inside: false, lat: null, lng: null }], events: [] };
function renderPage() { const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); return render(<QueryClientProvider client={client}><ToastProvider><VisitPlanner user={user} /></ToastProvider></QueryClientProvider>); }
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("visit planner interface", () => {
  it("selects inside and outside customers, reorders, and saves the day with times", async () => {
    mocks.get.mockResolvedValue({ data }); mocks.post.mockResolvedValue({ data: {} });
    const click = userEvent.setup(); renderPage();
    await click.click(await screen.findByRole("button", { name: /مشتری الف/ }));
    await click.click(screen.getByRole("button", { name: /مشتری ب/ }));
    expect(screen.getAllByText("خارج از محدوده").length).toBeGreaterThan(1);
    await click.click(screen.getByRole("button", { name: "انتقال مشتری ب به بالا" }));
    await click.click(screen.getByRole("button", { name: "ثبت ویزیت‌ها و مسیر روز" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/visit-planner", expect.objectContaining({ visitorId: user.id, requestId: expect.stringMatching(/^plan-/), stops: [expect.objectContaining({ customerId: "c2", time: "09:00" }), expect.objectContaining({ customerId: "c1", time: "09:45" })] })));
    expect(await screen.findByText("هنوز مقصدی انتخاب نشده است.")).toBeTruthy();
  });
  it("filters permitted customers, opens map and selects the next week", async () => {
    mocks.get.mockResolvedValue({ data });
    const click = userEvent.setup(); renderPage();
    await screen.findByText(/مشتری مجاز برای/);
    await click.selectOptions(screen.getByLabelText("محدودهٔ مشتری"), "outside");
    expect(screen.queryByRole("button", { name: /مشتری الف/ })).toBeNull();
    expect(screen.getByRole("button", { name: /مشتری ب/ })).toBeTruthy();
    await click.click(screen.getByRole("button", { name: "انتخاب روی نقشه" }));
    expect(screen.getByText("نقشه تست")).toBeTruthy();
    await click.click(screen.getByRole("button", { name: "شنبهٔ هفتهٔ آینده" }));
    expect(screen.getByRole("heading", { name: /رویدادهای/ })).toBeTruthy();
  });
});

it("locks the exact submitted plan after an uncertain network error and reuses the request key", async () => {
  mocks.get.mockResolvedValue({ data });
  mocks.post.mockRejectedValueOnce(new Error("ارتباط قطع شد")).mockResolvedValueOnce({ data: {} });
  const click = userEvent.setup(); renderPage();
  await click.click(await screen.findByRole("button", { name: /مشتری الف/ }));
  await click.click(screen.getByRole("button", { name: "ثبت ویزیت‌ها و مسیر روز" }));
  expect(await screen.findByText(/نتیجهٔ ثبت مشخص نیست/)).toBeTruthy();
  expect((screen.getByRole("button", { name: /مشتری ب/ }) as HTMLButtonElement).disabled).toBe(true);
  await click.click(screen.getByRole("button", { name: "تلاش دوباره با همین برنامه" }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
  expect(mocks.post.mock.calls[0][1].requestId).toBe(mocks.post.mock.calls[1][1].requestId);
  expect(mocks.post.mock.calls[0][1].stops).toEqual(mocks.post.mock.calls[1][1].stops);
});

it("allows a manager to assign a selected customer to a visitor", async () => {
  const manager = { id: "user-gm-01", role: "general_manager", name: "مدیر" } as AuthUser;
  mocks.get.mockImplementation(async (path: string) => ({ data: path === "/visitors" ? [{ id: user.id, name: user.name, supervisorId: "user-sup-01" }] : path === "/customers" ? data.customers : path === "/territories" ? [{ id: "t1", name: "منطقهٔ شمال" }] : data }));
  mocks.patch.mockResolvedValue({ data: {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const click = userEvent.setup();
  render(<QueryClientProvider client={client}><ToastProvider><VisitPlanner user={manager} /></ToastProvider></QueryClientProvider>);
  await screen.findByRole("option", { name: user.name });
  await click.selectOptions(screen.getByLabelText("برنامهٔ کدام ویزیتور؟"), user.id);
  await click.click(await screen.findByRole("button", { name: "مدیریت دسترسی" }));
  await click.click(screen.getByRole("radio", { name: "قلمروها و مشتریان انتخابی" }));
  await click.click(await screen.findByRole("checkbox", { name: /مشتری الف/ }));
  await click.click(screen.getByRole("button", { name: "ذخیرهٔ دسترسی" }));
  await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith(`/visitors/${user.id}/planning-access`, { mode: "selected", territoryIds: [], customerIds: ["c1"] }));
});

it("edits an existing visit from its calendar event", async () => {
  const { tehranDateKey } = await import("@/lib/attendance");
  const at = new Date().toISOString();
  mocks.get.mockResolvedValue({ data: { ...data, events: [{ id: "event-1", visitId: "v1", date: tehranDateKey(new Date(at)), at, type: "visit", status: "planned", purpose: "بازدید روزانه", orderId: null, title: "مشتری الف", detail: "بازدید روزانه", href: "/visits/v1" }] } });
  mocks.patch.mockResolvedValue({ data: {} });
  const click = userEvent.setup(); renderPage();
  await click.click(await screen.findByRole("button", { name: "تغییر زمان یا لغو" }));
  // the time editor is Persian-digit and 24-hour now; typing Latin digits still works
  const time = screen.getByLabelText(/ساعت به وقت/);
  await click.clear(time);
  await click.type(time, "11:30");
  await click.click(screen.getByRole("button", { name: "ذخیرهٔ زمان و هدف" }));
  await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/visit-planner/visits/v1", expect.objectContaining({ action: "reschedule", time: "11:30", expectedPlannedAt: at, requestId: expect.stringMatching(/^edit-/) })));
});
