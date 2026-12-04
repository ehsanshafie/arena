import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { GET as getPlan, POST as createPlan } from "@/app/api/v1/visit-planner/route";
import { PATCH as editPlan } from "@/app/api/v1/visit-planner/visits/[id]/route";
import { GET as getVisit, PATCH as editLegacy } from "@/app/api/v1/visits/[id]/route";
import { GET as getCustomers } from "@/app/api/v1/customers/route";
import { GET as getCustomer, PATCH as patchCustomer } from "@/app/api/v1/customers/[id]/route";
import { POST as createOrder } from "@/app/api/v1/orders/route";

const actor = "user-vis-01", oldDay = "2032-05-10", newDay = "2032-05-11";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (path: string, who?: string, method = "GET", body?: unknown) => new NextRequest(`http://localhost/api/v1${path}`, { method, headers: { ...(who ? { "x-demo-user-id": who } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const keys: string[] = [];
const uid = () => `testing-${crypto.randomUUID()}`;
async function create(customerId: string, time = "09:00") {
  const requestId = uid(); keys.push(requestId);
  const r = await createPlan(req("/visit-planner", actor, "POST", { visitorId: actor, date: oldDay, requestId, stops: [{ customerId, time, purpose: "بازدید" }] }));
  expect(r.status).toBe(201);
  return (await r.json()).data.visits[0] as { id: string; plannedAt: string };
}
afterEach(() => demoStore.mutate(ds => {
  delete ds.users.find(u => u.id === actor)!.visitPlanningAccess;
  ds.visits = ds.visits.filter(v => !v.planningRequestId || !keys.includes(v.planningRequestId));
  ds.routes = ds.routes.filter(r => !(r.visitorId === actor && [oldDay, newDay].includes(r.date)));
  keys.length = 0;
}));

describe("edit scheduled visits and customer scope", () => {
  it("moves a visit between days, updates both routes and safely retries", async () => {
    const customer = demoStore.data.customers[0], visit = await create(customer.id);
    const requestId = uid();
    const payload = { action: "reschedule", date: newDay, time: "11:30", purpose: "پیگیری سفارش", expectedPlannedAt: visit.plannedAt, requestId };
    const response = await editPlan(req("/visit-planner", actor, "PATCH", payload), ctx(visit.id));
    expect(response.status).toBe(200);
    const updated = (await response.json()).data.visit;
    expect(updated.plannedAt).toBe("2032-05-11T08:00:00.000Z");
    expect(demoStore.data.routes.find(r => r.visitorId === actor && r.date === oldDay)?.status).toBe("cancelled");
    expect(demoStore.data.routes.find(r => r.visitorId === actor && r.date === newDay)?.stops.map(s => s.customerId)).toEqual([customer.id]);
    expect(customer.nextVisitAt).toBe(updated.plannedAt);
    const replay = await editPlan(req("/visit-planner", actor, "PATCH", payload), ctx(visit.id));
    expect((await replay.json()).data.replayed).toBe(true);
    const stale = await editPlan(req("/visit-planner", actor, "PATCH", { ...payload, requestId: uid() }), ctx(visit.id));
    expect(stale.status).toBe(409);
    const cancel = await editPlan(req("/visit-planner", actor, "PATCH", { action: "cancel", expectedPlannedAt: updated.plannedAt, requestId: uid() }), ctx(visit.id));
    expect(cancel.status).toBe(200);
    expect(demoStore.data.routes.find(r => r.visitorId === actor && r.date === newDay)?.status).toBe("cancelled");
    expect(customer.nextVisitAt).not.toBe(updated.plannedAt);
  });
  it("rejects conflicting times, changes by others and changes to started visits without mutating the route", async () => {
    const [a, b] = demoStore.data.customers;
    const first = await create(a.id), second = await create(b.id, "10:00");
    const body = { action: "reschedule", date: oldDay, time: "09:00", purpose: "بازدید", expectedPlannedAt: second.plannedAt, requestId: uid() };
    expect((await editPlan(req("/visit-planner", actor, "PATCH", body), ctx(second.id))).status).toBe(409);
    expect((await editPlan(req("/visit-planner", "user-vis-02", "PATCH", body), ctx(second.id))).status).toBe(403);
    expect((await editLegacy(req(`/visits/${second.id}`, actor, "PATCH", { plannedAt: first.plannedAt }), ctx(second.id))).status).toBe(409);
    expect(demoStore.data.visits.find(v => v.id === second.id)?.plannedAt).toBe(second.plannedAt);
    demoStore.data.visits.find(v => v.id === second.id)!.status = "in_progress";
    expect((await editPlan(req("/visit-planner", actor, "PATCH", { action: "cancel", expectedPlannedAt: second.plannedAt, requestId: uid() }), ctx(second.id))).status).toBe(409);
  });
  it("updates customer list, profile, notes and new order permissions without deleting historical visits", async () => {
    const [allowed, denied] = demoStore.data.customers;
    const visit = await create(denied.id);
    demoStore.data.users.find(u => u.id === actor)!.visitPlanningAccess = { mode: "selected", territoryIds: [], customerIds: [allowed.id] };
    const list = await (await getCustomers(req("/customers?per_page=200", actor))).json();
    expect(list.data.map((c: { id: string }) => c.id)).toEqual([allowed.id]);
    expect((await getCustomers(req("/customers"))).status).toBe(401);
    expect((await getCustomer(req(`/customers/${denied.id}`, actor), ctx(denied.id))).status).toBe(404);
    expect((await getCustomer(req(`/customers/${denied.id}`, "user-gm-01"), ctx(denied.id))).status).toBe(200);
    expect((await patchCustomer(req(`/customers/${denied.id}`, actor, "PATCH", { addNote: "محرمانه" }), ctx(denied.id))).status).toBe(404);
    const product = demoStore.data.products[0];
    expect((await createOrder(req("/orders", actor, "POST", { customerId: denied.id, items: [{ productId: product.id, qty: 1 }], asDraft: true }))).status).toBe(404);
    expect(demoStore.data.visits.some(v => v.id === visit.id)).toBe(true);
    expect((await getVisit(req(`/visits/${visit.id}`, actor), ctx(visit.id))).status).toBe(404);
    const calendar = await (await getPlan(req(`/visit-planner?from=${oldDay}&to=${oldDay}`, actor))).json();
    expect(calendar.data.events.some((e: { visitId?: string }) => e.visitId === visit.id)).toBe(false);
    const cancelled = await editPlan(req("/visit-planner", actor, "PATCH", { action: "cancel", expectedPlannedAt: visit.plannedAt, requestId: uid() }), ctx(visit.id));
    expect(cancelled.status).toBe(200);
  });
  it("reorders scheduled stops after a same-day time change", async () => {
    const [a, b] = demoStore.data.customers;
    const first = await create(a.id), second = await create(b.id, "10:00");
    const response = await editPlan(req("/visit-planner", actor, "PATCH", { action: "reschedule", date: oldDay, time: "11:00", purpose: "بازدید", expectedPlannedAt: first.plannedAt, requestId: uid() }), ctx(first.id));
    expect(response.status).toBe(200);
    expect(demoStore.data.routes.find(r => r.visitorId === actor && r.date === oldDay)!.stops.map(s => s.customerId)).toEqual([b.id, a.id]);
    expect(demoStore.data.visits.find(v => v.id === second.id)?.plannedAt).toBe(second.plannedAt);
  });
});
