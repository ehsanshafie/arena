// @vitest-environment jsdom
// The location ⇄ customer linking flow, exercised the way an operator uses it:
// open from the map toolbar, click a point, search an old shop, attach the pin — or create new.
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Map360 } from "@/components/map/Map360";
import { FindOrCreateCustomer } from "@/components/customers/FindOrCreateCustomer";

const mock = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn(), canvas: vi.fn(), role: "general_manager" }));
const errors = vi.hoisted(() => ({ ApiError: class FakeApiError extends Error { constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); } } }));
vi.mock("@/infrastructure/api/client", () => ({ api: { get: mock.get, patch: mock.patch, post: mock.post }, ApiError: errors.ApiError }));
vi.mock("@/lib/store/auth", () => ({ useAuth: (selector: (s: unknown) => unknown) => selector({ user: { id: "gm1", role: mock.role } }) }));
vi.mock("@/components/map/Map360Canvas", () => ({ Map360Canvas: (props: unknown) => { mock.canvas(props); return <div>نقشه آزمایشی</div>; } }));
// MapLibre cannot run in jsdom: a tiny stand-in keeps the picker mountable.
vi.mock("@/lib/maplibre-client", () => {
  class FakeMap {
    constructor() { /* no-op */ }
    on() { /* no-op */ } off() { /* no-op */ } addControl() { /* no-op */ } resize() { /* no-op */ }
    remove() { /* no-op */ } flyTo() { /* no-op */ } getCanvas() { return { style: {} }; }
  }
  class FakeMarker {
    setLngLat() { return this; } addTo() { return this; } remove() { /* no-op */ } on() { /* no-op */ } getElement() { return document.createElement("div"); }
  }
  return { Map: FakeMap, Marker: FakeMarker, setWorkerUrl: () => {} };
});

const located = { id: "c1", name: "فروشگاه الف", category: "فروشگاه", address: "خیابان اول", lat: 32, lng: 51, territoryId: "t1", balance: 0, sales: 50, orderCount: 1, completedVisits: 1, plannedVisits: 0, nextVisit: null };
const unlocated = { id: "c2", name: "فروشگاه بدون نقطه", category: "فروشگاه", address: "خیابان دوم", lat: null, lng: null, territoryId: "t1", balance: 0, sales: 0, orderCount: 0, completedVisits: 0, plannedVisits: 0, nextVisit: null };
const mapData = { scope: "all", range: { timezone: "Asia/Tehran" }, visitors: [{ id: "v1", name: "ویزیتور" }], territories: [{ id: "t1", name: "منطقه شمال", color: "red", polygon: [], sales: 50, customerCount: 2 }], customers: [located, unlocated], tracks: [], routes: [], stops: [], totals: {} };
const liveData = { asOf: "2026-12-04T08:00:00Z", timezone: "Asia/Tehran", visitors: [] };
const candidate = {
  id: "c9", name: "فروشگاه بدون نقطه", category: "فروشگاه", contactPerson: "رضایی", phones: ["09131234567", "03135550000"],
  address: "خیابان دوم", lat: null, lng: null, hasLocation: false, territoryId: "t1", assignedVisitorId: "v1", assignedVisitorName: "ویزیتور",
  status: "active", totalPurchases: 900_000, outstandingBalance: 0, lastVisitAt: null, score: 0.95, reasons: ["phone"], why: "شمارهٔ تماس مشترک: ۰۹۱۳۱۲۳۴۵۶۷",
};

function useApi(overrides: Record<string, unknown> = {}) {
  mock.get.mockImplementation(async (path: string) => {
    if (path in overrides) return { data: overrides[path] };
    if (path === "/map-360/live") return { data: liveData };
    if (path === "/map-360") return { data: mapData };
    if (path === "/customers/match") return { data: { items: [candidate], strong: true } };
    if (path === "/territories") return { data: [] };
    if (path === "/visitors") return { data: [] };
    return { data: {} };
  });
}
const renderWithQuery = (node: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
const renderMap = () => renderWithQuery(<Map360 />);

afterEach(() => { cleanup(); vi.clearAllMocks(); mock.role = "general_manager"; });

it("places a pin on the map, finds the old shop and attaches the location to it", async () => {
  useApi();
  const user = userEvent.setup();
  renderMap();
  await screen.findByText("نقشه آزمایشی");

  await user.click(screen.getByRole("button", { name: "ثبت موقعیت فروشگاه" }));
  await waitFor(() => expect(mock.canvas).toHaveBeenLastCalledWith(expect.objectContaining({ pinMode: true })));

  // the canvas reports the clicked point upward — exactly what a real map click does
  const props = mock.canvas.mock.calls.at(-1)![0] as { onMapClick: (lat: number, lng: number) => void };
  props.onMapClick(32.66, 51.67);
  await waitFor(() => expect(mock.canvas).toHaveBeenLastCalledWith(expect.objectContaining({ pin: { lat: 32.66, lng: 51.67 } })));
  const dialog = await screen.findByRole("dialog");
  await user.type(within(dialog).getByLabelText("جستجو با شمارهٔ تماس"), "09131234567");
  await waitFor(() => expect(mock.get).toHaveBeenCalledWith("/customers/match", expect.objectContaining({ phones: "09131234567" })));
  const candidateButton = await within(dialog).findByRole("button", { name: /فروشگاه بدون نقطه/ });
  await user.click(candidateButton);
  // once a candidate is picked the header asks to confirm attaching to that very record
  expect(await within(dialog).findByText(/به پروندهٔ «فروشگاه بدون نقطه» اضافه کنید/)).toBeTruthy();

  mock.patch.mockResolvedValue({ data: {} });
  const linkButton = within(dialog).getByRole("button", { name: /اتصال به «فروشگاه بدون نقطه»/ }) as HTMLButtonElement;
  expect(linkButton.disabled, "attach button must be enabled once a pin exists").toBe(false);
  await user.click(linkButton);
  await waitFor(() => expect(mock.patch).toHaveBeenCalledWith("/customers/c9", expect.objectContaining({ lat: 32.66, lng: 51.67 })));
  // both numbers already belong to that customer, so no phone rewrite is sent at all
  expect(mock.patch.mock.calls[0][1].phones).toBeUndefined();
});

it("lists shops that exist without a pin and opens the same flow from that list", async () => {
  useApi();
  const user = userEvent.setup();
  renderMap();
  await screen.findByText("نقشه آزمایشی");

  const section = screen.getByText("مشتریان ثبت‌شده بدون موقعیت روی نقشه").closest("section")!;
  await user.click(within(section).getByRole("button", { name: "ثبت موقعیت" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("مشتری را پیدا کن یا ثبت کن")).toBeTruthy();
  expect(within(dialog).getByLabelText("جستجو با شمارهٔ تماس")).toBeTruthy();
  expect(within(dialog).getByLabelText("جستجوی نام فروشگاه")).toBeTruthy();
});

it("creates a brand-new customer when nothing matches, and shows the duplicate warning honestly", async () => {
  useApi();
  mock.get.mockImplementation(async (path: string) => {
    if (path === "/customers/match") return { data: { items: [], strong: false } };
    return { data: path === "/territories" || path === "/visitors" ? [] : {} };
  });
  mock.post.mockRejectedValueOnce(new errors.ApiError(409, "DUPLICATE_PHONE", "مشتری مشابهی با این شماره ثبت شده است: فروشگاه الف"));
  const user = userEvent.setup();
  renderWithQuery(<FindOrCreateCustomer open onClose={() => {}} onCreated={() => {}} intent="location" initialPin={{ lat: 32.66, lng: 51.67 }} />);

  const dialog = await screen.findByRole("dialog");
  const shopName = within(dialog).getByPlaceholderText("مثال: فروشگاه برق رفیعی");
  await user.clear(shopName);
  await user.type(shopName, "فروشگاه تازه");
  const phoneBox = within(dialog).getAllByPlaceholderText("0913…، 0313…").at(-1)!;
  await user.type(phoneBox, "۰۹۱۲ ۳۴۵ ۶۷۸۹");
  await user.type(within(dialog).getByPlaceholderText("اصفهان، خیابان…، پلاک…"), "اصفهان، خیابان تازه، پلاک ۳");

  const createButton = within(dialog).getByRole("button", { name: "ثبت مشتری جدید" }) as HTMLButtonElement;
  await user.click(createButton);
  await waitFor(() => expect(mock.post).toHaveBeenCalled());
  expect(mock.post.mock.calls[0][1]).toMatchObject({ name: "فروشگاه تازه", phones: ["09123456789"], lat: 32.66, lng: 51.67 });
  expect(mock.post.mock.calls[0][1]).toMatchObject({ name: "فروشگاه تازه", phones: ["09123456789"], lat: 32.66, lng: 51.67 });

  const warning = await within(dialog).findByText(/اگر مطمئنید مشتری دیگری است/);
  expect(warning).toBeTruthy();
  const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "ثبت با وجود مشابهت" });
  await user.click(confirm);
  await waitFor(() => expect(mock.post.mock.calls.length).toBe(2));
  expect(mock.post.mock.calls[1][1].bypassDuplicateCheck).toBe(true);
});

it("keeps the flow closed for roles that cannot edit customers", async () => {
  mock.role = "visitor";
  useApi();
  renderMap();
  await screen.findByText("نقشه آزمایشی");
  expect(screen.queryByRole("button", { name: "ثبت موقعیت فروشگاه" })).toBeNull();
  expect(screen.queryByText("مشتریان ثبت‌شده بدون موقعیت روی نقشه")).toBeNull();
});
