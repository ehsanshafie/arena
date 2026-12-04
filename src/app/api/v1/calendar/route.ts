import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { fail, ok, withErrors } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/server-auth";
import { isDateKey } from "@/lib/visit-planning";
import { buildProjectCalendar, calendarPeople } from "@/lib/project-calendar";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const from = req.nextUrl.searchParams.get("from") ?? "", to = req.nextUrl.searchParams.get("to") ?? "", personId = req.nextUrl.searchParams.get("personId");
  if (!isDateKey(from) || !isDateKey(to) || from > to || Date.parse(to) - Date.parse(from) > 62 * 86400000) return fail(422, "INVALID_RANGE", "بازهٔ تقویم نامعتبر است");
  if (personId && !calendarPeople(demoStore.data, auth.session).some(u => u.id === personId)) return fail(403, "FORBIDDEN", "این فرد در محدودهٔ دسترسی شما نیست");
  return ok(buildProjectCalendar(demoStore.data, auth.session, from, to, personId));
});
