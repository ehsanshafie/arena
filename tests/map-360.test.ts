import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { buildMap360 } from "@/lib/map-360";
import { GET } from "@/app/api/v1/map-360/route";
import type { DemoDataset } from "@/lib/types";

const ds = {
  users: [
    { id: "v1", name: "الف", role: "visitor", supervisorId: "s1", territoryIds: ["t1"], visitPlanningAccess: { mode: "selected", customerIds: ["c1", "c3"], territoryIds: [] } },
    { id: "v2", name: "ب", role: "visitor", supervisorId: "s2", territoryIds: ["t2"] },
  ],
  customers: [
    { id: "c1", name: "مجاز", category: "خرده", address: "الف", assignedVisitorId: "v1", territoryId: "t1", lat: 32, lng: 51, outstandingBalance: 30 },
    { id: "c2", name: "ممنوع", category: "خرده", address: "ب", assignedVisitorId: "v2", territoryId: "t2", lat: 32.1, lng: 51.1, outstandingBalance: 300 },
    { id: "c3", name: "بدون مکان", category: "خرده", address: "پ", assignedVisitorId: "v1", territoryId: "t1", lat: null, lng: null, outstandingBalance: 0 },
  ],
  territories: [{ id: "t1", name: "یک", color: "red", polygon: [] }, { id: "t2", name: "دو", color: "blue", polygon: [] }],
  visits: [
    { id: "done", visitorId: "v1", customerId: "c1", status: "completed", plannedAt: "2026-01-01T08:00:00Z", completedAt: "2026-01-02T21:00:00Z" },
    { id: "planned", visitorId: "v1", customerId: "c1", status: "planned", plannedAt: "2026-01-04T08:00:00Z", completedAt: null },
    { id: "other", visitorId: "v2", customerId: "c2", status: "completed", completedAt: "2026-01-03T08:00:00Z" },
  ],
  orders: [
    { id: "o1", visitorId: "v1", customerId: "c1", createdAt: "2026-01-03T08:00:00Z", total: 100, status: "completed" },
    { id: "o2", visitorId: "v1", customerId: "c1", createdAt: "2026-01-03T08:00:00Z", total: 500, status: "draft" },
    { id: "o3", visitorId: "v2", customerId: "c2", createdAt: "2026-01-03T08:00:00Z", total: 900, status: "approved" },
    { id: "o4", visitorId: "v1", customerId: "c1", createdAt: "2025-12-31T08:00:00Z", total: 200, status: "approved" },
  ],
  locations: [0, 3, 6, 20, 23, 26].map(min => ({ visitorId: "v1", lat: 32, lng: 51, ts: `2026-01-03T08:${String(min).padStart(2,"0")}:00Z`, speed: 0, accuracyMeters: 10, heading: 0 })).concat([{ visitorId: "v2", lat: 32, lng: 51, ts: "2026-01-03T08:00:00Z", speed: 0, accuracyMeters: 10, heading: 0 }]),
  routes: [{ id: "r1", visitorId: "v1", date: "2026-01-03", status: "assigned", stops: [{ customerId: "c1", sequence: 1 }, { customerId: "c3", sequence: 2 }, { customerId: "c2", sequence: 3 }] }],
} as unknown as DemoDataset;
const self = { userId: "v1", role: "visitor" as const, name: "الف" };
const sup = { userId: "s1", role: "sales_supervisor" as const, name: "سرپرست" };
const gm = { userId: "gm", role: "general_manager" as const, name: "مدیر" };
describe("map 360 aggregation", () => {
  it("scopes customer access and own sales, splits gaps and preserves unlocated customers", () => {
    const result = buildMap360(ds, self, "2026-01-03", "2026-01-04", null);
    expect(result.customers.map(c => c.id)).toEqual(["c1", "c3"]);
    expect(result.totals).toMatchObject({ customers: 2, located: 1, sales: 100, balance: 30, completedVisits: 1, plannedVisits: 1, orderCount: 1 });
    expect(result.stops).toHaveLength(2);
    expect(result.tracks).toHaveLength(2);
    expect(result.routes).toHaveLength(0);
    expect(result.visitors.map(v => v.id)).toEqual(["v1"]);
  });
  it("limits the supervisor to team and associates global data only for manager", () => {
    const team = buildMap360(ds, sup, "2026-01-03", "2026-01-04", null), all = buildMap360(ds, gm, "2026-01-03", "2026-01-04", null);
    expect(team.customers.map(c => c.id)).toEqual(["c1", "c3"]);
    expect(team.totals.sales).toBe(100);
    expect(all.totals.sales).toBe(1000);
    expect(all.totals.balance).toBe(330);
    expect(buildMap360(ds, gm, "2026-01-03", "2026-01-04", "v2").customers.map(c => c.id)).toEqual(["c2"]);
  });
  it("requires identity, validates range and refuses cross-scope visitor filters", async () => {
    const req = (url: string, id?: string) => new NextRequest(`http://localhost/api/v1/map-360${url}`, { headers: id ? { "x-demo-user-id": id } : {} });
    expect((await GET(req(""))).status).toBe(401);
    expect((await GET(req("?from=2026-02-30&to=2026-03-01", "user-gm-01"))).status).toBe(422);
    expect((await GET(req("?from=2020-01-01&to=2026-01-01", "user-gm-01"))).status).toBe(422);
    expect((await GET(req("?visitorId=user-gm-01", "user-vis-01"))).status).toBe(403);
    expect((await GET(req("", "user-vis-01"))).status).toBe(200);
  });
});
