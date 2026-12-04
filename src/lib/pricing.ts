// Customer price lists — server-authoritative price resolution.
// The client previews with the same pure function; the server always re-resolves.
import type { PriceTier, Product } from "./types";

/** Resolve the unit price for a customer's tier, falling back down the chain. Integer Rials. */
export function resolveUnitPrice(product: Pick<Product, "price" | "wholesalePrice" | "keyAccountPrice">, tier: PriceTier): number {
  if (tier === "key_account") return product.keyAccountPrice ?? product.wholesalePrice ?? product.price;
  if (tier === "wholesale") return product.wholesalePrice ?? product.price;
  return product.price;
}

export const PRICE_TIER_SHORT: Record<PriceTier, string> = {
  retail: "خرده",
  wholesale: "عمده",
  key_account: "کلیدی",
};
