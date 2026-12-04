import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { GET, POST } from "@/app/api/v1/visit-planner/route";
import { GET as getProjectCalendar } from "@/app/api/v1/calendar/route";
import { PATCH as patchAccess } from "@/app/api/v1/visitors/[id]/planning-access/route";
import { PATCH as patchRoute } from "@/app/api/v1/routes/[id]/route";
import { POST as createLegacyVisit } from "@/app/api/v1/visits/route";
import { businessTimeToIso, jalaliMonth, jalaliMonthDays } from "@/lib/visit-planning";

const visitorId = "user-vis-01";
const request = (path: string, actor: string, method = "GET", body?: unknown) => new NextRequest(`http://localhost/api/v1${path}`, { method, headers: { "x-demo-user-id": actor, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const unique = () => `test-plan-${crypto.randomUUID()}`;
const createdKeys: string[] = [], date = "2030-04-09";
const context = (id = visitorId) => ({ params: Promise.resolve({ id }) });
afterEach(() => {
  demoStore.mutate(ds => { delete ds.users.find(u => u.id === visitorId)!.visitPlanningAccess; const keys = new Set(createdKeys.splice(0)); const ids = new Set(ds.visits.filter(v => v.planningRequestId && keys.has(v.planningRequestId)).map(v => v.customerId)); ds.visits = ds.visits.filter(v => !v.planningRequestId || !keys.has(v.planningRequestId)); ds.routes = ds.routes.filter(r => !(r.visitorId === visitorId && r.date === date)); ds.customers.filter(c => ids.has(c.id)).forEach(c => { c.nextVisitAt = null; }); });
});

describe("Persian calendar and visit planning", () => {
  it("renders genuine Jalali months including leap Esfand and crosses year boundaries", () => {
    const esfand = jalaliMonthDays(1399, 12);
    expect(esfand.last).toBe("2021-03-20");
    expect(jalaliMonth(esfand.last)).toMatchObject({ jy: 1399, jm: 12, jd: 30 });
    expect(jalaliMonth("2021-03-21")).toMatchObject({ jy: 1400, jm: 1, jd: 1 });
    expect(esfand.cells.length % 7).toBe(0);
  });
  it("converts local wall times to actual instants independent of server timezone", () => {
    expect(businessTimeToIso("2030-04-09", "09:30")).toBe("2030-04-09T06:00:00.000Z");
    expect(businessTimeToIso("2030-02-30", "09:30")).toBeNull();
    expect(businessTimeToIso("2030-04-09", "25:00")).toBeNull();
  });
  it("lets a manager grant selected customers, rejects unauthorized changes and prevents the legacy create bypass", async () => {
    const [allowed, denied] = demoStore.data.customers;
    const policy = { mode: "selected", territoryIds: [], customerIds: [allowed.id] };
    expect((await patchAccess(request("/visitors/x/planning-access", visitorId, "PATCH", policy), context())).status).toBe(403);
    expect((await patchAccess(request("/visitors/x/planning-access", "user-gm-01", "PATCH", policy), context())).status).toBe(200);
    const response = await GET(request(`/visit-planner?from=${date}&to=${date}`, visitorId));
    const body = await response.json();
    expect(body.data.customers.map((c: { id: string }) => c.id)).toEqual([allowed.id]);
    const key = unique(); createdKeys.push(key);
    expect((await POST(request("/visit-planner", visitorId, "POST", { visitorId, date, requestId: key, stops: [{ customerId: denied.id, time: "09:00", purpose: "بازدید روزانه" }] }))).status).toBe(403);
    const legacy = await createLegacyVisit(request("/visits", visitorId, "POST", { visitorId, customerId: denied.id, plannedAt: "2030-04-09T06:00:00.000Z", purpose: "بازدید" }));
    expect(legacy.status).toBe(403);
  });
  it("saves ordered visits and a single route, exposes them on the calendar, rejects duplicates and replays safely", async () => {
    const [a, b] = demoStore.data.customers;
    const key = unique(); createdKeys.push(key);
    const payload = { visitorId, date, requestId: key, stops: [{ customerId: a.id, time: "09:00", purpose: "بازدید روزانه" }, { customerId: b.id, time: "10:00", purpose: "تسویه حساب" }] };
    const first = await POST(request("/visit-planner", visitorId, "POST", payload));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.data.visits.map((v: { customerId: string }) => v.customerId)).toEqual([a.id, b.id]);
    expect(demoStore.data.routes.find(r => r.id === firstBody.data.routeId)?.stops.map(s => s.customerId)).toEqual([a.id, b.id]);
    const replay = await POST(request("/visit-planner", visitorId, "POST", payload));
    expect((await replay.json()).data.replayed).toBe(true);
    expect(demoStore.data.visits.filter(v => v.planningRequestId === key)).toHaveLength(2);
    const duplicate = await POST(request("/visit-planner", visitorId, "POST", { ...payload, requestId: unique() }));
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).error.code).toBe("DUPLICATE_VISIT");
    const calendar = await (await GET(request(`/visit-planner?from=${date}&to=${date}`, visitorId))).json();
    expect(calendar.data.events.filter((event: { type: string }) => event.type === "visit")).toHaveLength(2);
    expect(calendar.data.events.filter((event: { type: string }) => event.type === "route")).toHaveLength(1);
    const overview = await (await getProjectCalendar(request(`/calendar?from=${date}&to=${date}`, visitorId))).json();
    expect(overview.data.events.filter((event: { id: string }) => firstBody.data.visits.some((v: {id:string}) => event.id === `visit-plan-${v.id}`))).toHaveLength(2);
    expect(overview.data.events.some((event: { id: string }) => event.id === `route-${firstBody.data.routeId}`)).toBe(true);
  });
  it("rejects invalid order, time conflicts and selecting another visitor", async () => {
    const [a, b] = demoStore.data.customers, key = unique(); createdKeys.push(key);
    const payload = { visitorId, date, requestId: key, stops: [{ customerId: a.id, time: "10:00", purpose: "بازدید" }, { customerId: b.id, time: "09:00", purpose: "بازدید" }] };
    const invalid = await POST(request("/visit-planner", visitorId, "POST", payload));
    expect(invalid.status).toBe(422);
    expect(demoStore.data.visits.filter(v => v.planningRequestId === key)).toHaveLength(0);
    expect((await POST(request("/visit-planner", "user-vis-02", "POST", payload))).status).toBe(403);
    expect((await GET(request(`/visit-planner?visitor_id=${visitorId}&from=${date}&to=${date}`, "user-vis-02"))).status).toBe(200); // always resolves to the signed-in visitor
    const outsider = demoStore.data.users.find(u => u.role === "visitor" && u.supervisorId !== "user-sup-01")!;
    expect((await GET(request(`/visit-planner?visitor_id=${outsider.id}&from=${date}&to=${date}`, "user-sup-01"))).status).toBe(403);
  });
});

it("extends an existing route in order and refuses conflicting times without partially saving", async () => {
  const [a, b, c] = demoStore.data.customers;
  const firstKey = unique(), secondKey = unique(), thirdKey = unique();
  createdKeys.push(firstKey, secondKey, thirdKey);
  const send = (requestId: string, customerId: string, time: string) => POST(request("/visit-planner", visitorId, "POST", { visitorId, date, requestId, stops: [{ customerId, time, purpose: "بازدید" }] }));
  expect((await send(firstKey, a.id, "10:00")).status).toBe(201);
  const early = await send(secondKey, b.id, "09:00");
  expect(early.status).toBe(409);
  expect((await early.json()).error.code).toBe("ROUTE_ORDER_CONFLICT");
  expect(demoStore.data.visits.some(v => v.planningRequestId === secondKey)).toBe(false);
  expect((await send(thirdKey, b.id, "10:30")).status).toBe(201);
  const route = demoStore.data.routes.find(r => r.visitorId === visitorId && r.date === date)!;
  expect(route.stops.map(stop => stop.customerId)).toEqual([a.id, b.id]);
  expect(demoStore.data.routes.filter(r => r.visitorId === visitorId && r.date === date)).toHaveLength(1);
  const conflict = await send(unique(), c.id, "10:30");
  expect(conflict.status).toBe(409);
  expect((await conflict.json()).error.code).toBe("TIME_CONFLICT");
});

it("grants a whole territory plus explicit customers even outside the visitor's normal region", async () => {
  const ds = demoStore.data, visitor = ds.users.find(u => u.id === visitorId)!;
  const outside = ds.customers.find(c => !!c.territoryId && !visitor.territoryIds.includes(c.territoryId))!;
  const other = ds.customers.find(c => c.territoryId !== outside.territoryId)!;
  const policy = { mode: "selected", territoryIds: [outside.territoryId], customerIds: [other.id] };
  expect((await patchAccess(request("/visitors/x/planning-access", "user-gm-01", "PATCH", policy), context())).status).toBe(200);
  const body = await (await GET(request(`/visit-planner?from=${date}&to=${date}`, visitorId))).json();
  expect(body.data.customers.some((c: { id: string; inside: boolean }) => c.id === outside.id && c.inside === false)).toBe(true);
  expect(body.data.customers.some((c: { id: string }) => c.id === other.id)).toBe(true);
});


it("checks policy when existing routes are edited or reassigned", async () => {
  const [a, b] = demoStore.data.customers, key = unique(); createdKeys.push(key);
  const planned = await (await POST(request("/visit-planner", visitorId, "POST", { visitorId, date, requestId: key, stops: [{ customerId: a.id, time: "09:00", purpose: "بازدید" }] }))).json();
  await patchAccess(request("/visitors/x/planning-access", "user-gm-01", "PATCH", { mode: "selected", territoryIds: [], customerIds: [a.id] }), context());
  const response = await patchRoute(request(`/routes/${planned.data.routeId}`, "user-gm-01", "PATCH", { stopCustomerIds: [b.id] }), { params: Promise.resolve({ id: planned.data.routeId }) });
  expect(response.status).toBe(403);
  expect(demoStore.data.routes.find(r => r.id === planned.data.routeId)!.stops.map(s => s.customerId)).toEqual([a.id]);
  expect((await patchRoute(request(`/routes/${planned.data.routeId}`, "user-gm-01", "PATCH", { status: "in_progress" }), { params: Promise.resolve({ id: planned.data.routeId }) })).status).toBe(200);
});
