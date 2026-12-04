// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AccessLevelsManager } from "@/components/settings/AccessLevelsManager";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { LevelSelector } from "@/components/access/LevelMatrix";
import { defaultAccessControlState, roleBaseline, type AccessControlState, type AccessLevel } from "@/lib/access-control";
import { useAuth, type AuthUser } from "@/lib/store/auth";
import { useAccessStore } from "@/lib/store/access";
import { ToastProvider } from "@/components/ui";

const mock = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn() }));
vi.mock("@/infrastructure/api/client", () => ({ api: mock }));

const state: AccessControlState = defaultAccessControlState();
const gm: AuthUser = { id: "user-gm-01", name: "کاظم نادری", role: "general_manager", title: "مدیر عامل", phone: "09131110001", avatarColor: "#276e54", initials: "کن" };

const payload = {
  scope: "full", canManage: true, state,
  modules: [], featureKeys: [], roles: ["sales_supervisor", "visitor"],
  actor: { id: gm.id, name: gm.name },
  self: roleBaseline("general_manager"),
  people: [
    { id: "user-sup-01", name: "امیرحسین کریمی", role: "sales_supervisor", title: "سرپرست فروش", phone: "09131110011", initials: "اک", avatarColor: "#1d6fb8", supervisorId: "user-gm-01", supervisorName: "کاظم نادری", overrideCount: 0, status: "online" },
    { id: "user-vis-01", name: "رضا احمدی", role: "visitor", title: "ویزیتور فروش", phone: "09132220001", initials: "را", avatarColor: "#c97f10", supervisorId: "user-sup-01", supervisorName: "امیرحسین کریمی", overrideCount: 2, status: "moving" },
  ],
};

function renderManager() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider><AccessLevelsManager /></ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ user: gm, isDemo: true });
  useAccessStore.setState({ levels: roleBaseline("general_manager"), loaded: true, canManage: true });
  mock.get.mockResolvedValue({ data: payload });
  mock.patch.mockResolvedValue({ data: { ok: true } });
  mock.post.mockResolvedValue({ data: { ok: true } });
});
afterEach(cleanup);

describe("access levels manager", () => {
  it("lists both configurable roles with their scope summaries", async () => {
    renderManager();
    expect(await screen.findByText("پیش‌فرض نقش‌ها")).toBeTruthy();
    expect(screen.getByText("کنترل دسترسی سه‌سطحی — اعمال هم‌زمان در منو، صفحه‌ها و API")).toBeTruthy();
    expect(screen.getAllByText(/سرپرست فروش/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ویزیتور/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/قابلیت/).length).toBeGreaterThan(0);
  });

  it("changes a visitor feature to «بدون دسترسی» and saves the role baseline", async () => {
    const interaction = userEvent.setup();
    renderManager();
    await screen.findByText("پیش‌فرض نقش‌ها");
    // switch to the visitor column
    const visitorCard = screen.getByRole("button", { name: /^ویزیتور \(/ });
    await interaction.click(visitorCard);

    const ordersRow = await screen.findByText("سفارشات");
    const row = ordersRow.closest("li")!;
    await interaction.click(within(row).getByRole("button", { name: /بدون دسترسی/ }));

    expect(await screen.findByText(/تغییر ذخیره‌نشده برای/)).toBeTruthy();
    await interaction.click(screen.getByRole("button", { name: /بازبینی تغییرات/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/تغییرات زیر برای/)).toBeTruthy();
    await interaction.click(within(dialog).getByRole("button", { name: /تأیید و ذخیره/ }));

    await waitFor(() => expect(mock.patch).toHaveBeenCalled());
    const [, body] = mock.patch.mock.calls[0];
    expect(body.scope).toBe("role");
    expect(body.role).toBe("visitor");
    expect((body.levels as Record<string, AccessLevel>).orders).toBe("none");
  });

  it("edits a single user's override from the people tab", async () => {
    const interaction = userEvent.setup();
    renderManager();
    await interaction.click(await screen.findByRole("button", { name: /دسترسی هر کاربر/ }));
    await interaction.click(await screen.findByRole("button", { name: /رضا احمدی/ }));
    expect(await screen.findByText(/بازنویسی اختصاصی/)).toBeTruthy();
    const ledger = await screen.findByText("مانده‌حساب و سقف اعتبار");
    const row = ledger.closest("li")!;
    await interaction.click(within(row).getByRole("button", { name: /مانده‌حساب و سقف اعتبار — فقط نمایش/ }));
    await interaction.click(screen.getByRole("button", { name: /ذخیره دسترسی کاربر/ }));
    await waitFor(() => expect(mock.post).toHaveBeenCalled());
    const [, body] = mock.post.mock.calls[0];
    expect(body).toMatchObject({ scope: "user", userId: "user-vis-01", action: "set" });
    expect((body.levels as Record<string, AccessLevel>).customer_ledger).toBe("view");
  });

  it("shows a read-only guard notice to a non-manager", async () => {
    mock.get.mockResolvedValue({ data: { ...payload, canManage: false } });
    useAuth.setState({ user: { ...gm, id: "user-sup-01", role: "sales_supervisor" }, isDemo: true });
    renderManager();
    expect(await screen.findByText(/فقط مدیر عامل می‌تواند سطح دسترسی‌ها را تغییر دهد/)).toBeTruthy();
  });
});

describe("level selector", () => {
  it("renders three states and reports the chosen one", async () => {
    const onChange = vi.fn();
    const interaction = userEvent.setup();
    render(<LevelSelector value="view" label="سفارشات" onChange={onChange} />);
    expect(screen.getByRole("button", { name: /سفارشات — فقط نمایش/ }).getAttribute("aria-pressed")).toBe("true");
    await interaction.click(screen.getByRole("button", { name: /سفارشات — نمایش و ویرایش/ }));
    expect(onChange).toHaveBeenCalledWith("edit");
    await interaction.click(screen.getByRole("button", { name: /سفارشات — بدون دسترسی/ }));
    expect(onChange).toHaveBeenCalledWith("none");
  });
});

function renderWithQuery(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe("read-only notice", () => {
  it("explains the frozen section for view-only features", () => {
    mock.get.mockResolvedValue({ data: { ...payload, self: { ...roleBaseline("sales_supervisor"), orders: "view" }, canManage: false } });
    useAccessStore.setState({ levels: { ...roleBaseline("sales_supervisor"), orders: "view" }, loaded: true, canManage: false });
    renderWithQuery(<ReadOnlyNotice feature="orders" />);
    expect(screen.getByRole("status").textContent).toContain("دسترسی فقط نمایش");
    expect(screen.getByRole("status").textContent).toContain("سفارشات");
  });

  it("stays silent when the feature is editable", () => {
    const editable = { ...roleBaseline("sales_supervisor"), orders: "edit" as const };
    mock.get.mockResolvedValue({ data: { ...payload, self: editable, canManage: false } });
    useAccessStore.setState({ levels: editable, loaded: true, canManage: false });
    const { container } = renderWithQuery(<ReadOnlyNotice feature="orders" />);
    expect(container.textContent).toBe("");
  });
});
