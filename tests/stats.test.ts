import { describe, it, expect } from "vitest";
import { generateDataset } from "@/infrastructure/mock/generator";
import { computeDashboard } from "@/infrastructure/mock/stats";

const now = new Date("2026-12-02T10:00:00Z");
const ds = generateDataset(now);

describe("dashboard calculations", () => {
  const d = computeDashboard(ds, { range: "30d" }, now);

  it("produces KPI numbers", () => {
    expect(d.kpis.totalVisitors).toBe(12);
    expect(d.kpis.onlineVisitors).toBeGreaterThan(0);
    expect(d.kpis.totalCustomers).toBeGreaterThanOrEqual(150);
    expect(d.kpis.todayOrders).toBeGreaterThanOrEqual(0);
  });

  it("builds 14 days of sales and visits series", () => {
    expect(d.salesByDay).toHaveLength(14);
    expect(d.visitsByDay).toHaveLength(14);
  });

  it("ranks territory performance", () => {
    expect(d.territoryPerformance.length).toBe(8);
    const sales = d.territoryPerformance.map(t => t.sales);
    expect([...sales].sort((a, b) => b - a)).toEqual(sales);
  });

  it("filters by territory", () => {
    const terr = ds.territories[0].id;
    const filtered = computeDashboard(ds, { range: "30d", territoryId: terr }, now);
    expect(filtered.kpis.totalVisitors).toBeLessThanOrEqual(12);
    expect(filtered.territoryPerformance.length).toBe(8); // still global list, fine
  });
});
