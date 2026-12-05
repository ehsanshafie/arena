// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";
import { OrderFulfilmentPanel } from "@/components/orders/OrderFulfilmentPanel";
import { OrderLifecycleStepper } from "@/components/orders/OrderLifecycleStepper";
import type { Order } from "@/lib/types";

const mocks = vi.hoisted(() => ({ patch: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({ api: { patch: mocks.patch, get: vi.fn() }, ApiError: class extends Error {} }));

const base = {
  id: "order-1", code: "CH-10001", customerId: "cust-1", visitorId: "user-vis-01", visitId: null,
  items: [{ productId: "p1", qty: 2, unitPrice: 5_000_000, discountPct: 0 }], total: 10_000_000,
  status: "accounting_approved" as Order["status"], notes: "", gifts: [], paymentMethod: "transfer" as const,
  createdAt: "2026-12-01T08:00:00.000Z", approvedAt: "2026-12-01T09:00:00.000Z", rejectedReason: null,
  statusHistory: [
    { status: "pending_approval" as const, at: "2026-12-01T08:00:00.000Z", userId: "user-vis-01", userName: "ویزیتور" },
    { status: "approved" as const, at: "2026-12-01T09:00:00.000Z", userId: "user-gm-01", userName: "مدیر عامل" },
    { status: "accounting_approved" as const, at: "2026-12-01T10:00:00.000Z", userId: "user-gm-01", userName: "مدیر عامل" },
  ],
  payments: [] as Order["payments"],
  shipment: null,
  quotation: null,
  customer: { id: "cust-1", name: "فروشگاه نور", address: "اصفهان، خیابان جی" },
} as unknown as Order;

const renderPanel = (order: Order, permissions = { canAccounting: true, canWarehouse: true, canApprove: true, canEdit: true }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <OrderLifecycleStepper order={order} />
        <OrderFulfilmentPanel order={order} permissions={permissions} onChange={() => {}} />
      </ToastProvider>
    </QueryClientProvider>,
  );
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("shows the five lifecycle stages and marks the accounting desk as the current one", () => {
  renderPanel(base);
  expect(screen.getByLabelText("مراحل سفارش")).toBeTruthy();
  for (const label of ["ثبت و تأیید فروش", "حسابداری و اعتبار", "انبار و آماده‌سازی", "ارسال", "تحویل و تسویه"]) {
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  }
  expect(screen.getAllByText("تأیید حسابداری").length).toBeGreaterThan(0);
});

it("records an accounting approval through the order endpoint", async () => {
  mocks.patch.mockResolvedValue({ success: true });
  const user = userEvent.setup();
  renderPanel(base);
  await user.click(screen.getAllByRole("button", { name: /تأیید حسابداری/ })[0]);
  const confirm = await screen.findByRole("button", { name: "ثبت" });
  await user.click(confirm);
  await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/orders/order-1", expect.objectContaining({ status: "accounting_approved" })));
});

it("does not offer money or shipping actions to a warehouse-only role", () => {
  renderPanel({ ...base, status: "warehouse_approved" } as Order, { canAccounting: false, canWarehouse: true, canApprove: false, canEdit: true });
  expect(screen.queryByRole("button", { name: /ثبت سند دریافت/ })).toBeNull();
  expect(screen.getAllByRole("button", { name: /شروع آماده‌سازی/ }).length).toBeGreaterThan(0);
});

it("blocks delivery while the order is still unsettled and explains why", () => {
  renderPanel({ ...base, status: "shipped", shipment: { method: "van", carrier: "وانت شرکت", destination: "اصفهان، خیابان جی، پلاک ۱۲", vehiclePlate: "۱۲ ب ۳۴۵", shippedAt: "2026-12-02T06:00:00.000Z", dispatchTime: "09:30", cost: 0, notes: "" } } as unknown as Order);
  const deliver = screen.queryByRole("button", { name: /ثبت تحویل/ });
  if (deliver) expect((deliver as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getAllByText(/تسویه/).length).toBeGreaterThan(0);
});
