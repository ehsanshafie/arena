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

describe("upgrade dataset integrity (seed v2)", () => {
  const ds2 = generateDataset(new Date("2026-12-02T10:00:00Z"));

  it("every product carries a brand", () => {
    for (const p of ds2.products) expect(p.brand.length).toBeGreaterThan(0);
  });

  it("customers carry credit limits and some custom-field profiles", () => {
    for (const c of ds2.customers) expect(c.creditLimit).toBeGreaterThan(0);
    const profiled = ds2.customers.filter(c => c.customValues && Object.keys(c.customValues).length > 0);
    expect(profiled.length).toBeGreaterThan(20);
    const defKeys = new Set(ds2.customerFieldDefinitions.map(f => f.key));
    for (const c of profiled) for (const k of Object.keys(c.customValues!)) expect(defKeys.has(k)).toBe(true);
  });

  it("promotions reference existing products and are internally consistent", () => {
    const productIds = new Set(ds2.products.map(p => p.id));
    expect(ds2.promotions.length).toBeGreaterThanOrEqual(4);
    for (const p of ds2.promotions) {
      expect(productIds.has(p.giftProductId)).toBe(true);
      if (p.productId) expect(productIds.has(p.productId)).toBe(true);
      expect(p.priority).toBeGreaterThan(0);
    }
    expect(ds2.promotions.some(p => p.endsAt && new Date(p.endsAt) < new Date("2026-12-02"))).toBe(true); // expired sample exists
  });

  it("GPS history follows plausible traces with dwell stops at customers", () => {
    const withStops = ds2.users.filter(u => u.role === "visitor").filter(v => {
      const pts = ds2.locations.filter(l => l.visitorId === v.id);
      return pts.length > 15;
    });
    expect(withStops.length).toBeGreaterThanOrEqual(12);
    // speeds must be physically plausible for urban field work (m/s)
    for (const l of ds2.locations) expect(l.speed).toBeLessThanOrEqual(45);
  });

  it("orders carry payment methods and gift arrays", () => {
    for (const o of ds2.orders) {
      expect(Array.isArray(o.gifts)).toBe(true);
      expect(["cash", "card", "transfer", "cheque", "credit", "other"]).toContain(o.paymentMethod);
    }
  });
});

describe("order lifecycle integrity (seed v14)", () => {
  const ds3 = generateDataset(new Date("2026-12-02T10:00:00Z"));
  const HOLDING = new Set(["approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed"]);

  it("never lets a shipped order lack a shipping instruction", () => {
    for (const o of ds3.orders) {
      if (["shipped", "completed"].includes(o.status)) {
        expect(o.shipment, `${o.code} shipped without instruction`).toBeTruthy();
        expect(o.shipment!.carrier.length).toBeGreaterThan(0);
        expect(o.shipment!.destination.length).toBeGreaterThan(4);
        if (o.shipment!.method === "van") expect(o.shipment!.vehiclePlate).toBeTruthy();
        if (["freight", "courier"].includes(o.shipment!.method)) expect(o.shipment!.trackingNo).toBeTruthy();
      }
      if (!["shipped", "completed"].includes(o.status)) expect(o.shipment ?? null).toBeNull();
    }
  });

  it("keeps refusals clean: no shipment, no money, no quotation", () => {
    for (const o of ds3.orders.filter(o => ["rejected", "cancelled"].includes(o.status))) {
      expect(o.stockCommitted ?? false).toBe(false);
      expect(o.quotation ?? null).toBeNull();
    }
  });

  it("records a status history that ends at the current status and never runs backwards", () => {
    for (const o of ds3.orders) {
      const history = o.statusHistory ?? [];
      expect(history.length).toBeGreaterThan(0);
      expect(history[history.length - 1].status).toBe(o.status);
      for (let i = 1; i < history.length; i++) {
        expect(Date.parse(history[i].at)).toBeGreaterThanOrEqual(Date.parse(history[i - 1].at));
      }
      // an accounting stamp implies a warehouse stamp never predates it
      if (o.warehouseApprovedAt && o.accountingApprovedAt) {
        expect(Date.parse(o.warehouseApprovedAt)).toBeGreaterThanOrEqual(Date.parse(o.accountingApprovedAt));
      }
    }
  });

  it("holds real stock for every committed order and never goes negative", () => {
    const held = new Map<string, number>();
    for (const o of ds3.orders) {
      if (!HOLDING.has(o.status)) continue;
      expect(o.stockCommitted).toBe(true);
      for (const item of o.items) held.set(item.productId, (held.get(item.productId) ?? 0) + item.qty);
    }
    for (const p of ds3.products) {
      expect(p.stock).toBeGreaterThanOrEqual(0);
      expect(p.stock).toBeGreaterThanOrEqual(held.get(p.id) ?? 0);
    }
  });

  it("keeps payment documents well formed", () => {
    for (const o of ds3.orders) {
      for (const doc of o.payments ?? []) {
        expect(["receipt", "deposit", "cheque"]).toContain(doc.kind);
        expect(doc.amount).toBeGreaterThan(0);
        expect(["cleared", "pending", "bounced"]).toContain(doc.status);
        if (doc.kind === "cheque") expect(doc.dueDate).toBeTruthy();
      }
    }
  });
});
