// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";
import NewOrderPage from "@/app/(app)/orders/new/page";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("customer=cust-1&visit=visit-1"), useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/infrastructure/api/client", () => ({ api: { get: mocks.get, post: mocks.post }, ApiError: class ApiError extends Error {} }));
vi.mock("@/lib/store/auth", () => ({ useAuth: () => ({ user: { id: "user-vis-01", role: "visitor", name: "ویزیتور" } }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("prefills the visitor and visit when ordering from a visit", async () => {
  mocks.get.mockImplementation(async (path: string) => {
    const data: Record<string, unknown[]> = {
      "/products": [{ id: "p1", name: "لامپ نمونه", sku: "SKU-1", brand: "نمونه", category: "روشنایی", unit: "عدد", price: 1000, stock: 5 }],
      "/customers": [{ id: "cust-1", name: "مشتری نمونه", creditLimit: 100000, outstandingBalance: 0, priceTier: "retail", territoryId: "terr-1" }],
      "/visitors": [{ id: "user-vis-01", name: "ویزیتور" }],
      "/visits": [{ id: "visit-1", visitorId: "user-vis-01", orderId: null, status: "in_progress", plannedAt: "2026-12-04T10:00:00Z" }],
      "/promotions": [],
    };
    return { data: data[path] ?? [] };
  });
  mocks.post.mockResolvedValue({ data: { id: "order-new" } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(<QueryClientProvider client={client}><ToastProvider><NewOrderPage /></ToastProvider></QueryClientProvider>);
  await user.click(await screen.findByRole("button", { name: /لامپ نمونه/ }));
  await waitFor(() => expect((screen.getByLabelText("ویزیتور ثبت‌کننده") as HTMLSelectElement).value).toBe("user-vis-01"));
  const submit = screen.getByRole("button", { name: /ثبت و ارسال برای تأیید/ }) as HTMLButtonElement;
  await waitFor(() => expect(submit.disabled).toBe(false));
  await user.click(submit);
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/orders", expect.objectContaining({ customerId: "cust-1", visitorId: "user-vis-01", visitId: "visit-1", items: [expect.objectContaining({ productId: "p1", qty: 1 })] })));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/orders/order-new"));
});

it("keeps the cart on a rejected order and allows a corrected quantity", async () => {
  mocks.get.mockImplementation(async (path: string) => ({ data: ({
    "/products": [{ id: "p1", name: "لامپ نمونه", sku: "SKU-1", brand: "نمونه", category: "روشنایی", unit: "عدد", price: 1000, stock: 5 }],
    "/customers": [{ id: "cust-1", name: "مشتری نمونه", creditLimit: 100000, outstandingBalance: 0, priceTier: "retail" }],
    "/visitors": [{ id: "user-vis-01", name: "ویزیتور" }],
    "/visits": [{ id: "visit-1", visitorId: "user-vis-01", orderId: null, status: "in_progress", plannedAt: "2026-12-04T10:00:00Z" }],
    "/promotions": [],
  } as Record<string, unknown[]>)[path] ?? [] }));
  mocks.post.mockRejectedValue(new Error("موجودی به‌روزرسانی شد"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(<QueryClientProvider client={client}><ToastProvider><NewOrderPage /></ToastProvider></QueryClientProvider>);
  await user.click(await screen.findByRole("button", { name: /لامپ نمونه/ }));
  const quantity = screen.getByRole("textbox", { name: "تعداد لامپ نمونه" }) as HTMLInputElement;
  await user.clear(quantity);
  await user.type(quantity, "۳");
  await user.tab();
  expect(quantity.value).toBe("3");
  const submit = screen.getByRole("button", { name: /ثبت و ارسال برای تأیید/ }) as HTMLButtonElement;
  await waitFor(() => expect(submit.disabled).toBe(false));
  await user.click(submit);
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/orders", expect.objectContaining({ items: [expect.objectContaining({ qty: 3 })] })));
  expect(await screen.findByText(/سفارش ثبت نشد/)).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "تعداد لامپ نمونه" })).toBeTruthy();
});

it("blocks checkout when a promotional gift and paid items exceed combined stock", async () => {
  mocks.get.mockImplementation(async (path: string) => ({ data: ({
    "/products": [{ id: "p1", name: "لامپ نمونه", sku: "SKU-1", brand: "نمونه", category: "روشنایی", unit: "عدد", price: 1000, stock: 1 }],
    "/customers": [{ id: "cust-1", name: "مشتری نمونه", creditLimit: 100000, outstandingBalance: 0, priceTier: "retail" }],
    "/visitors": [{ id: "user-vis-01", name: "ویزیتور" }],
    "/visits": [{ id: "visit-1", visitorId: "user-vis-01", orderId: null, status: "in_progress", plannedAt: "2026-12-04T10:00:00Z" }],
    "/promotions": [{ id: "promo-1", name: "هدیه لامپ", kind: "buy_x_get_y", active: true, priority: 1, startsAt: null, endsAt: null, productId: "p1", buyQty: 1, giftProductId: "p1", giftQty: 1, usageCount: 0, customerUsageCount: 0 }],
  } as Record<string, unknown[]>)[path] ?? [] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(<QueryClientProvider client={client}><ToastProvider><NewOrderPage /></ToastProvider></QueryClientProvider>);
  await user.click(await screen.findByRole("button", { name: /لامپ نمونه/ }));
  expect(await screen.findByText(/موجودی کافی برای هدیه و کالا وجود ندارد/)).toBeTruthy();
  expect((screen.getByRole("button", { name: /ثبت و ارسال برای تأیید/ }) as HTMLButtonElement).disabled).toBe(true);
});
