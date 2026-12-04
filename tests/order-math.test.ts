import { describe, it, expect } from "vitest";
import { computeLineTotal, computeLineDiscount, computeOrderTotals, checkDiscountPermission, DISCOUNT_LIMIT_PCT } from "@/lib/order-math";

describe("order-math / integer Rial calculations", () => {
  it("computes line totals with a single rounding step (no float drift)", () => {
    // 3 × 9900 @ 33.33% → round(3*9900*(100-33.33))/100 — single rounding
    expect(computeLineTotal(3, 9900, 33.33)).toBe(Math.round(3 * 9900 * (100 - 33.33) / 100));
    expect(computeLineTotal(10, 100_000, 0)).toBe(1_000_000);
    expect(computeLineTotal(7, 49_000, 100)).toBe(0);
  });

  it("discount totals are integer Rials and consistent with line totals", () => {
    const items = [
      { productId: "a", qty: 2, unitPrice: 125_000, discountPct: 10 },
      { productId: "b", qty: 1, unitPrice: 999_999, discountPct: 33 },
    ];
    const totals = computeOrderTotals(items);
    expect(totals.subtotal).toBe(2 * 125_000 + 999_999);
    expect(totals.discountTotal).toBe(computeLineDiscount(2, 125_000, 10) + computeLineDiscount(1, 999_999, 33));
    expect(totals.total).toBe(totals.lineTotals.reduce((s, n) => s + n, 0));
    expect(totals.total).toBe(totals.subtotal - totals.discountTotal);
    // all integers
    expect(Number.isInteger(totals.subtotal)).toBe(true);
    expect(Number.isInteger(totals.discountTotal)).toBe(true);
    expect(Number.isInteger(totals.total)).toBe(true);
  });

  it("rejects invalid input (negative qty, discount > 100)", () => {
    expect(() => computeLineTotal(-1, 100, 0)).toThrow();
    expect(() => computeLineTotal(1, 100, 101)).toThrow();
  });

  it("enforces per-role discount ceilings", () => {
    expect(DISCOUNT_LIMIT_PCT.visitor).toBe(10);
    expect(DISCOUNT_LIMIT_PCT.sales_supervisor).toBe(30);
    expect(DISCOUNT_LIMIT_PCT.general_manager).toBe(100);
    expect(DISCOUNT_LIMIT_PCT.operations_manager).toBe(0);
    const items = [{ productId: "a", qty: 1, unitPrice: 100_000, discountPct: 15 }];
    expect(checkDiscountPermission(items, "visitor").ok).toBe(false);
    expect(checkDiscountPermission(items, "visitor").offending?.productId).toBe("a");
    expect(checkDiscountPermission(items, "sales_supervisor").ok).toBe(true);
    expect(checkDiscountPermission(items, "general_manager").ok).toBe(true);
  });
});
