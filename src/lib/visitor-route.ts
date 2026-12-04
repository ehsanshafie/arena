import type { RouteWithCustomers, VisitorVisit } from "@/components/dashboard/VisitorDashboard";

/** Preserve route order and every visit, including repeated customers and visits outside the route. */
export function groupVisitorRoute(route: RouteWithCustomers | null, visits: VisitorVisit[]) {
  const stops = (route?.stops ?? []).map((stop, index) => ({
    ...stop,
    displayNumber: index + 1,
    visits: visits.filter(visit => visit.customerId === stop.customerId),
  }));
  const routeCustomerIds = new Set(stops.map(stop => stop.customerId));
  return { stops, otherVisits: visits.filter(visit => !routeCustomerIds.has(visit.customerId)) };
}
