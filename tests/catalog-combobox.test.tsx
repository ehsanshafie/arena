// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CatalogCombobox } from "@/components/customers/CatalogCombobox";
import type { CatalogEntity } from "@/lib/types";

const brands: CatalogEntity[] = [
  { id: "b1", kind: "brand", name: "پارس‌سهیلیک", norm: "پارسسهیلیک", aliases: [], usageCount: 14, category: "روشنایی", productId: null, source: "seed", demo: true, createdBy: null, createdAt: "", updatedAt: "" },
  { id: "b2", kind: "brand", name: "فیلوکس", norm: "فیلوکس", aliases: [], usageCount: 6, category: "روشنایی", productId: null, source: "seed", demo: true, createdBy: null, createdAt: "", updatedAt: "" },
];

const post = vi.fn();
vi.mock("@/infrastructure/api/client", () => ({
  api: {
    get: vi.fn(async () => ({ data: { items: brands, exact: false, query: "" } })),
    post: (...args: unknown[]) => post(...args),
  },
}));

const renderWithClient = (element: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
};

afterEach(() => { cleanup(); post.mockReset(); });

describe("CatalogCombobox", () => {
  it("suggests known brands as soon as the visitor types", async () => {
    const onChange = vi.fn();
    renderWithClient(<CatalogCombobox kind="brand" value={null} onChange={onChange} label="برند" />);
    const input = screen.getByLabelText("برند");
    await userEvent.type(input, "پارس سهیلیک");
    const options = await screen.findAllByRole("option");
    expect(options.length).toBeGreaterThan(0);
    expect(screen.getByText("پارس‌سهیلیک")).toBeTruthy();
  });

  it("picks a suggestion instead of creating a duplicate", async () => {
    const onChange = vi.fn();
    renderWithClient(<CatalogCombobox kind="brand" value={null} onChange={onChange} label="برند" />);
    const input = screen.getByLabelText("برند");
    await userEvent.type(input, "پارس");
    await userEvent.click((await screen.findAllByRole("option"))[0]);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: "b1", name: "پارس‌سهیلیک" }));
    expect(post).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByDisplayValue("پارس‌سهیلیک")).toBeTruthy());
  });

  it("creates a genuinely new brand and reports it back", async () => {
    post.mockResolvedValue({ data: { entity: { ...brands[1], id: "b3", name: "ویتابل", norm: "ویتابل", usageCount: 0 }, created: true } });
    const onChange = vi.fn();
    renderWithClient(<CatalogCombobox kind="brand" value={null} onChange={onChange} label="برند" />);
    await userEvent.type(screen.getByLabelText("برند"), "ویتابل");
    const createOption = await screen.findByRole("option", { name: /ثبت برند جدید/ });
    await userEvent.click(createOption);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/catalog", expect.objectContaining({ kind: "brand", name: "ویتابل" })));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: "b3" })));
  });

  it("supports keyboard-only selection", async () => {
    const onChange = vi.fn();
    renderWithClient(<CatalogCombobox kind="brand" value={null} onChange={onChange} label="برند" />);
    const input = screen.getByLabelText("برند");
    await userEvent.type(input, "پارس");
    await screen.findAllByRole("option");
    await userEvent.keyboard("{Enter}"); // accepts the top suggestion
    expect(onChange).toHaveBeenCalled();
  });

  it("shows the selected brand and can clear it", async () => {
    const onChange = vi.fn();
    renderWithClient(<CatalogCombobox kind="brand" value="b1" valueLabel="پارس‌سهیلیک" onChange={onChange} label="برند" />);
    expect(screen.getByDisplayValue("پارس‌سهیلیک")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "پاک‌کردن برند" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
