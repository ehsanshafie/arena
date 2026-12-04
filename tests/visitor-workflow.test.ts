import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { PATCH as patchVisit, GET as getVisit } from "@/app/api/v1/visits/[id]/route";
import { POST as createOrder } from "@/app/api/v1/orders/route";
import { GET as getRelated } from "@/app/api/v1/related/[kind]/[id]/route";
import { GET as getPromotions } from "@/app/api/v1/promotions/route";
import type { Visit } from "@/lib/types";

const user = "user-vis-01";
function request(path: string, method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost/api/v1${path}`, { method, headers: { "x-demo-user-id": user, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
function fixture(): Visit {
  const c = demoStore.data.customers.find(customer => customer.assignedVisitorId === user)!;
  const visit: Visit = { id: `workflow-${crypto.randomUUID()}`, visitorId: user, customerId: c.id, plannedAt: new Date().toISOString(), startedAt: null, completedAt: null, status: "planned", purpose: "ویزیت آزمایشی", result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false };
  demoStore.mutate(ds => { ds.visits.push(visit); });
  return visit;
}

describe("visitor workflow", () => {
  it("starts a visit, links an order, and completes with one follow-up task", async () => {
    const visit = fixture();
    const product = demoStore.data.products.find(p => p.stock > 2)!;
    const start = await patchVisit(request(`/visits/${visit.id}`, "PATCH", { status: "in_progress" }), ctx(visit.id));
    expect(start.status).toBe(200);
    const payload = { customerId: visit.customerId, visitId: visit.id, items: [{ productId: product.id, qty: 1, discountPct: 0 }], asDraft: true, clientRequestId: `workflow-${crypto.randomUUID()}` };
    const order = await createOrder(request("/orders", "POST", payload));
    expect(order.status).toBe(201);
    const orderBody = await order.json();
    expect(orderBody.data.visitId).toBe(visit.id);
    expect(demoStore.data.visits.find(v => v.id === visit.id)?.orderId).toBe(orderBody.data.id);
    const replay = await createOrder(request("/orders", "POST", payload));
    expect(replay.status).toBe(200);
    const duplicate = await createOrder(request("/orders", "POST", { ...payload, clientRequestId: `workflow-${crypto.randomUUID()}` }));
    expect(duplicate.status).toBe(409);
    const due = new Date(Date.now() + 86400000).toISOString();
    const finish = await patchVisit(request(`/visits/${visit.id}`, "PATCH", { status: "completed", result: "سفارش ثبت شد", notes: "تماس فردا", followUpRequired: true, followUpDueAt: due }), ctx(visit.id));
    expect(finish.status).toBe(200);
    const detail = await (await getVisit(request(`/visits/${visit.id}`), ctx(visit.id))).json();
    expect(detail.data).toMatchObject({ status: "completed", result: "سفارش ثبت شد", order: { id: orderBody.data.id } });
    const tasks = demoStore.data.tasks.filter(t => t.customerId === visit.customerId && t.description === "تماس فردا");
    expect(tasks).toHaveLength(1); expect(tasks[0].visitId).toBe(visit.id);
    const related = await (await getRelated(request(`/related/visit/${visit.id}`), {params: Promise.resolve({kind:"visit",id:visit.id})})).json();
    expect(related.data.groups.find((g: {kind:string}) => g.kind === "task").items[0].href).toBe(`/tasks/${tasks[0].id}`);
    expect((await patchVisit(request(`/visits/${visit.id}`, "PATCH", { status: "completed", followUpRequired: true, followUpDueAt: due }), ctx(visit.id))).status).toBe(409);
    expect(demoStore.data.tasks.filter(t => t.customerId === visit.customerId && t.description === "تماس فردا")).toHaveLength(1);
  });

  it("rejects a visit belonging to another customer or visitor", async () => {
    const visit = fixture();
    const other = demoStore.data.customers.find(c => c.id !== visit.customerId)!;
    const product = demoStore.data.products.find(p => p.stock > 2)!;
    const response = await createOrder(request("/orders", "POST", { customerId: other.id, visitId: visit.id, items: [{ productId: product.id, qty: 1 }], asDraft: true }));
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("VISIT_MISMATCH");
  });

  it("does not allow duplicated product rows to exceed available stock", async () => {
    const customer = demoStore.data.customers[0];
    const product = demoStore.data.products.find(p => p.stock > 2)!;
    const response = await createOrder(request("/orders", "POST", { customerId: customer.id, items: [{ productId: product.id, qty: product.stock }, { productId: product.id, qty: 1 }], asDraft: true }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("includes campaign usage in the preview", async () => {
    const customer = demoStore.data.customers[0];
    const response = await getPromotions(request(`/promotions?customer_id=${customer.id}`));
    expect(response.status).toBe(200);
    const data = (await response.json()).data;
    expect(data.length).toBeGreaterThan(0);
    expect(data.every((p: { usageCount: number; customerUsageCount: number }) => Number.isInteger(p.usageCount) && Number.isInteger(p.customerUsageCount))).toBe(true);
  });
});
