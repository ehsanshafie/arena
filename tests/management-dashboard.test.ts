import { describe, expect, it } from "vitest";
import { generateDataset } from "@/infrastructure/mock/generator";
import { computeDashboard, rangeBounds } from "@/infrastructure/mock/stats";
import type { Order, Task, Visit } from "@/lib/types";

const now = new Date("2026-12-04T08:00:00Z");
function dataset() {
  const ds = generateDataset(now);
  const [v1, v2] = ds.users.filter(u => u.role === "visitor");
  const t1 = v1.territoryIds[0];
  const t2 = ds.territories.find(t => t.id !== t1)!.id;
  v1.territoryIds = [t1, t2];
  v2.territoryIds = [t2];
  const [c1, c2] = ds.customers;
  c1.territoryId = t1; c2.territoryId = t2;
  const order = (id: string, visitorId: string, customerId: string, status: Order["status"], total: number, createdAt: string) => ({ id, visitorId, customerId, status, total, createdAt } as Order);
  ds.orders = [
    order("before", v1.id, c1.id, "approved", 10, "2026-12-03T20:29:59.999Z"),
    order("approved", v1.id, c1.id, "approved", 100, "2026-12-03T20:30:00Z"),
    order("pending", v1.id, c1.id, "pending_approval", 200, "2026-12-04T01:00:00Z"),
    order("draft", v1.id, c1.id, "draft", 300, "2026-12-04T01:00:00Z"),
    order("other-territory", v1.id, c2.id, "completed", 400, "2026-12-04T01:00:00Z"),
    order("other-visitor", v2.id, c2.id, "processing", 500, "2026-12-04T01:00:00Z"),
  ];
  ds.visits = [{ id: "visit", visitorId: v1.id, customerId: c1.id, plannedAt: "2026-12-04T01:00:00Z", status: "completed" } as Visit];
  ds.tasks = [{ id: "task", visitorId: v1.id, customerId: c1.id, status: "open", dueDate: "2026-12-03T10:00:00Z" } as Task];
  ds.activities = [];
  return { ds, v1, v2, t1, t2 };
}

describe("management dashboard metrics", () => {
  it("uses business-day boundaries rather than the server timezone", () => {
    const bounds = rangeBounds("today", now);
    expect(bounds.from.toISOString()).toBe("2026-12-03T20:30:00.000Z");
    expect(bounds.to.toISOString()).toBe("2026-12-04T20:29:59.999Z");
    expect(rangeBounds("yesterday", now).to.toISOString()).toBe("2026-12-03T20:29:59.999Z");
  });
  it("applies the same visitor and customer-territory filters to sales, trend, rankings and queues", () => {
    const { ds, v1, t1 } = dataset();
    const d = computeDashboard(ds, { range: "today", visitorId: v1.id, territoryId: t1 }, now);
    expect(d.kpis.todaySales).toBe(100);
    expect(d.kpis.todayOrders).toBe(3);
    expect(d.kpis.confirmedOrders).toBe(1);
    expect(d.kpis.pendingApproval).toBe(1);
    expect(d.kpis.overdueTasks).toBe(1);
    expect(d.kpis.todayCompletedVisits).toBe(1);
    expect(d.salesByDay.at(-1)?.sales).toBe(100);
    expect(d.territoryPerformance).toHaveLength(1);
    expect(d.territoryPerformance[0].sales).toBe(100);
    expect(d.topVisitors[0].sales).toBe(100);
    expect(d.orderStatusDist.find(s => s.status === "draft")?.count).toBe(1);
    expect(d.recentOrders).not.toContain("before");
  });
  it("keeps approval and overdue queues independent of the selected range", () => {
    const { ds, v1, t1 } = dataset();
    const d = computeDashboard(ds, { range: "yesterday", visitorId: v1.id, territoryId: t1 }, now);
    expect(d.kpis.todaySales).toBe(10);
    expect(d.kpis.pendingApproval).toBe(1);
    expect(d.kpis.overdueTasks).toBe(1);
    expect(d.salesByDay.at(-1)?.sales).toBe(100);
  });
  it("intersects supervisor scope with any requested visitor filter", () => {
    const { ds, v1, v2 } = dataset();
    v1.supervisorId = "supervisor-a"; v2.supervisorId = "supervisor-b";
    const d = computeDashboard(ds, { supervisorId: "supervisor-a", visitorId: v2.id }, now);
    expect(d.kpis.totalVisitors).toBe(0);
    expect(d.kpis.todaySales).toBe(0);
    expect(d.topVisitors).toEqual([]);
  });
});
