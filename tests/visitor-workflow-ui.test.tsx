// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";
import VisitDetailPage from "@/app/(app)/visits/[id]/page";

const apiMock = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({ api: apiMock }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "visit-test" }) }));
vi.mock("@/components/visits/VisitFormFillModal", () => ({ VisitFormFillModal: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const visit = {
  id: "visit-test", visitorId: "user-vis-01", customerId: "cust-1", plannedAt: "2026-12-04T09:30:00Z",
  status: "in_progress", purpose: "بازدید روزانه", result: null, notes: "", followUpRequired: false,
  customer: { id: "cust-1", name: "فروشگاه نمونه", phones: ["03112345678"], address: "اصفهان", outstandingBalance: 0 },
  visitor: { name: "ویزیتور نمونه" }, order: null,
};

describe("visitor visit screen", () => {
  it("preserves customer and visit in the order link and requires a follow-up date", async () => {
    apiMock.get.mockResolvedValue({ data: visit });
    apiMock.patch.mockResolvedValue({ data: { ...visit, status: "completed" } });
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><ToastProvider><VisitDetailPage /></ToastProvider></QueryClientProvider>);
    const link = await screen.findByRole("link", { name: "ثبت سفارش برای این ویزیت" });
    expect(link.getAttribute("href")).toContain("customer=cust-1&visit=visit-test&visitor=user-vis-01");
    const finish = screen.getByRole("button", { name: "ثبت نتیجه و پایان ویزیت" }) as HTMLButtonElement;
    expect(finish.disabled).toBe(true);
    await user.selectOptions(screen.getByLabelText(/نتیجهٔ مراجعه/), "نیاز به پیگیری");
    await user.click(screen.getByLabelText("این مشتری نیاز به پیگیری دارد"));
    expect(finish.disabled).toBe(true);
    // the follow-up date is picked from the Jalali calendar (no Gregorian input anymore)
    await user.click(screen.getByRole("button", { name: /تاریخ پیگیری/ }));
    const dialog = screen.getByRole("dialog", { name: /تقویم تاریخ پیگیری/ });
    await user.click(within(dialog).getByRole("button", { name: /۲۹ آذر ۱۴۰۵/ }));
    await user.type(screen.getByLabelText(/یادداشت/), "تماس مجدد");
    expect(finish.disabled).toBe(false);
    await user.click(finish);
    await waitFor(() => expect(apiMock.patch).toHaveBeenCalledWith("/visits/visit-test", expect.objectContaining({ status: "completed", result: "نیاز به پیگیری", notes: "تماس مجدد", followUpRequired: true, followUpDueAt: expect.any(String) })));
  });
});
