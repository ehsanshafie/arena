import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as createProduct } from "@/app/api/v1/products/route";
import { PATCH as updateProduct } from "@/app/api/v1/products/[id]/route";
import { demoStore } from "@/infrastructure/mock/store";
import { __clearDemoTokens, issueDemoToken } from "@/lib/server-auth";

const createdIds: string[] = [];
afterEach(() => {
  if (createdIds.length) {
    const ids = new Set(createdIds.splice(0));
    demoStore.mutate(ds => { ds.products = ds.products.filter(product => !ids.has(product.id)); });
  }
  __clearDemoTokens();
});

function postRequest(token: string | null, body: unknown) {
  return new NextRequest("http://localhost/api/v1/products", {
    method: "POST",
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("product management API", () => {
  it("requires the catalog-management permission and creates a product for operations", async () => {
    const body = { sku: "ARENA-TEST-PRODUCT", name: "کالای آزمایشی", category: "آزمایش", unit: "عدد", brand: "", price: 25_000, stock: 7, wholesalePrice: null, keyAccountPrice: null };
    const unauthenticated = await createProduct(postRequest(null, body));
    expect(unauthenticated.status).toBe(401);

    const visitorToken = issueDemoToken("user-vis-01");
    const forbidden = await createProduct(postRequest(visitorToken, body));
    expect(forbidden.status).toBe(403);

    const operationsToken = issueDemoToken("user-ops-01");
    const created = await createProduct(postRequest(operationsToken, body));
    expect(created.status).toBe(201);
    const payload = await created.json() as { data: { id: string; sku: string; stock: number } };
    createdIds.push(payload.data.id);
    expect(payload.data).toMatchObject({ sku: "ARENA-TEST-PRODUCT", stock: 7 });
  });

  it("rejects duplicate SKU (case-insensitive) and patches product fields", async () => {
    const token = issueDemoToken("user-gm-01");
    const existing = demoStore.data.products[0];
    const duplicate = await createProduct(postRequest(token, {
      sku: existing.sku.toLowerCase(), name: "کالای تکراری", category: "آزمایش", unit: "عدد", price: 1, stock: 0,
    }));
    expect(duplicate.status).toBe(409);

    const created = await createProduct(postRequest(token, {
      sku: "ARENA-PATCH-TEST", name: "کالای قابل ویرایش", category: "آزمایش", unit: "عدد", price: 5_000, stock: 2, wholesalePrice: 4_500,
    }));
    const createdPayload = await created.json() as { data: { id: string } };
    createdIds.push(createdPayload.data.id);

    const patchRequest = new NextRequest(`http://localhost/api/v1/products/${createdPayload.data.id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ stock: 8, wholesalePrice: null }),
    });
    const patched = await updateProduct(patchRequest, { params: Promise.resolve({ id: createdPayload.data.id }) });
    expect(patched.status).toBe(200);
    const patchedPayload = await patched.json() as { data: { stock: number; wholesalePrice?: number } };
    expect(patchedPayload.data.stock).toBe(8);
    expect(patchedPayload.data.wholesalePrice).toBeUndefined();
  });
});
