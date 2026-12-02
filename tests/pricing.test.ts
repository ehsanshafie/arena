import { describe, it, expect } from "vitest";
import { resolveUnitPrice } from "@/lib/pricing";

const p = { price: 100_000, wholesalePrice: 92_000, keyAccountPrice: 85_000 };
describe("pricing / customer price lists", () => {
  it("resolves per tier with fallback chain", () => {
    expect(resolveUnitPrice(p, "retail")).toBe(100_000);
    expect(resolveUnitPrice(p, "wholesale")).toBe(92_000);
    expect(resolveUnitPrice(p, "key_account")).toBe(85_000);
    expect(resolveUnitPrice({ price: 100_000, wholesalePrice: 92_000 }, "key_account")).toBe(92_000); // no key price → wholesale
    expect(resolveUnitPrice({ price: 100_000 }, "key_account")).toBe(100_000); // nothing → catalog
    expect(resolveUnitPrice({ price: 100_000 }, "wholesale")).toBe(100_000);
  });
});
