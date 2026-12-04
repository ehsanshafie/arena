import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { fail, ok, withErrors } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/server-auth";
import { isDateKey, shiftDay } from "@/lib/visit-planning";
import { tehranDateKey } from "@/lib/attendance";
import { buildMap360 } from "@/lib/map-360";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "map.view"); if ("response" in auth) return auth.response;
  const p = req.nextUrl.searchParams, today = tehranDateKey(new Date());
  const from = p.get("from") || shiftDay(today, -29), to = p.get("to") || today;
  if (!isDateKey(from) || !isDateKey(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 366) return fail(422, "INVALID_RANGE", "بازهٔ تاریخ نامعتبر است؛ حداکثر ۳۶۷ روز انتخاب کنید");
  const visitorId = p.get("visitorId");
  const permitted = demoStore.data.users.some(u => u.id === visitorId && u.role === "visitor" && (auth.session.role === "general_manager" || auth.session.role === "operations_manager" || (auth.session.role === "sales_supervisor" ? u.supervisorId === auth.session.userId : u.id === auth.session.userId)));
  if (visitorId && !permitted) return fail(403, "FORBIDDEN", "ویزیتور خارج از محدودهٔ دسترسی است");
  return ok(buildMap360(demoStore.data, auth.session, from, to, visitorId));
});
