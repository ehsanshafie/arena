import { describe, expect, it, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { GET as matchGet } from "@/app/api/v1/customers/match/route";
import { GET as listGet, POST as createPost } from "@/app/api/v1/customers/route";
import { PATCH as patchCustomer } from "@/app/api/v1/customers/[id]/route";
import { isValidPhone, matchCustomers, newPhonesFor, normalizePhone, parsePhones, type CustomerMatchInput } from "@/lib/customer-match";

const request = (path: string, user?: string, method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost/api/v1${path}`, {
    method,
    headers: { ...(user ? { "x-demo-user-id": user } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const base = (id: string, overrides: Partial<CustomerMatchInput> = {}): CustomerMatchInput => ({
  id, name: "فروشگاه برق رفیعی", phones: ["09131234567"], address: "اصفهان، خیابان آتشگاه، پلاک ۱۲",
  lat: null, lng: null, contactPerson: "رفیعی", category: "خرده‌فروشی", status: "active",
  assignedVisitorId: "user-vis-01", totalPurchases: 1_000_000, outstandingBalance: 0, lastVisitAt: null,
  ...overrides,
});

describe("customer identity matching", () => {
  it("normalises phone numbers across Persian digits, separators and country codes", () => {
    expect(normalizePhone("۰۹۱۳ ۱۲۳ ۴۵۶۷")).toBe("09131234567");
    expect(normalizePhone("+989131234567")).toBe("09131234567");
    expect(normalizePhone("00989131234567")).toBe("09131234567");
    expect(normalizePhone("989131234567")).toBe("09131234567");
    expect(normalizePhone("9131234567")).toBe("09131234567");
    expect(isValidPhone("۰۹۱۳-۱۲۳-۴۵۶۷")).toBe(true);
    expect(isValidPhone("12345")).toBe(false);
  });

  it("splits a phone box without breaking numbers apart on spaces", () => {
    expect(parsePhones("۰۹۱۳ ۱۲۳ ۴۵۶۷").phones).toEqual(["09131234567"]);
    expect(parsePhones("09131234567، 03135550000").phones).toEqual(["09131234567", "03135550000"]);
    expect(parsePhones("+98 913 123 4567 / 031-3555-0000").phones).toEqual(["09131234567", "03135550000"]);
    expect(parsePhones("09131234567 12345").phones).toEqual(["09131234567"]);
    expect(parsePhones("09131234567 12345").invalid).toEqual(["12345"]);
  });

  it("finds an old customer by any of several phone numbers, before name and pin evidence", () => {
    const shop = base("c1", { phones: ["03135550000", "09131234567"] });
    const [top] = matchCustomers({ phones: ["۰۹۱۳ ۱۲۳ ۴۵۶۷"] }, [shop]);
    expect(top.customer.id).toBe("c1");
    expect(top.reasons).toContain("phone");
    expect(top.score).toBeGreaterThanOrEqual(0.9);
  });

  it("tolerates spelling variants, typos and spacing in shop names", () => {
    const shop = base("c2", { name: "فروشگاه پارس سهیلیک" });
    expect(matchCustomers({ name: "پارس سهیلیک" }, [shop])[0]?.customer.id).toBe("c2");
    expect(matchCustomers({ name: "پارس‌سهیلیک" }, [shop])[0]?.customer.id).toBe("c2");
    expect(matchCustomers({ name: "پارس سهیلیك" }, [shop])[0]?.customer.id).toBe("c2"); // Arabic kaf
    expect(matchCustomers({ name: "فروشگاه پارس سهیلیك" }, [shop])[0]?.score).toBeGreaterThan(0.6);
  });

  it("recognises a shop at the same pin and ignores unrelated ones", () => {
    const here = base("c3", { lat: 32.6546, lng: 51.668 });
    const far = base("c4", { name: "جای دیگر", lat: 35.7, lng: 51.4 });
    const near = matchCustomers({ lat: 32.6547, lng: 51.6681 }, [here, far]);
    expect(near.map(m => m.customer.id)).toEqual(["c3"]);
    expect(near[0].reasons).toContain("nearby");
    expect(matchCustomers({ name: "فروشگاه کاملاً بی‌ربط" }, [here, far])).toEqual([]);
  });

  it("never suggests the customer being edited, and reports only unseen phones", () => {
    const shop = base("c5", { phones: ["03135550000"] });
    expect(matchCustomers({ phones: ["03135550000"], excludeId: "c5" }, [shop])).toEqual([]);
    expect(newPhonesFor(shop as unknown as CustomerMatchInput, ["03135550000", "09120000000", "123"])).toEqual(["09120000000"]);
  });
});

describe("customer location linking API", () => {
  beforeEach(() => { demoStore.reset?.(); });

  it("requires authentication and searches name / phone / pin", async () => {
    expect((await matchGet(request("/customers/match?q=فروشگاه"))).status).toBe(401);
    const target = demoStore.data.customers.find(customer => customer.phones.length > 0)!;
    const byPhone = await matchGet(request(`/customers/match?phones=${target.phones[0]}`, "user-gm-01"));
    expect(byPhone.status).toBe(200);
    const phoneBody = (await byPhone.json()).data;
    expect(phoneBody.items.some((row: { id: string }) => row.id === target.id)).toBe(true);
    expect(phoneBody.strong).toBe(true);

    const byName = await matchGet(request(`/customers/match?q=${encodeURIComponent(target.name)}`, "user-gm-01"));
    expect((await byName.json()).data.items.some((row: { id: string }) => row.id === target.id)).toBe(true);

    const nothing = await matchGet(request("/customers/match", "user-gm-01"));
    expect((await nothing.json()).data.items).toEqual([]);
  });

  it("finds a customer by phone through the list endpoint too", async () => {
    const target = demoStore.data.customers.find(customer => customer.phones.length > 0)!;
    const digits = target.phones[0];
    const response = await listGet(request(`/customers?q=${encodeURIComponent(digits)}&per_page=200`, "user-gm-01"));
    const rows = (await response.json()).data as Array<{ id: string }>;
    expect(rows.some(row => row.id === target.id)).toBe(true);
  });

  it("attaches a pin and new phones to an existing customer, normalising and logging it", async () => {
    const target = demoStore.data.customers.find(customer => customer.lat == null && customer.phones.length > 0)!;
    const response = await patchCustomer(request(`/customers/${target.id}`, "user-gm-01", "PATCH", {
      lat: 32.66, lng: 51.67, phones: ["۰۹۱۲ ۰۰۰ ۱۱۱۱", ...target.phones],
    }), ctx(target.id));
    expect(response.status).toBe(200);
    const updated = demoStore.data.customers.find(customer => customer.id === target.id)!;
    expect(updated.lat).toBe(32.66);
    expect(updated.lng).toBe(51.67);
    expect(updated.phones).toContain("09120001111");
    expect(new Set(updated.phones).size).toBe(updated.phones.length);
    expect(demoStore.data.activities.some(activity => activity.type === "customer.location" && activity.customerId === target.id)).toBe(true);
  });

  it("rejects a half-written coordinate and an invalid phone", async () => {
    const target = demoStore.data.customers[0];
    expect((await patchCustomer(request(`/customers/${target.id}`, "user-gm-01", "PATCH", { lat: 32.6 }), ctx(target.id))).status).toBe(422);
    expect((await patchCustomer(request(`/customers/${target.id}`, "user-gm-01", "PATCH", { phones: ["12345"] }), ctx(target.id))).status).toBe(422);
  });

  it("blocks stealing another customer's phone unless the operator explicitly overrides", async () => {
    const [owner, other] = demoStore.data.customers.filter(customer => customer.phones.length > 0).slice(0, 2);
    const blocked = await patchCustomer(request(`/customers/${other.id}`, "user-gm-01", "PATCH", { phones: [owner.phones[0]] }), ctx(other.id));
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe("DUPLICATE_PHONE");
    const allowed = await patchCustomer(request(`/customers/${other.id}`, "user-gm-01", "PATCH", { phones: [...other.phones, owner.phones[0]], bypassDuplicateCheck: true }), ctx(other.id));
    expect(allowed.status).toBe(200);
  });

  it("creates a new customer from Persian digits and reverse-detects its duplicate", async () => {
    const name = `فروشگاه آزمایشی ${Date.now()}`;
    const created = await createPost(request("/customers", "user-gm-01", "POST", {
      name, category: "خرده‌فروشی", contactPerson: "آزمون",
      phones: ["۰۹۱۲ ۳۴۵ ۶۷۸۹"], address: "اصفهان، خیابان آزمایش، پلاک ۱", lat: 32.65, lng: 51.67,
    }));
    expect(created.status).toBe(201);
    const customer = (await created.json()).data as { id: string; phones: string[] };
    expect(customer.phones).toEqual(["09123456789"]);
    const duplicate = await createPost(request("/customers", "user-gm-01", "POST", {
      name: `${name} دوم`, category: "خرده‌فروشی", contactPerson: "آزمون",
      phones: ["+989123456789"], address: "اصفهان، خیابان آزمایش، پلاک ۲",
    }));
    expect(duplicate.status).toBe(409);
    const body = await duplicate.json();
    expect(body.error.code).toBe("DUPLICATE_PHONE");
    expect(body.error.details.existingId).toBe(customer.id);
  });

  it("keeps visitors out of location editing while letting them read matches they own", async () => {
    const own = demoStore.data.customers.find(customer => customer.assignedVisitorId === "user-vis-01")!;
    expect((await patchCustomer(request(`/customers/${own.id}`, "user-vis-01", "PATCH", { lat: 32.6, lng: 51.6 }), ctx(own.id))).status).toBe(403);
    const matches = await matchGet(request(`/customers/match?q=${encodeURIComponent(own.name)}`, "user-vis-01"));
    expect(matches.status).toBe(200);
    const ids = ((await matches.json()).data.items as Array<{ id: string }>).map(row => row.id);
    expect(ids).toContain(own.id);
  });
});
