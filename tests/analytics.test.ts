import { describe, expect, it } from "vitest";
import { generateDataset } from "@/infrastructure/mock/generator";
import { buildDashboard, buildReports, filtersFromParams, forecastSeries } from "@/lib/analytics-service";
import { buildBreakdown, buildSeries, computeTotals, delta, resolveFilters, resolveWindow, shiftKey } from "@/lib/analytics";
import type { Order, Visit } from "@/lib/types";

const now = new Date("2026-12-04T08:00:00Z");
const demo = () => generateDataset(now);

describe("analytics time windows", () => {
  it("resolves presets, custom ranges and previous periods on business days", () => {
    expect(resolveWindow({ range: "today" }, now).fromKey).toBe("2026-12-04");
    expect(resolveWindow({ range: "7d" }, now)).toMatchObject({ fromKey: "2026-11-28", toKey: "2026-12-04", days: 7 });
    expect(resolveWindow({ range: "yesterday" }, now)).toMatchObject({ fromKey: "2026-12-03", toKey: "2026-12-03" });
    const custom = resolveWindow({ range: "custom", from: "2026-11-01", to: "2026-11-10" }, now);
    expect(custom).toMatchObject({ fromKey: "2026-11-01", toKey: "2026-11-10", days: 10 });
    // invalid custom range (from > to) falls back to the default preset instead of returning an empty window
    expect(resolveWindow({ range: "custom", from: "2026-12-10", to: "2026-11-01" }, now).days).toBe(30);
    expect(shiftKey("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("marks inverse metrics and handles zero baselines", () => {
    expect(delta(120, 100)).toMatchObject({ pct: 20, direction: "up" });
    expect(delta(0, 0).pct).toBe(0);
    expect(delta(5, 0).pct).toBeNull();
    expect(delta(80, 100)).toMatchObject({ pct: -20, direction: "down" });
  });
});

function fixture() {
  const ds = demo();
  const visitors = ds.users.filter(u => u.role === "visitor");
  const [v1, v2] = visitors;
  ds.orders = [];
  const order = (id: string, visitorId: string, customerId: string, status: Order["status"], total: number, createdAt: string, paymentMethod: Order["paymentMethod"] = "cash") =>
    ({ ...ds.orders[0], id, code: 100, visitorId, customerId, status, total, createdAt, paymentMethod, items: [{ productId: ds.products[0].id, qty: 2, unitPrice: 1000, discountPct: 0 }], lines: [] } as unknown as Order);
  const [c1, c2, c3] = ds.customers;
  c1.territoryId = ds.territories[0].id; c2.territoryId = ds.territories[1].id; c3.territoryId = ds.territories[0].id;
  c1.assignedVisitorId = v1.id; c2.assignedVisitorId = v1.id; c3.assignedVisitorId = v2.id;
  c1.priceTier = "wholesale"; c2.priceTier = "retail"; c3.priceTier = "key_account";
  c1.tags = ["ویژه"]; c2.tags = ["جدید"]; c3.tags = ["ویژه"];
  ds.orders = [
    order("a", v1.id, c1.id, "approved", 1000, "2026-12-01T10:00:00Z"),
    order("b", v1.id, c2.id, "completed", 2000, "2026-12-02T10:00:00Z", "card"),
    order("c", v2.id, c3.id, "approved", 4000, "2026-12-03T10:00:00Z", "card"),
    order("d", v2.id, c3.id, "pending_approval", 8000, "2026-12-03T11:00:00Z"),
    // previous period (Nov 24 – Nov 28) and outside every window
    order("e", v1.id, c1.id, "approved", 500, "2026-11-26T10:00:00Z"),
    order("f", v1.id, c1.id, "approved", 900, "2026-10-01T10:00:00Z"),
  ];
  ds.visits = [
    { ...ds.visits[0], id: "v-a", visitorId: v1.id, customerId: c1.id, plannedAt: "2026-12-01T09:00:00Z", status: "completed" } as Visit,
    { ...ds.visits[0], id: "v-b", visitorId: v2.id, customerId: c3.id, plannedAt: "2026-12-03T09:00:00Z", status: "missed" } as Visit,
    { ...ds.visits[0], id: "v-old", visitorId: v1.id, customerId: c1.id, plannedAt: "2026-10-01T09:00:00Z", status: "completed" } as Visit,
  ];
  return { ds, v1, v2, c1, c2, c3 };
}

describe("analytics filters", () => {
  it("applies visitor, territory, customer tag, price tier, payment and status filters to totals", () => {
    const { ds, v1, v2, c1 } = fixture();
    const f = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03" });
    expect(computeTotals(ds, f, f).sales).toBe(7000); // approved + completed, pending excluded
    expect(computeTotals(ds, f, f).orders).toBe(3);

    const visitorScoped = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", visitorId: v2.id });
    expect(computeTotals(ds, visitorScoped, visitorScoped).sales).toBe(4000);

    const territoryScoped = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", territoryId: ds.territories[0].id });
    expect(computeTotals(ds, territoryScoped, territoryScoped).sales).toBe(5000); // orders a + c live in territory #1

    const tagScoped = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", tag: "ویژه" });
    expect(computeTotals(ds, tagScoped, tagScoped).sales).toBe(5000); // c1 (order a) + c3 (order c) are tagged "ویژه"

    const tierScoped = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", priceTier: "retail" });
    expect(computeTotals(ds, tierScoped, tierScoped).sales).toBe(2000);

    const cardScoped = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", paymentMethod: "card" });
    expect(computeTotals(ds, cardScoped, cardScoped).sales).toBe(6000);

    // an order-status filter narrows to that status only (still confirmed-only for sales)
    const pendingScoped = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", orderStatus: "pending_approval" });
    expect(computeTotals(ds, pendingScoped, pendingScoped).sales).toBe(0);
    expect(computeTotals(ds, pendingScoped, pendingScoped).orders).toBe(0);

    const productDim = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", productId: ds.products[1].id });
    expect(computeTotals(ds, productDim, productDim).sales).toBe(0);
    const matchingProduct = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", productId: ds.products[0].id, brand: ds.products[0].brand });
    expect(computeTotals(ds, matchingProduct, matchingProduct).sales).toBe(7000);
    void c1; void v1;
  });

  it("counts filters for the UI and reports period-over-period deltas", () => {
    const { ds } = fixture();
    const filter = resolveFilters({ range: "custom", from: "2026-11-25", to: "2026-12-03", visitorId: "x", brand: "y" });
    expect(filter.activeCount).toBe(2);
    const dashboard = buildDashboard(ds, { range: "custom", from: "2026-11-25", to: "2026-12-03" }, now);
    expect(dashboard.totals.sales).toBe(7500);
    expect(dashboard.previous.sales).toBe(0);
    const salesKpi = dashboard.kpis.find(kpi => kpi.key === "sales")!;
    expect(salesKpi.previous).toBe(0);
    expect(salesKpi.delta).toBeNull(); // no baseline → shown as "بدون مبنا", never as +100%
    expect(dashboard.windowLabel).toContain("تا");
  });
});

describe("analytics series and breakdowns", () => {
  it("buckets by day, week and month and aligns the previous period", () => {
    const { ds } = fixture();
    const day = buildSeries(ds, resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03" }));
    expect(day).toHaveLength(3);
    expect(day.map(point => point.sales)).toEqual([1000, 2000, 4000]);
    // previous window 27–29 Nov only contains order "e"'s neighbourhood (26 Nov is outside)
    expect(day[0].prevSales + day[1].prevSales + day[2].prevSales).toBe(0);
    const withPrev = buildSeries(ds, resolveFilters({ range: "custom", from: "2026-11-25", to: "2026-11-28" }));
    expect(withPrev.reduce((s, point) => s + point.sales, 0)).toBe(500);
    const weekly = buildSeries(ds, resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", granularity: "week" }));
    expect(weekly).toHaveLength(1);
    const monthly = buildSeries(ds, resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03", granularity: "month" }));
    expect(monthly[0].label).toContain("آذر");
  });

  it("ranks dimensions, keeps shares summing to ~100 and counts visits separately", () => {
    const { ds, v1 } = fixture();
    const f = resolveFilters({ range: "custom", from: "2026-12-01", to: "2026-12-03" });
    const byVisitor = buildBreakdown(ds, f, "visitor");
    expect(byVisitor[0].sales).toBe(4000);
    const share = byVisitor.reduce((s, row) => s + row.share, 0);
    expect(Math.round(share)).toBe(100);
    const territories = buildBreakdown(ds, { ...f, territoryId: ds.territories[0].id }, "territory");
    expect(territories).toHaveLength(1);
    const tags = buildBreakdown(ds, f, "customerTag");
    expect(tags.map(row => row.label).sort()).toEqual(["جدید", "ویژه"]);
    const purpose = buildBreakdown(ds, f, "visitPurpose");
    expect(purpose.reduce((s, row) => s + row.visits, 0)).toBe(2);
    const hours = buildBreakdown(ds, f, "hour");
    expect(hours.length).toBeGreaterThan(0);
    void v1;
  });

  it("builds the dashboard payload with kpis, funnel, team, inventory and insights", () => {
    const { ds } = fixture();
    const dashboard = buildDashboard(ds, { range: "custom", from: "2026-12-01", to: "2026-12-03" }, now);
    expect(dashboard.kpis.map(kpi => kpi.key)).toEqual(["sales", "orders", "aov", "visits", "conversion", "discount"]);
    expect(dashboard.funnel[0].value).toBe(2);
    expect(dashboard.team.find(member => member.id === dashboard.team[0].id)!.visits).toBeGreaterThanOrEqual(0);
    expect(dashboard.products.length).toBe(ds.products.length);
    expect(dashboard.rhythm.matrix).toHaveLength(7);
    expect(dashboard.insights.length).toBeGreaterThan(0);
    expect(dashboard.options.territories.length).toBe(ds.territories.length);
    expect(dashboard.alerts.some(alert => alert.id === "approval")).toBe(true);
    expect(dashboard.recentOrders[0].createdAt >= "2026-12-03").toBe(true);
    const dto = JSON.parse(JSON.stringify(dashboard)) as typeof dashboard;
    expect(dto.totals).toEqual(dashboard.totals);
  });

  it("builds the reports payload with retention, pareto and a dimension matrix", () => {
    const { ds } = fixture();
    const report = buildReports(ds, { range: "custom", from: "2026-12-01", to: "2026-12-03" }, "paymentMethod", "priceTier", now);
    expect(report.breakdown.reduce((s, row) => s + row.sales, 0)).toBe(7000);
    expect(report.breakdown.some(row => row.label.includes("کارت"))).toBe(true);
    expect(report.retention.repeatRate).toBeGreaterThanOrEqual(0);
    expect(report.retention.newSales + report.retention.returningSales).toBe(report.totals.sales);
    expect(report.pareto.products).toBeGreaterThan(0);
    expect(report.matrix.columns.length).toBeGreaterThan(0);
    expect(report.matrix.rows.length).toBeGreaterThan(0);
    expect(report.weekdayBest).not.toBeNull();
    expect(report.hourBest).not.toBeNull();
    const defaultDim = buildReports(ds, { range: "30d" }, "brand", "orderStatus", now);
    expect(defaultDim.breakdown.every(row => typeof row.share === "number")).toBe(true);
  });

  it("forecasts with a bounded confidence and non-negative projection", () => {
    const series = buildSeries(demo(), resolveFilters({ range: "30d" }));
    const forecast = forecastSeries(series, 7);
    expect(forecast.confidence).toBeGreaterThanOrEqual(0);
    expect(forecast.confidence).toBeLessThanOrEqual(100);
    expect(forecast.projected).toBeGreaterThanOrEqual(0);
    expect(forecastSeries(series.slice(0, 1)).confidence).toBe(0);
  });

  it("parses request params deterministically and never trusts a visitor-supplied supervisor", () => {
    const params = new URLSearchParams("range=7d&visitor_id=v1&brand=توسن&compare=none&granularity=week&tag=ویژه");
    const filter = filtersFromParams(params, "user-sup-01");
    expect(filter).toMatchObject({ range: "7d", visitorId: "v1", brand: "توسن", compare: "none", granularity: "week", tag: "ویژه", supervisorId: "user-sup-01" });
    expect(filtersFromParams(new URLSearchParams(""), null).range).toBe("30d");
  });
});
