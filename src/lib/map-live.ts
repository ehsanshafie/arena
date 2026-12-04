import { ATTENDANCE_TIMEZONE, tehranDateKey } from "@/lib/attendance";
import { canPlanCustomer } from "@/lib/visit-planning";
import type { DemoDataset, VisitorStatus } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";

export interface MapLiveVisitor {
  id: string; name: string; initials: string; status: VisitorStatus;
  routePoints: [number, number][];
  lastSample: { lat: number; lng: number; at: string } | null;
  activeVisits: Array<{ id: string; customerName: string; startedAt: string | null }>;
}
export interface MapLiveData { asOf: string; timezone: string; visitors: MapLiveVisitor[] }
export interface MapLiveMarker { id: string; name: string; initials: string; lat: number; lng: number; source: "simulation" | "sample"; status: VisitorStatus; activeCount: number; sampleAt: string | null }
const valid = (lat: number | null, lng: number | null) => lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
export function permittedMapVisitors(ds: DemoDataset, session: ServerSession) {
  return ds.users.filter(u => u.role === "visitor" && (session.role === "visitor" ? u.id === session.userId : session.role === "sales_supervisor" ? u.supervisorId === session.userId : true));
}
/** The server supplies only authorized, explicitly demo data. No live GPS is inferred. */
export function buildMapLive(ds: DemoDataset, session: ServerSession, visitorId: string | null, now = new Date()): MapLiveData {
  const visitors = permittedMapVisitors(ds, session).filter(v => !visitorId || v.id === visitorId);
  const day = tehranDateKey(now);
  return { asOf: now.toISOString(), timezone: ATTENDANCE_TIMEZONE, visitors: visitors.map(v => {
    const allowed = (id: string) => { const c = ds.customers.find(c => c.id === id); return c && (session.role !== "visitor" || canPlanCustomer(v, c)) ? c : null; };
    const routes = ds.routes.filter(r => r.visitorId === v.id && r.date.slice(0, 10) === day && r.status !== "cancelled").sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    let points: [number, number][] = [], best: [number, number][] = [];
    for (const stop of [...(routes[0]?.stops ?? [])].sort((a,b) => a.sequence - b.sequence)) {
      const c = allowed(stop.customerId);
      if (c && valid(c.lat, c.lng)) points.push([c.lng!, c.lat!]);
      else { if (points.length > best.length) best = points; points = []; }
    }
    if (points.length > best.length) best = points;
    const last = ds.locations.filter(l => l.visitorId === v.id && valid(l.lat,l.lng) && Number.isFinite(Date.parse(l.ts)) && Date.parse(l.ts) <= now.getTime()).sort((a,b) => b.ts.localeCompare(a.ts))[0];
    const activeVisits = ds.visits.filter(visit => visit.visitorId === v.id && visit.status === "in_progress" && allowed(visit.customerId)).map(visit => ({ id: visit.id, customerName: allowed(visit.customerId)!.name, startedAt: visit.startedAt })).sort((a,b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
    return { id: v.id, name: v.name, initials: v.initials, status: v.status, routePoints: best, lastSample: last ? { lat: last.lat, lng: last.lng, at: last.ts } : null, activeVisits };
  }) };
}
/** Browser-only illustration: movement is a loop along straight route segments, not GPS. */
export function simulatedMapMarker(v: MapLiveVisitor, elapsedSeconds: number): MapLiveMarker | null {
  const points = v.routePoints;
  if (points.length) {
    const offset = [...v.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 50;
    const period = Math.max(1, points.length - 1) * 2;
    const effectiveElapsed = ["moving", "online"].includes(v.status) ? elapsedSeconds : 0;
    const step = ((Math.max(0, effectiveElapsed) / 90 + offset / 100) % period);
    const segment = Math.min(points.length - 2, Math.floor(step < points.length - 1 ? step : period - step));
    const n = Math.max(0, segment), reverse = step >= points.length - 1, normalized = reverse ? period - step : step, fraction = points.length === 1 ? 0 : Math.max(0, Math.min(1, normalized - n));
    const a = points[n], b = points[Math.min(n + 1, points.length - 1)];
    return { id: v.id, name: v.name, initials: v.initials, lat: a[1] + (b[1] - a[1]) * fraction, lng: a[0] + (b[0] - a[0]) * fraction, source: "simulation", status: v.status, activeCount: v.activeVisits.length, sampleAt: null };
  }
  return v.lastSample ? { id: v.id, name: v.name, initials: v.initials, lat: v.lastSample.lat, lng: v.lastSample.lng, source: "sample", status: v.status, activeCount: v.activeVisits.length, sampleAt: v.lastSample.at } : null;
}
