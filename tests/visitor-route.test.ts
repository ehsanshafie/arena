import { describe, expect, it } from "vitest";
import { groupVisitorRoute } from "@/lib/visitor-route";
import type { RouteWithCustomers, VisitorVisit } from "@/components/dashboard/VisitorDashboard";

const visit = (id: string, customerId: string) => ({ id, customerId } as VisitorVisit);
describe("visitor route grouping", () => {
  it("preserves route order, multiple visits per customer and visits outside the route", () => {
    const route = { stops: [{ customerId: "c2", sequence: 1 }, { customerId: "c1", sequence: 2 }] } as RouteWithCustomers;
    const result = groupVisitorRoute(route, [visit("v1", "c1"), visit("v2", "c1"), visit("v3", "c3")]);
    expect(result.stops.map(s => [s.customerId, s.displayNumber])).toEqual([["c2", 1], ["c1", 2]]);
    expect(result.stops[0].visits).toEqual([]);
    expect(result.stops[1].visits.map(v => v.id)).toEqual(["v1", "v2"]);
    expect(result.otherVisits.map(v => v.id)).toEqual(["v3"]);
  });
  it("does not hide visits when there is no assigned route", () => {
    const result = groupVisitorRoute(null, [visit("v1", "c1")]);
    expect(result.stops).toEqual([]);
    expect(result.otherVisits.map(v => v.id)).toEqual(["v1"]);
  });
});
