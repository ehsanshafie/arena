import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { computeGeofenceEvents, DEFAULT_GEOFENCE } from "@/lib/geofence";

// Geofence enter/exit events derived from stored (demo-simulated) location records.
// Pure function of the records — same records ⇒ same events. Never presented as proof of a visit.
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const visitorId = req.nextUrl.searchParams.get("visitorId");
  const scope = documentScope(ds, auth.session);
  const records = ds.locations.filter(r => scope.allowedOwner(r.visitorId) && (!visitorId || r.visitorId === visitorId));
  const sites = ds.customers.filter(c => scope.customer(c) && c.lat != null && c.lng != null).map(c => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng }));
  const events = computeGeofenceEvents(records, sites, DEFAULT_GEOFENCE);
  return ok({ events: events.slice(0, 200), config: DEFAULT_GEOFENCE, note: "مشتق‌شده از دادهٔ شبیه‌سازی‌شدهٔ دمو؛ رویداد ورود/خروج به‌معنی ویزیت نیست" });
});
