// ─── «داشبورد پورسانت و تارگت» ───
// GET /api/v1/commissions/dashboard?period=YYYY-MM&visitorId=…
//
// One payload for every role:
//   • visitor    → only their own numbers (the server never leaks another visitor's pay)
//   • supervisor → their team, plus per-visitor detail on demand
//   • managers   → everyone
// It answers three questions at once: «چقدر فروختم؟»، «چقدر پورسانت گرفتم؟»،
// «چقدر تا تارگت مانده؟» — for the salesperson *and* for each shop.
// All computation lives in `buildCommissionDashboard` so it is unit-tested without HTTP.
import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, sessionCanView } from "@/lib/server-auth";
import { buildCommissionDashboard, CommissionScopeError } from "@/lib/commissions-dashboard";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanView(auth.session, "commissions")) {
    return fail(403, "FORBIDDEN", "دسترسی به بخش پورسانت و تارگت بسته شده است");
  }

  const sp = req.nextUrl.searchParams;
  const period = sp.get("period");
  if (period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return fail(422, "INVALID_PERIOD", "ماه انتخاب‌شده معتبر نیست");

  try {
    const payload = buildCommissionDashboard(demoStore.data, auth.session, {
      period, visitorId: sp.get("visitorId"),
    });
    return ok(payload);
  } catch (error) {
    if (error instanceof CommissionScopeError) return fail(403, "FORBIDDEN", error.message);
    throw error;
  }
});
