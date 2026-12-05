import { ATTENDANCE_TIMEZONE, tehranDateKey } from "@/lib/attendance";
import { detectStops, DEFAULT_MAX_GAP_MIN } from "@/lib/geo-intel";
import { canPlanCustomer } from "@/lib/visit-planning";
import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import type { DemoDataset, User } from "@/lib/types";
import type { ServerSession } from "@/lib/server-auth";

export type MapMetric = "customers" | "sales" | "visits" | "balance";
export interface MapCustomer { id: string; name: string; category: string; address: string; lat: number | null; lng: number | null; territoryId: string | null; balance: number; sales: number; orderCount: number; completedVisits: number; plannedVisits: number; nextVisit: string | null; lastVisit: string | null }
export interface Map360Data {
  range: { from: string; to: string; timezone: string }; scope: "self" | "team" | "all";
  visitors: Array<{ id: string; name: string }>;
  territories: Array<{ id: string; name: string; color: string; polygon: [number, number][]; sales: number; customerCount: number }>;
  customers: MapCustomer[];
  tracks: Array<{ visitorId: string; visitorName: string; points: [number, number][]; start: string; end: string }>;
  stops: Array<{ visitorId: string; visitorName: string; lat: number; lng: number; startTs: string; endTs: string; durationSec: number; confidence: string; samples: number }>;
  routes: Array<{ id: string; visitorName: string; date: string; points: [number, number][] }>;
  totals: { customers: number; located: number; sales: number; balance: number; completedVisits: number; plannedVisits: number; orderCount: number };
}
const validPoint = (lat: number | null, lng: number | null): lat is number => lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const inRange = (at: string | null, from: string, to: string) => !!at && Number.isFinite(Date.parse(at)) && tehranDateKey(new Date(at)) >= from && tehranDateKey(new Date(at)) <= to;

/** Demo analytics. Sales = approved/processing/completed, by order creation; balance = current snapshot. */
export function buildMap360(ds: DemoDataset, session: ServerSession, from: string, to: string, visitorFilter: string | null): Map360Data {
  const scope = session.role === "visitor" ? "self" : session.role === "sales_supervisor" ? "team" : "all";
  const permitted = ds.users.filter(u => u.role === "visitor" && (scope === "all" || (scope === "self" ? u.id === session.userId : u.supervisorId === session.userId)));
  const visitors = visitorFilter ? permitted.filter(v => v.id === visitorFilter) : permitted;
  const ids = new Set(visitors.map(v => v.id));
  const self = scope === "self" ? permitted[0] : undefined;
  const linked = new Set([...ds.visits.filter(v => ids.has(v.visitorId)).map(v => v.customerId), ...ds.orders.filter(o => ids.has(o.visitorId)).map(o => o.customerId)]);
  const customers = ds.customers.filter(c => {
    if (self) return canPlanCustomer(self, c);
    if (scope === "self") return false;
    return scope === "all" && !visitorFilter ? true : (!!c.assignedVisitorId && ids.has(c.assignedVisitorId)) || linked.has(c.id);
  });
  const customerIds = new Set(customers.map(c => c.id));
  const visits = ds.visits.filter(v => ids.has(v.visitorId) && customerIds.has(v.customerId));
  const orders = ds.orders.filter(o => ids.has(o.visitorId) && customerIds.has(o.customerId) && CONFIRMED_SALE_STATUSES.includes(o.status) && inRange(o.createdAt, from, to));
  const resultCustomers = customers.map(c => {
    const cv = visits.filter(v => v.customerId === c.id);
    const co = orders.filter(o => o.customerId === c.id);
    const completed = cv.filter(v => v.status === "completed" && inRange(v.completedAt, from, to));
    const planned = cv.filter(v => ["planned", "assigned"].includes(v.status) && inRange(v.plannedAt, from, to));
    return { id: c.id, name: c.name, category: c.category, address: c.address, lat: c.lat, lng: c.lng, territoryId: c.territoryId, balance: Math.max(0, c.outstandingBalance || 0), sales: co.reduce((n, o) => n + o.total, 0), orderCount: co.length, completedVisits: completed.length, plannedVisits: planned.length, nextVisit: planned.map(v => v.plannedAt).sort()[0] ?? null, lastVisit: completed.map(v => v.completedAt!).sort().at(-1) ?? null };
  });
  const territoryIds = new Set(resultCustomers.map(c => c.territoryId).filter(Boolean));
  const territories = ds.territories.filter(t => scope === "all" && !visitorFilter || territoryIds.has(t.id)).map(t => {
    const tc = resultCustomers.filter(c => c.territoryId === t.id);
    return { id: t.id, name: t.name, color: t.color, polygon: t.polygon, sales: tc.reduce((n, c) => n + c.sales, 0), customerCount: tc.length };
  });
  const tracks: Map360Data["tracks"] = [], stops: Map360Data["stops"] = [];
  for (const visitor of visitors) {
    const records = ds.locations.filter(l => l.visitorId === visitor.id && inRange(l.ts, from, to) && validPoint(l.lat, l.lng)).sort((a, b) => a.ts.localeCompare(b.ts));
    let group: typeof records = [];
    const flush = () => { if (group.length > 1) tracks.push({ visitorId: visitor.id, visitorName: visitor.name, points: group.map(p => [p.lng, p.lat]), start: group[0].ts, end: group[group.length - 1].ts }); group = []; };
    for (const record of records) { if (group.length && Date.parse(record.ts) - Date.parse(group[group.length - 1].ts) > DEFAULT_MAX_GAP_MIN * 60000) flush(); group.push(record); }
    flush();
    stops.push(...detectStops(records).map(s => ({ visitorId: visitor.id, visitorName: visitor.name, lat: s.lat, lng: s.lng, startTs: s.startTs, endTs: s.endTs, durationSec: s.durationSec, confidence: s.confidence, samples: s.samples })));
  }
  const routes: Map360Data["routes"] = [];
  for (const route of ds.routes.filter(r => ids.has(r.visitorId) && r.date.slice(0, 10) >= from && r.date.slice(0, 10) <= to && r.status !== "cancelled")) {
    let points: [number, number][] = [], segment = 0;
    const flush = () => { if (points.length > 1) routes.push({ id: `${route.id}-${segment++}`, visitorName: visitors.find(v => v.id === route.visitorId)?.name ?? "", date: route.date, points }); points = []; };
    for (const stop of [...route.stops].sort((a,b) => a.sequence - b.sequence)) {
      const c = customers.find(c => c.id === stop.customerId);
      if (c && validPoint(c.lat, c.lng)) points.push([c.lng!, c.lat!]); else flush();
    }
    flush();
  }
  return { range: { from, to, timezone: ATTENDANCE_TIMEZONE }, scope, visitors: permitted.map(({ id, name }: User) => ({ id, name })), territories, customers: resultCustomers, tracks, stops, routes, totals: { customers: resultCustomers.length, located: resultCustomers.filter(c => validPoint(c.lat, c.lng)).length, sales: resultCustomers.reduce((n,c) => n+c.sales,0), balance: resultCustomers.reduce((n,c) => n+c.balance,0), completedVisits: resultCustomers.reduce((n,c) => n+c.completedVisits,0), plannedVisits: resultCustomers.reduce((n,c) => n+c.plannedVisits,0), orderCount: resultCustomers.reduce((n,c) => n+c.orderCount,0) } };
}
