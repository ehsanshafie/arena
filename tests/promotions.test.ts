import { describe, it, expect } from "vitest";
import { evaluatePromotions, type PromoCartLine } from "@/lib/promotions";
import type { Promotion, Product } from "@/lib/types";

const productById = new Map<string, Pick<Product, "id" | "price">>([
  ["p-wire", { id: "p-wire", price: 100_000 }],
  ["p-lamp", { id: "p-lamp", price: 90_000 }],
  ["p-panel", { id: "p-panel", price: 385_000 }],
  ["p-wall", { id: "p-wall", price: 640_000 }],
]);

const line = (productId: string, category: string, brand: string, qty: number, unitPrice = 100_000): PromoCartLine =>
  ({ productId, category, brand, qty, unitPrice });

const promo = (over: Partial<Promotion>): Promotion => ({
  id: "promo-x", name: "تست", description: "", kind: "buy_x_get_y",
  priority: 10, active: true, startsAt: null, endsAt: null,
  giftProductId: "p-lamp", giftQty: 1, ...over,
});

describe("promotions / free goods engine", () => {
  it("grants one gift per qualifying block (buy 10 → 1, buy 25 → 2)", () => {
    const p = promo({ id: "a", productId: "p-wire", buyQty: 10, giftQty: 1 });
    const r1 = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [p], productById);
    expect(r1.applied).toHaveLength(1);
    expect(r1.applied[0].giftQty).toBe(1);
    const r2 = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 25)], [p], productById);
    expect(r2.applied[0].giftQty).toBe(2);
    expect(r2.applied[0].totalGiftValue).toBe(180_000);
  });

  it("reports remaining units to qualify when below threshold", () => {
    const p = promo({ productId: "p-wire", buyQty: 10, giftQty: 1 });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 6)], [p], productById);
    expect(r.applied).toHaveLength(0);
    expect(r.hints).toHaveLength(1);
    expect(r.hints[0].remainingUnits).toBe(4);
  });

  it("skips expired promotions with an explicit reason", () => {
    const p = promo({ productId: "p-wire", buyQty: 2, endsAt: "2025-09-01T00:00:00.000Z" });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 100)], [p], productById, new Date("2026-12-02"));
    expect(r.applied).toHaveLength(0);
    expect(r.skipped[0].reason).toBe("expired");
  });

  it("higher priority consumes trigger quantity before lower priority promos", () => {
    const high = promo({ id: "high", priority: 20, productId: "p-wire", buyQty: 10, giftQty: 1, giftProductId: "p-lamp" });
    const low = promo({ id: "low", priority: 5, brand: "سیمند", kind: "brand_gift", buyQty: 5, giftQty: 1, giftProductId: "p-panel" });
    // 10 units of سیم: high promo consumes all 10 (1 gift), brand promo finds 0 remaining → hint, no gift
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [low, high], productById);
    expect(r.applied.map(a => a.promotion.id)).toEqual(["high"]);
    expect(r.hints.some(h => h.promotion.id === "low")).toBe(true);
  });

  it("prevents two promotions granting the same gift (conflict_gift)", () => {
    const first = promo({ id: "first", priority: 20, productId: "p-wire", buyQty: 5, giftProductId: "p-lamp" });
    const second = promo({ id: "second", priority: 10, category: "روشنایی", kind: "category_gift", buyQty: 5, giftProductId: "p-lamp" });
    // p-lamp pool is untouched by the wire promo, so the category promo qualifies but must
    // not grant the same gift again → explicit conflict_gift skip.
    const r = evaluatePromotions(
      [line("p-wire", "سیم و کابل", "سیمند", 10), line("p-lamp", "روشنایی", "نوریا", 10)],
      [second, first], productById);
    expect(r.applied.map(a => a.promotion.id)).toEqual(["first"]);
    expect(r.skipped.some(s => s.promotion.id === "second" && s.reason === "conflict_gift")).toBe(true);
  });

  it("higher-priority promo consumes the shared quantity pool (no double-dip)", () => {
    const first = promo({ id: "first", priority: 20, productId: "p-wire", buyQty: 5, giftProductId: "p-lamp" });
    const second = promo({ id: "second", priority: 10, category: "سیم و کابل", kind: "category_gift", buyQty: 5, giftProductId: "p-panel" });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [second, first], productById);
    expect(r.applied.map(a => a.promotion.id)).toEqual(["first"]);
    expect(r.hints.some(h => h.promotion.id === "second" && h.remainingUnits === 5)).toBe(true);
  });

  it("buy_value_get_gift triggers on category subtotal and reports value remaining otherwise", () => {
    const p = promo({ id: "val", kind: "buy_value_get_gift", category: "روشنایی", minValue: 100_000_000, giftProductId: "p-wall", giftQty: 1 });
    const low = evaluatePromotions([line("p-lamp", "روشنایی", "نوریا", 2, 90_000)], [p], productById);
    expect(low.hints[0]?.remainingValue).toBe(100_000_000 - 180_000);
    const high = evaluatePromotions([line("p-lamp", "روشنایی", "نوریا", 2000, 90_000)], [p], productById);
    expect(high.applied).toHaveLength(1);
    expect(high.applied[0].totalGiftValue).toBe(640_000);
  });
});


describe("promotions / tiers & stacking rules", () => {
  it("deepest qualified quantity tier wins (single grant, not cumulative)", () => {
    const p = promo({ id: "tiered", productId: "p-wire", buyQty: null, tiers: [
      { minQty: 10, giftQty: 1 },
      { minQty: 25, giftQty: 3 },
      { minQty: 50, giftQty: 7 },
    ] });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 30)], [p], productById);
    expect(r.applied).toHaveLength(1);
    expect(r.applied[0].giftQty).toBe(3);           // tier 25, not 1+3
    expect(r.applied[0].consumedQty).toBe(25);       // consumes the tier threshold
  });

  it("tier hint reports distance to the NEXT tier only", () => {
    const p = promo({ id: "tiered2", productId: "p-wire", buyQty: null, tiers: [
      { minQty: 10, giftQty: 1 },
      { minQty: 25, giftQty: 3 },
    ] });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 12)], [p], productById);
    expect(r.applied).toHaveLength(1); // 12 ≥ 10 → applied with tier 10
    const r2 = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 6)], [p], productById);
    expect(r2.hints[0].remainingUnits).toBe(4);
  });

  it("buy_value_get_gift with value tiers grants the deepest value tier", () => {
    const p = promo({ id: "vtier", kind: "buy_value_get_gift", category: "روشنایی", minValue: null,
      tiers: [ { minValue: 100_000_000, giftQty: 1 }, { minValue: 500_000_000, giftQty: 4 } ],
      giftProductId: "p-wall", giftQty: 1 });
    const r = evaluatePromotions([line("p-lamp", "روشنایی", "نوریا", 6000, 90_000)], [p], productById);
    expect(r.applied).toHaveLength(1);
    expect(r.applied[0].giftQty).toBe(4); // 540M ≥ 500M
  });

  it("non-stackable promotion blocks all later promotions (stacking_blocked)", () => {
    const blocker = promo({ id: "blocker", priority: 50, productId: "p-wire", buyQty: 5, giftProductId: "p-lamp", stackable: false });
    const other = promo({ id: "other", priority: 10, category: "سیم و کابل", kind: "category_gift", buyQty: 5, giftProductId: "p-panel" });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [other, blocker], productById);
    expect(r.applied.map(a => a.promotion.id)).toEqual(["blocker"]);
    expect(r.skipped.some(s => s.promotion.id === "other" && s.reason === "stacking_blocked")).toBe(true);
  });

  it("every applied/skipped promotion carries a human-readable explanation", () => {
    const a = promo({ id: "x1", productId: "p-wire", buyQty: 5 });
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 4)], [a], productById);
    expect(r.hints[0].explanation.length).toBeGreaterThan(0);
    const r2 = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [a], productById);
    expect(r2.applied[0].explanation.length).toBeGreaterThan(0);
  });
});

describe("promotions / campaign limits & scope", () => {
  const ctx = (over: Record<string, unknown> = {}) => ({
    customerId: "c-1", territoryId: "t-1", visitorId: "v-1",
    usageByPromotionId: new Map<string, number>(), customerUsageByPromotionId: new Map<string, number>(),
    ...over,
  });

  it("usage_limit blocks when the campaign's total grants are exhausted", () => {
    const p = promo({ id: "ult", productId: "p-wire", buyQty: 5, usageLimitTotal: 3 });
    const usage = new Map([["ult", 3]]);
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [p], productById, new Date(), ctx({ usageByPromotionId: usage }));
    expect(r.applied).toHaveLength(0);
    expect(r.skipped[0].reason).toBe("usage_limit");
  });

  it("customer_limit blocks when this customer already used the campaign", () => {
    const p = promo({ id: "upl", productId: "p-wire", buyQty: 5, usageLimitPerCustomer: 1 });
    const usage = new Map([["upl", 1]]);
    const r = evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [p], productById, new Date(), ctx({ customerUsageByPromotionId: usage }));
    expect(r.skipped[0].reason).toBe("customer_limit");
  });

  it("campaign scoped to other customers / territories / visitors is out_of_scope", () => {
    const p = promo({ id: "sc", productId: "p-wire", buyQty: 5, customerIds: ["c-OTHER"] });
    expect(evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [p], productById, new Date(), ctx()).skipped[0].reason).toBe("out_of_scope");
    const p2 = promo({ id: "sc2", productId: "p-wire", buyQty: 5, territoryIds: ["t-OTHER"], visitorIds: ["v-OK"] });
    expect(evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [p2], productById, new Date(), ctx({ visitorId: "v-OK" })).skipped[0].reason).toBe("out_of_scope");
    const p3 = promo({ id: "sc3", productId: "p-wire", buyQty: 5, visitorIds: ["v-1"], territoryIds: ["t-1"], customerIds: ["c-1"] });
    expect(evaluatePromotions([line("p-wire", "سیم و کابل", "سیمند", 10)], [p3], productById, new Date(), ctx()).applied).toHaveLength(1);
  });
});
