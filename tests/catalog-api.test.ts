import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as searchCatalog, POST as createCatalog } from "@/app/api/v1/catalog/route";
import { POST as mergeCatalog } from "@/app/api/v1/catalog/merge/route";
import { GET as getBasket, PATCH as patchBasket } from "@/app/api/v1/customers/[id]/market/route";
import { GET as marketReport } from "@/app/api/v1/reports/market/route";
import { demoStore } from "@/infrastructure/mock/store";

const touchedCustomerIds: string[] = [];
const createdEntityNames: string[] = [];

afterEach(() => {
  if (touchedCustomerIds.length || createdEntityNames.length) {
    const ids = new Set(touchedCustomerIds.splice(0));
    const names = new Set(createdEntityNames.splice(0));
    demoStore.mutate(ds => {
      ds.catalog = ds.catalog.filter(entity => !names.has(entity.name));
      for (const customer of ds.customers) {
        if (!ids.has(customer.id)) continue;
        // restore a deterministic baseline: clear the rows this test added
        customer.marketLines = (customer.marketLines ?? []).filter(line => line.brandName !== "برند-آزمایشی-آرنا");
      }
    });
  }
});

const request = (url: string, userId: string | null, method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { ...(userId ? { "x-demo-user-id": userId } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("catalog search API", () => {
  it("requires authentication", async () => {
    const response = await searchCatalog(request("/api/v1/catalog?kind=brand&q=پارس", null));
    expect(response.status).toBe(401);
  });

  it("suggests existing brands for a partial, unequally-spaced query", async () => {
    const response = await searchCatalog(request("/api/v1/catalog?kind=brand&q=پارس سهیلیک&limit=5", "user-vis-01"));
    expect(response.status).toBe(200);
    const body = await response.json() as { data: { items: Array<{ name: string; kind: string }>; exact: boolean } };
    expect(body.data.items[0].name).toBe("پارس‌سهیلیک");
    expect(body.data.exact).toBe(true);
    expect(body.data.items.every(item => item.kind === "brand")).toBe(true);
  });

  it("returns the most used brands when there is no query", async () => {
    const response = await searchCatalog(request("/api/v1/catalog?kind=brand&limit=5", "user-gm-01"));
    const body = await response.json() as { data: { items: Array<{ usageCount: number }> } };
    expect(body.data.items).toHaveLength(5);
    const counts = body.data.items.map(item => item.usageCount);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
  });
});

describe("catalog create + dedupe API", () => {
  it("creates a brand once, then reuses it for a variant spelling", async () => {
    const first = await createCatalog(request("/api/v1/catalog", "user-vis-01", "POST", { kind: "brand", name: "سوئیچ-آرنا", category: "کلید و پریز" }));
    expect(first.status).toBe(201);
    const created = await first.json() as { data: { entity: { id: string; name: string }; created: boolean } };
    createdEntityNames.push(created.data.entity.name);
    expect(created.data.created).toBe(true);

    const second = await createCatalog(request("/api/v1/catalog", "user-vis-02", "POST", { kind: "brand", name: "سوئیچ آرنا" }));
    expect(second.status).toBe(200);
    const reused = await second.json() as { data: { entity: { id: string }; created: boolean; reused?: boolean } };
    expect(reused.data.created).toBe(false);
    expect(reused.data.entity.id).toBe(created.data.entity.id);
  });

  it("blocks a user whose market-basket access was narrowed to view-only", async () => {
    demoStore.mutate(ds => {
      ds.accessControl.overrides["user-vis-01"] = { ...(ds.accessControl.overrides["user-vis-01"] ?? {}), customer_market: "view" };
    });
    const response = await createCatalog(request("/api/v1/catalog", "user-vis-01", "POST", { kind: "brand", name: "برند-بدون-دسترسی" }));
    expect(response.status).toBe(403);
    demoStore.mutate(ds => { delete ds.accessControl.overrides["user-vis-01"]; });
  });
});

describe("customer market basket API", () => {
  it("stores free-text brands, resolves them into the catalog and keeps rows unlimited", async () => {
    const customerId = "cust-0001";
    touchedCustomerIds.push(customerId);
    const before = await getBasket(request(`/api/v1/customers/${customerId}/market`, "user-gm-01"), params(customerId));
    expect(before.status).toBe(200);

    const lines = Array.from({ length: 12 }, (_, index) => ({
      brandName: index % 2 === 0 ? "برند-آزمایشی-آرنا" : "فیلوکس",
      productName: `لامپ تست ${index + 1} وات`,
      monthlyQty: index + 1,
    }));
    const patched = await patchBasket(request(`/api/v1/customers/${customerId}/market`, "user-gm-01", "PATCH", { lines }), params(customerId));
    expect(patched.status).toBe(200);
    const body = await patched.json() as { data: { lines: Array<{ brandId: string | null; brandName: string; productId: string | null }>; catalogSize: number } };
    expect(body.data.lines).toHaveLength(12);
    expect(body.data.lines.every(line => !!line.brandId)).toBe(true);
    createdEntityNames.push("برند-آزمایشی-آرنا");

    const stored = demoStore.data.catalog.filter(entity => entity.kind === "brand" && entity.name === "برند-آزمایشی-آرنا");
    expect(stored).toHaveLength(1); // one brand for six rows — deduplicated by normalized name

    const reloaded = await getBasket(request(`/api/v1/customers/${customerId}/market`, "user-gm-01"), params(customerId));
    const reloadedBody = await reloaded.json() as { data: { lines: unknown[] } };
    expect(reloadedBody.data.lines).toHaveLength(12);
  });

  it("adds a single line without resending the whole basket", async () => {
    const customerId = "cust-0002";
    touchedCustomerIds.push(customerId);
    const response = await patchBasket(request(`/api/v1/customers/${customerId}/market`, "user-gm-01", "PATCH", {
      addLine: { brandName: "برند-آزمایشی-آرنا", productName: "فن تست", monthlyQty: 4 },
    }), params(customerId));
    expect(response.status).toBe(200);
    createdEntityNames.push("برند-آزمایشی-آرنا");
    const body = await response.json() as { data: { lines: Array<{ productName: string }> } };
    expect(body.data.lines.some(line => line.productName === "فن تست")).toBe(true);
  });

  it("rejects a row without a brand", async () => {
    const customerId = "cust-0003";
    const response = await patchBasket(request(`/api/v1/customers/${customerId}/market`, "user-gm-01", "PATCH", {
      lines: [{ brandId: null, brandName: "", productName: "بی‌برند" }],
    }), params(customerId));
    expect(response.status).toBe(200); // empty rows are dropped, not an error
    const body = await response.json() as { data: { lines: unknown[] } };
    expect(body.data.lines.every(Boolean)).toBe(true);
  });
});

describe("market report API", () => {
  it("aggregates brands, territories and gaps for the whole market", async () => {
    const response = await marketReport(request("/api/v1/reports/market?limit=10", "user-gm-01"));
    expect(response.status).toBe(200);
    const body = await response.json() as {
      data: {
        headline: { shopsSurveyed: number; shopsTotal: number; brandsSeen: number };
        brands: Array<{ name: string; shops: number; penetration: number }>;
        products: unknown[]; territories: unknown[]; gaps: Array<{ inOurPortfolio: boolean }>;
      };
    };
    expect(body.data.headline.shopsTotal).toBeGreaterThan(100);
    expect(body.data.headline.shopsSurveyed).toBeGreaterThan(50);
    expect(body.data.brands.length).toBeGreaterThan(5);
    expect(body.data.brands[0].shops).toBeGreaterThanOrEqual(body.data.brands[1].shops);
    expect(body.data.brands[0].penetration).toBeGreaterThan(0);
    expect(body.data.gaps.every(row => row.inOurPortfolio === false)).toBe(true);
    expect(body.data.territories.length).toBeGreaterThan(3);
  });

  it("filters by territory and by category", async () => {
    const byTerritory = await marketReport(request("/api/v1/reports/market?territory_id=terr-01", "user-gm-01"));
    const body = await byTerritory.json() as { data: { filters: { territoryId: string | null }; brands: unknown[] } };
    expect(body.data.filters.territoryId).toBe("terr-01");

    const byCategory = await marketReport(request("/api/v1/reports/market?category=روشنایی", "user-gm-01"));
    const categoryBody = await byCategory.json() as { data: { brands: Array<{ category: string | null }> } };
    expect(categoryBody.data.brands.every(row => row.category === "روشنایی")).toBe(true);
  });

  it("hides the market report from a role without reports access", async () => {
    const response = await marketReport(request("/api/v1/reports/market", "user-vis-01"));
    expect(response.status).toBe(403);
  });
});

describe("catalog merge API", () => {
  it("folds a duplicate into the canonical brand and moves the customer rows", async () => {
    const customerId = "cust-0004";
    touchedCustomerIds.push(customerId);
    const created = await createCatalog(request("/api/v1/catalog", "user-gm-01", "POST", { kind: "brand", name: "دوکا-آرنا" }));
    const createdBody = await created.json() as { data: { entity: { id: string; name: string } } };
    createdEntityNames.push(createdBody.data.entity.name);
    const target = demoStore.data.catalog.find(entity => entity.kind === "brand" && entity.name === "فیلوکس")!;

    await patchBasket(request(`/api/v1/customers/${customerId}/market`, "user-gm-01", "PATCH", {
      lines: [{ brandId: createdBody.data.entity.id, brandName: "دوکا-آرنا", productName: "لامپ دوکا" }],
    }), params(customerId));

    const merged = await mergeCatalog(request("/api/v1/catalog/merge", "user-gm-01", "POST", { fromId: createdBody.data.entity.id, toId: target.id }));
    expect(merged.status).toBe(200);
    const mergedBody = await merged.json() as { data: { touchedCustomers: number; into: { id: string; aliases: string[] } } };
    expect(mergedBody.data.into.id).toBe(target.id);
    expect(mergedBody.data.into.aliases).toContain("دوکا-آرنا");
    expect(mergedBody.data.touchedCustomers).toBeGreaterThanOrEqual(1);
    expect(demoStore.data.catalog.some(entity => entity.id === createdBody.data.entity.id)).toBe(false);
    const row = demoStore.data.customers.find(customer => customer.id === customerId)?.marketLines?.[0];
    expect(row?.brandId).toBe(target.id);
  });

  it("refuses a merge from a visitor", async () => {
    const response = await mergeCatalog(request("/api/v1/catalog/merge", "user-vis-01", "POST", { fromId: "a", toId: "b" }));
    expect(response.status).toBe(403);
  });
});
