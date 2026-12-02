import { ok, withErrors } from "@/lib/api-helpers";
import { resetDemoData } from "@/infrastructure/mock/store";

export const POST = withErrors(async () => {
  const ds = resetDemoData();
  return ok({ reset: true, customers: ds.customers.length, orders: ds.orders.length, visits: ds.visits.length, generatedAt: ds.generatedAt });
});
