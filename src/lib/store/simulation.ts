"use client";
// Centralized DEMO simulation engine — single source for all simulated live operations.
// Components never create their own timers; they subscribe to this store.
import { create } from "zustand";
import type { ActivityEvent, VisitorStatus } from "@/lib/types";
import { buildCurvedPath, haversineM, pathLengthM, type LngLat } from "@/infrastructure/maps/geo";
import { HQ } from "@/infrastructure/mock/reference-data";

export interface LiveVisitor {
  id: string; name: string; initials: string; color: string; phone: string; role: string;
  lat: number; lng: number; heading: number; speedKmh: number; status: VisitorStatus;
  path: LngLat[]; pathLengthM: number; distM: number;
  cumulative: number[]; stopDistances: number[]; stopCustomerIds: string[]; nextStopIdx: number;
  dwellTicks: number; territoryId: string | null; routeId: string | null; routeName: string | null;
  lastUpdateIso: string; baseSpeedMps: number;
}

export type SimStatus = "idle" | "running" | "paused";

interface HydratePayload {
  visitors: Array<{ id: string; name: string; initials: string; avatarColor: string; phone: string; status: VisitorStatus; territoryIds: string[]; title: string }>;
  customers: Array<{ id: string; name: string; lat: number | null; lng: number | null }>;
  routes: Array<{ id: string; name: string; visitorId: string; stops: Array<{ customerId: string; sequence: number }> }>;
}

interface SimState {
  status: SimStatus; speed: 1 | 2 | 4 | 8; tick: number; hydrated: boolean;
  visitors: Record<string, LiveVisitor>;
  events: ActivityEvent[];
  ordersCreated: number; visitsCompleted: number; salesSum: number;
  hydrate: (p: HydratePayload) => void;
  start: () => void; pause: () => void; stop: () => void; reset: () => void;
  setSpeed: (s: 1 | 2 | 4 | 8) => void;
  internalTick: () => void;
}

const SEG_PER_LEG = 14;
let eventSeq = 0;
const ev = (type: ActivityEvent["type"], message: string, extra: Partial<ActivityEvent> = {}): ActivityEvent => ({
  id: `sim-${Date.now().toString(36)}-${eventSeq++}`,
  type, message, createdAt: new Date().toISOString(), demo: true, ...extra,
});

const cumulativeOf = (path: LngLat[]) => {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + haversineM(path[i - 1], path[i]));
  return cum;
};
const distAt = (cum: number[], idx: number) => cum[Math.min(idx, cum.length - 1)];
const posAt = (path: LngLat[], cum: number[], d: number) => {
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const segLen = cum[i] - cum[i - 1];
  const t = segLen === 0 ? 0 : (d - cum[i - 1]) / segLen;
  const a = path[i - 1], b = path[i];
  return {
    lat: a[1] + (b[1] - a[1]) * t, lng: a[0] + (b[0] - a[0]) * t,
    heading: (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI,
  };
};

export const useSimulation = create<SimState>((set, get) => ({
  status: "idle", speed: 1, tick: 0, hydrated: false,
  visitors: {}, events: [], ordersCreated: 0, visitsCompleted: 0, salesSum: 0,

  hydrate: (p) => {
    const visitors: Record<string, LiveVisitor> = {};
    const routeByVisitor = new Map(p.routes.map(r => [r.visitorId, r]));
    const custMap = new Map(p.customers.filter(c => c.lat != null).map(c => [c.id, c]));
    p.visitors.forEach((v, i) => {
      const route = routeByVisitor.get(v.id);
      const stops = (route?.stops ?? []).slice().sort((a, b) => a.sequence - b.sequence)
        .map(s => custMap.get(s.customerId)).filter(Boolean) as Array<{ id: string; name: string; lat: number | null; lng: number | null }>;
      const waypoints: LngLat[] = [[HQ.lng, HQ.lat], ...stops.map(c => [c.lng!, c.lat!] as LngLat), [HQ.lng, HQ.lat]];
      const path = buildCurvedPath(waypoints, SEG_PER_LEG);
      const cumulative = cumulativeOf(path);
      const total = pathLengthM(path);
      const stopDistances = stops.map((_, j) => distAt(cumulative, (j + 1) * SEG_PER_LEG));
      let distM = 0; let status: VisitorStatus = v.status;
      const baseSpeedMps = 7.2 + ((i * 1.7) % 4.5);
      if (v.status === "moving" || v.status === "online") { distM = total * (0.06 + ((i * 37) % 40) / 100); status = "moving"; }
      else if (v.status === "at_customer") { distM = stopDistances[0] ?? total * 0.3; }
      else if (v.status === "on_break") { distM = total * 0.45; }
      else if (v.status === "shift_completed") { distM = total; }
      else if (v.status === "not_started") { distM = 0; }
      else if (v.status === "offline" || v.status === "gps_disabled") { distM = total * (0.3 + ((i * 23) % 35) / 100); }
      const pos = posAt(path, cumulative, distM);
      visitors[v.id] = {
        id: v.id, name: v.name, initials: v.initials, color: v.avatarColor, phone: v.phone, role: v.title,
        lat: pos.lat, lng: pos.lng, heading: (pos.heading + 360) % 360,
        speedKmh: status === "moving" ? baseSpeedMps * 3.6 : 0, status,
        path, pathLengthM: total, distM, cumulative, stopDistances,
        stopCustomerIds: stops.map(s => s.id), nextStopIdx: 0,
        dwellTicks: status === "at_customer" ? 3 : 0,
        territoryId: v.territoryIds[0] ?? null, routeId: route?.id ?? null, routeName: route?.name ?? null,
        lastUpdateIso: new Date().toISOString(), baseSpeedMps,
      };
    });
    set({ visitors, hydrated: true, status: "idle", tick: 0, events: get().events, ordersCreated: 0, visitsCompleted: 0, salesSum: 0 });
  },

  start: () => set(s => ({ status: s.hydrated ? "running" : s.status })),
  pause: () => set({ status: "paused" }),
  stop: () => set({ status: "paused" }),
  setSpeed: (speed) => set({ speed }),

  reset: () => {
    set({ status: "idle", tick: 0, events: [], ordersCreated: 0, visitsCompleted: 0, salesSum: 0, hydrated: false, visitors: {} });
  },

  internalTick: () => {
    const s = get();
    if (s.status !== "running") return;
    const simSeconds = s.speed * 30;
    const tick = s.tick + 1;
    const events = [...s.events];
    let ordersCreated = s.ordersCreated, visitsCompleted = s.visitsCompleted, salesSum = s.salesSum;
    const push = (e: ActivityEvent) => { events.unshift(e); };

    // Flavour events at fixed ticks
    if (tick === 25) {
      const mover = Object.values(s.visitors).find(v => v.status === "moving");
      if (mover) push(ev("route.deviation", `${mover.name} از مسیر تخصیص‌یافته فاصله گرفته است (شبیه‌سازی)`, { visitorId: mover.id, lat: mover.lat, lng: mover.lng }));
    }

    const visitors: Record<string, LiveVisitor> = {};
    for (const v of Object.values(s.visitors)) {
      const nv: LiveVisitor = { ...v };
      nv.lastUpdateIso = new Date().toISOString();

      // Temporary offline visitor returns online at tick 40 (user-vis-09)
      if (tick === 40 && v.id === "user-vis-09" && v.status === "offline") {
        nv.status = "moving";
        push(ev("visitor.online", `${v.name} به شبکه متصل شد`, { visitorId: v.id, lat: nv.lat, lng: nv.lng }));
      }

      if (nv.status === "at_customer") {
        nv.dwellTicks -= 1;
        nv.speedKmh = 0;
        if (nv.dwellTicks <= 0) {
          nv.status = "moving";
          nv.nextStopIdx += 1;
          visitsCompleted += 1;
          push(ev("visit.completed", `${nv.name} ویزیت مشتری را تکمیل کرد`, { visitorId: nv.id, customerId: nv.stopCustomerIds[nv.nextStopIdx - 1] ?? null, lat: nv.lat, lng: nv.lng }));
          if (tick % 3 !== 2) { // 2 of 3 completions yield an order
            const amount = 8_000_000 + ((tick * 37 + nv.id.length * 13) % 90) * 1_000_000;
            ordersCreated += 1; salesSum += amount;
            push(ev("order.created", `سفارش ${(amount / 1_000_000).toFixed(0)} میلیون تومانی توسط ${nv.name} ثبت شد`, { visitorId: nv.id, customerId: nv.stopCustomerIds[nv.nextStopIdx - 1] ?? null, lat: nv.lat, lng: nv.lng }));
          }
        }
        visitors[v.id] = nv; continue;
      }

      const immobile = nv.status === "offline" || nv.status === "on_break" || nv.status === "not_started" || nv.status === "shift_completed" || nv.status === "gps_disabled";
      if (!immobile) {
        nv.distM = Math.min(nv.pathLengthM, nv.distM + nv.baseSpeedMps * simSeconds);
        const pos = posAt(nv.path, nv.cumulative, nv.distM);
        nv.lat = pos.lat; nv.lng = pos.lng;
        nv.heading = (pos.heading + 360) % 360;
        nv.speedKmh = nv.baseSpeedMps * 3.6;
        if (nv.status !== "moving") nv.status = "moving";

        // Stop arrivals
        const nextStopDist = nv.stopDistances[nv.nextStopIdx];
        if (nextStopDist !== undefined && nv.distM >= nextStopDist - 1) {
          nv.distM = nextStopDist; nv.status = "at_customer"; nv.dwellTicks = 3 + ((tick + nv.nextStopIdx) % 2); nv.speedKmh = 0;
          const posSnap = posAt(nv.path, nv.cumulative, nv.distM);
          nv.lat = posSnap.lat; nv.lng = posSnap.lng;
          push(ev("geofence.entered", `${nv.name} به محل مشتری رسید (geofence)`, { visitorId: nv.id, customerId: nv.stopCustomerIds[nv.nextStopIdx] ?? null, lat: nv.lat, lng: nv.lng }));
          push(ev("visit.started", `ویزیت توسط ${nv.name} آغاز شد`, { visitorId: nv.id, customerId: nv.stopCustomerIds[nv.nextStopIdx] ?? null, lat: nv.lat, lng: nv.lng }));
        } else if (nv.distM >= nv.pathLengthM - 1) {
          nv.status = "shift_completed"; nv.speedKmh = 0;
          push(ev("shift.completed", `${nv.name} مسیر روز را به پایان رساند و به انبار بازگشت`, { visitorId: nv.id, lat: nv.lat, lng: nv.lng }));
        }
      }
      visitors[v.id] = nv;
    }
    set({ visitors, events: events.slice(0, 80), tick, ordersCreated, visitsCompleted, salesSum });
  },
}));

export const SIM_SPEED_LABEL: Record<number, string> = { 1: "۱×", 2: "۲×", 4: "۴×", 8: "۸×" };
