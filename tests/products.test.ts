import { describe, expect, it } from "vitest";
import { createProductSchema, normalizeProductSku, updateProductSchema } from "@/lib/products";

describe("product master validation", () => {
  it("trims names and normalizes SKU while accepting integer Rial prices", () => {
    const result = createProductSchema.parse({
      sku: "  lamp-100 ", name: "  لامپ LED  ", category: " روشنایی ", unit: " عدد ",
      price: 125_000, stock: 12, brand: " چراغستان ", wholesalePrice: 112_000, keyAccountPrice: null,
    });
    expect(result).toMatchObject({
      sku: "LAMP-100", name: "لامپ LED", category: "روشنایی", unit: "عدد", brand: "چراغستان",
      price: 125_000, stock: 12, wholesalePrice: 112_000, keyAccountPrice: null,
    });
  });

  it("rejects blank identifiers, negative stock and fractional currency", () => {
    const base = { sku: "X-1", name: "محصول", category: "دسته", unit: "عدد", price: 100, stock: 0 };
    expect(createProductSchema.safeParse({ ...base, sku: " " }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...base, stock: -1 }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...base, price: 12.5 }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...base, wholesalePrice: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(false);
  });

  it("allows clearing optional tier prices and rejects an empty patch", () => {
    expect(updateProductSchema.parse({ wholesalePrice: null })).toEqual({ wholesalePrice: null });
    expect(updateProductSchema.safeParse({}).success).toBe(false);
  });

  it("compares SKU values case-insensitively", () => {
    expect(normalizeProductSku(" Lamp-100 ")).toBe(normalizeProductSku("lamp-100"));
  });
});
