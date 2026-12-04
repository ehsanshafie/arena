// Geofence engine — pure, deterministic, unit-tested.
// Hysteresis-based arrival/departure detection per customer site:
//  - A customer is "inside" only after N CONSECUTIVE observations within radiusM.
//  - It becomes "outside" again only after M CONSECUTIVE observations beyond the radius.
//  - Single samples never flip state; GPS noise cannot create enter/exit flicker.
//  - Samples with known accuracy worse than maxAccuracyM are IGNORED for state purposes
//    (they neither advance nor break a streak). Missing accuracy is tolerated (unknown ≠ bad).
//  - Works on whatever records it is given; in this demo those are SIMULATED records.
import { haversineM } from "@/infrastructure/maps/geo";
import type { LocationRecord } from "./types";

export interface GeofenceConfig {
  radiusM: number;
  enterObservations: number;
  exitObservations: number;
  /** ignore samples whose reported accuracy exceeds this many meters */
  maxAccuracyM: number;
}
export const DEFAULT_GEOFENCE: GeofenceConfig = { radiusM: 80, enterObservations: 3, exitObservations: 3, maxAccuracyM: 100 };

export interface GeofenceEvent {
  type: "entered" | "exited";
  customerId: string;
  customerName: string | null;
  ts: string;
  /** distance of the decisive observation to the customer site */
  distanceM: number;
  /** consecutive observations that produced this transition */
  streak: number;
  /** stop/visit relevance note — a geofence event is NEVER proof of a visit */
  note: string;
}

interface Site { id: string; name?: string | null; lat: number | null; lng: number | null }

export function computeGeofenceEvents(
  records: LocationRecord[],
  sites: Site[],
  cfg: GeofenceConfig = DEFAULT_GEOFENCE,
): GeofenceEvent[] {
  const activeSites = sites.filter(s => s.lat != null && s.lng != null && Number.isFinite(s.lat) && Number.isFinite(s.lng));
  const sorted = [...records].sort((a, b) => a.ts.localeCompare(b.ts));
  const events: GeofenceEvent[] = [];

  for (const site of activeSites) {
    let inside = false;
    let inRun = 0, outRun = 0;
    for (const rec of sorted) {
      if (!Number.isFinite(rec.lat) || !Number.isFinite(rec.lng)) continue;
      if (rec.accuracyMeters != null && rec.accuracyMeters > cfg.maxAccuracyM) continue; // ignored for state
      const d = haversineM([rec.lng, rec.lat], [site.lng as number, site.lat as number]);
      const isIn = d <= cfg.radiusM;
      if (isIn) {
        inRun += 1; outRun = 0;
        if (!inside && inRun >= cfg.enterObservations) {
          inside = true;
          events.push({ type: "entered", customerId: site.id, customerName: site.name ?? null, ts: rec.ts, distanceM: Math.round(d), streak: inRun, note: "ورود به حریم — به‌معنی ویزیت نیست" });
        }
      } else {
        outRun += 1; inRun = 0;
        if (inside && outRun >= cfg.exitObservations) {
          inside = false;
          events.push({ type: "exited", customerId: site.id, customerName: site.name ?? null, ts: rec.ts, distanceM: Math.round(d), streak: outRun, note: "خروج از حریم" });
        }
      }
    }
  }
  events.sort((a, b) => a.ts.localeCompare(b.ts));
  return events;
}
