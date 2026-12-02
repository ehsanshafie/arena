import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

// Read-only in the demo: campaigns are seeded/managed server-side (Laravel promotions module).
export const GET = withErrors(async () => {
  const ds = demoStore.data;
  // Enrich with resolved product names for UI display
  const productName = (id?: string | null) => ds.products.find(p => p.id === id)?.name ?? null;
  const data = ds.promotions.map(p => ({
    ...p,
    giftProductName: productName(p.giftProductId),
    triggerProductName: productName(p.productId),
  }));
  return ok(data);
});
