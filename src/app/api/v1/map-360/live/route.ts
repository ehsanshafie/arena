import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import { fail, ok, withErrors } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/server-auth";
import { buildMapLive, permittedMapVisitors } from "@/lib/map-live";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "map.view"); if ("response" in auth) return auth.response;
  const visitorId = req.nextUrl.searchParams.get("visitorId");
  if (visitorId && !permittedMapVisitors(demoStore.data, auth.session).some(v => v.id === visitorId)) return fail(403, "FORBIDDEN", "ویزیتور خارج از محدودهٔ دسترسی است");
  return ok(buildMapLive(demoStore.data, auth.session, visitorId));
});
