// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VisitorCustomerProfile } from "@/components/customers/VisitorCustomerProfile";
import type { Customer, Order, Task, Visit } from "@/lib/types";
vi.mock("@/components/customers/CustomFieldsCard", () => ({ CustomFieldsCard: () => null }));
vi.mock("@/components/customers/MarketBasketCard", () => ({ MarketBasketCard: () => null }));
afterEach(cleanup);

it("shows customer balances, recent activity and only the visitor's open follow-ups", async () => {
  const user = userEvent.setup();
  const customer = {
    id: "c1", name: "فروشگاه نمونه", category: "خرده", contactPerson: "رضا", status: "active", phones: ["03112345678"], address: "اصفهان", outstandingBalance: 1000, creditLimit: 10000, notes: ["توافق قبلی"],
    orders: [{ id: "o1", code: "CH-1", total: 15000, createdAt: "2026-12-01T12:00:00Z", status: "pending_approval" } as Order],
    visits: [{ id: "v1", customerId: "c1", visitorId: "u1", status: "in_progress", plannedAt: "2026-12-04T12:00:00Z", purpose: "بازدید", orderId: null } as Visit],
    tasks: [{ id: "t1", visitorId: "u1", title: "پیگیری خودم", dueDate: "2026-12-07T12:00:00Z", status: "open" } as Task, { id: "t2", visitorId: "u2", title: "پیگیری شخص دیگر", dueDate: "2026-12-07T12:00:00Z", status: "open" } as Task],
  } as Customer & { orders: Order[]; visits: Visit[]; tasks: Task[] };
  const save = vi.fn();
  render(<VisitorCustomerProfile customer={customer} visitorId="u1" note="یادداشت جدید" onNoteChange={() => {}} onSaveNote={save} saving={false} />);
  expect(screen.getByText("مانده‌حساب نمایشی")).toBeTruthy();
  expect(screen.getByText("پیگیری خودم")).toBeTruthy();
  expect(screen.queryByText("پیگیری شخص دیگر")).toBeNull();
  expect(screen.getByText(/CH-1/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "سفارش جدید" }).getAttribute("href")).toContain("visit=v1");
  await user.click(screen.getByRole("button", { name: "ثبت یادداشت" }));
  expect(save).toHaveBeenCalledOnce();
});
