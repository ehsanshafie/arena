import { NextRequest } from "next/server";
import { ok, withErrors, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const ds = demoStore.data;
  const l = listQuery(ds.attendance as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (a, sp) => {
      const v = sp.get("visitor_id"); if (v && a.visitorId !== v) return false;
      const d = sp.get("date"); if (d && a.date !== d) return false;
      const st = sp.get("status"); if (st && a.status !== st) return false;
      return true;
    },
    sortDefault: "date", perPageDefault: 40,
  });
  const todayIso = new Date().toISOString().slice(0, 10);
  const today = ds.attendance.filter(a => a.date === todayIso);
  const lateCount = today.filter(a => a.status === "late").length;
  return ok({ items: l.items, summary: { totalRecords: ds.attendance.length, todayPresent: today.length, todayLate: lateCount, gpsVerifiedToday: today.filter(a => a.gpsVerified).length } }, apiMeta(l));
});
