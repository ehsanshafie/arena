// Demo-only: reseed the deterministic dataset. Disabled unless the mock provider is active.
// In any real deployment (DATA_PROVIDER != mock) this endpoint is inert — production data is Laravel's.
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { resetDemoData } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";
import { NextRequest } from "next/server";

export const POST = withErrors(async (req: NextRequest) => {
  if ((process.env.DATA_PROVIDER ?? "mock").toLowerCase() !== "mock") {
    return fail(403, "DEMO_DISABLED", "ریست دمو در حالت اتصال به بک‌اند واقعی غیرفعال است");
  }
  if (process.env.DEMO_RESET_ENABLED === "false") {
    return fail(403, "DEMO_DISABLED", "ریست دمو توسط پیکربندی سرور غیرفعال شده است");
  }
  const auth = requirePermission(req, "demo.reset"); // general_manager only
  if ("response" in auth) return auth.response;
  const ds = resetDemoData();
  return ok({ reset: true, customers: ds.customers.length, orders: ds.orders.length, visits: ds.visits.length, generatedAt: ds.generatedAt });
});
