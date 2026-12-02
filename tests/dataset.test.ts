import { describe, it, expect } from "vitest";
import { generateDataset } from "@/infrastructure/mock/generator";

const ds = generateDataset(new Date("2026-12-02T10:00:00Z"));

describe("demo dataset integrity", () => {
  it("contains the required entity volumes", () => {
    expect(ds.users.filter(u => u.role === "visitor").length).toBeGreaterThanOrEqual(12);
    expect(ds.users.filter(u => u.role === "sales_supervisor").length).toBeGreaterThanOrEqual(3);
    expect(ds.customers.length).toBeGreaterThanOrEqual(150);
    expect(ds.products.length).toBeGreaterThanOrEqual(30);
    expect(ds.territories.length).toBeGreaterThanOrEqual(8);
    expect(ds.routes.length).toBeGreaterThanOrEqual(12);
    expect(ds.orders.length).toBeGreaterThanOrEqual(40);
    expect(ds.locations.length).toBeGreaterThanOrEqual(100);
    expect(ds.tasks.length).toBeGreaterThanOrEqual(20);
    expect(ds.notifications.length).toBeGreaterThanOrEqual(15);
    expect(ds.attendance.length).toBeGreaterThanOrEqual(30);
  });

  it("has consistent relationships between entities", () => {
    const userIds = new Set(ds.users.map(u => u.id));
    const customerIds = new Set(ds.customers.map(c => c.id));
    const productIds = new Set(ds.products.map(p => p.id));
    const territoryIds = new Set(ds.territories.map(t => t.id));

    for (const o of ds.orders) {
      expect(customerIds.has(o.customerId)).toBe(true);
      expect(userIds.has(o.visitorId)).toBe(true);
      expect(o.total).toBeGreaterThan(0);
      for (const item of o.items) expect(productIds.has(item.productId)).toBe(true);
    }
    for (const v of ds.visits) {
      expect(userIds.has(v.visitorId)).toBe(true);
      expect(customerIds.has(v.customerId)).toBe(true);
    }
    for (const r of ds.routes) {
      expect(userIds.has(r.visitorId)).toBe(true);
      for (const s of r.stops) expect(customerIds.has(s.customerId)).toBe(true);
    }
    for (const c of ds.customers) {
      expect(territoryIds.has(c.territoryId!)).toBe(true);
      expect(userIds.has(c.assignedVisitorId!)).toBe(true);
    }
    for (const t of ds.territories) expect(t.polygon.length).toBeGreaterThanOrEqual(3);
  });

  it("uses geographically plausible coordinates for Isfahan", () => {
    for (const c of ds.customers) {
      if (c.lat == null) continue;
      expect(c.lat).toBeGreaterThan(32.4); expect(c.lat).toBeLessThan(32.95);
      expect(c.lng).toBeGreaterThan(51.4); expect(c.lng).toBeLessThan(51.9);
    }
  });

  it("has unique phone numbers", () => {
    const phones = ds.customers.flatMap(c => c.phones);
    expect(new Set(phones).size).toBe(phones.length);
  });
});
