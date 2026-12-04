import { expect, it } from "vitest";
import { normalizeOrderSearch } from "@/lib/order-entry";
it("normalizes Persian and Arabic digits and letter variants for catalog search", () => {
  expect(normalizeOrderSearch("  كابل SKU-۱۲٣ ")).toBe("کابل sku-123");
  expect(normalizeOrderSearch("يک" )).toBe("یک");
});
