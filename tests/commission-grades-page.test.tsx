// @vitest-environment jsdom
// ─── «گرید کالا» must be its own, findable page ───
// The manager could not find where to set a product / category / brand grade: it only lived
// inside a tab of /commissions. These tests pin the dedicated route, its three scopes and the
// fact that creating a grade posts the right payload.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as rtlRender, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const post = vi.fn(async () => ({ data: {} }));
const policy = {
  maxRatePct: 60,
  compensation: [],
  options: {
    products: [{ id: "p1", name: "کلید مینیاتوری ۱۶ آمپر", brand: "پارس‌سهیلیک", category: "کلید و پریز" }],
    brands: ["پارس‌سهیلیک", "زیمنس"],
    categories: ["کلید و پریز", "آسانسور"],
    visitors: [{ id: "user-vis-01", name: "رضا احمدی" }],
  },
  grades: [
    { id: "g1", scope: "category", target: "آسانسور", ratePct: 9, visitorIds: [], priority: 0, active: true, note: "", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", startsAt: null, endsAt: null },
    { id: "g2", scope: "product", target: "p1", ratePct: 0, visitorIds: [], priority: 0, active: true, note: "بدون پورسانت", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", startsAt: null, endsAt: null },
  ],
};

vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async () => ({ data: policy })),
    post: (...args: unknown[]) => post(...(args as [])),
  },
}));
vi.mock("@/lib/use-access", () => ({ useAccess: () => ({ canEdit: () => true, canView: () => true, level: () => "edit", canManage: true }) }));

import { CommissionGradesPage } from "@/app/(app)/commission-grades/page";

afterEach(() => { cleanup(); post.mockClear(); });

const renderPage = () => rtlRender(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <CommissionGradesPage />
  </QueryClientProvider>,
);

describe("dedicated «گرید کالا» page", () => {
  it("explains the three scopes and shows the registered grades", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: /گرید کالا/ })).toBeTruthy();
    expect(screen.getAllByText("گرید کالا").length).toBeGreaterThan(0);
    expect(screen.getByText("گرید برند")).toBeTruthy();
    expect(screen.getByText("گرید دسته‌بندی")).toBeTruthy();
    expect(screen.getByText("نرخ پایه")).toBeTruthy();
    // the seeded category grade is listed with its rate
    expect(await screen.findByText("آسانسور")).toBeTruthy();
    expect(screen.getByText("۹٪")).toBeTruthy();
    // the zero-rate product grade keeps its explicit «no commission» badge
    expect(screen.getAllByText("بدون پورسانت").length).toBeGreaterThan(0);
  });

  it("creates a brand grade for a specific brand", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /گرید جدید/ }));
    // scope = brand, target = زیمنس, rate = 7
    fireEvent.click(screen.getByRole("radio", { name: "برند" }));
    fireEvent.change(screen.getByLabelText("برند"), { target: { value: "زیمنس" } });
    fireEvent.change(screen.getByLabelText(/درصد پورسانت/), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /ذخیرهٔ گرید/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    const [, body] = post.mock.calls.at(-1)! as unknown as [string, { grade: { scope: string; target: string; ratePct: number } }];
    expect(body.grade).toMatchObject({ scope: "brand", target: "زیمنس", ratePct: 7 });

  });

  it("creates a category grade", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /گرید جدید/ }));
    fireEvent.click(screen.getByRole("radio", { name: "دسته‌بندی" }));
    fireEvent.change(screen.getByLabelText("دسته‌بندی"), { target: { value: "کلید و پریز" } });
    fireEvent.change(screen.getByLabelText(/درصد پورسانت/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /ذخیرهٔ گرید/ }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect((post.mock.calls.at(-1)! as unknown as [string, { grade: { scope: string } }])[1].grade.scope).toBe("category");
  });
});
