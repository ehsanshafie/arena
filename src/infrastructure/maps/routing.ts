// RoutingProvider abstraction — demo provider (deterministic nearest-neighbor + 2-opt)
// and an OSRM-compatible adapter. No keys are embedded in the frontend.
import { haversineM, buildCurvedPath, type LngLat } from "./geo";

export interface RoutePlanRequest {
  start: LngLat; end: LngLat; stops: Array<{ id: string; point: LngLat }>;
  mode: "distance" | "time" | "priority" | "manual";
  averageSpeedKmh?: number;
}
export interface RoutePlanResult {
  orderedStopIds: string[]; perLegKm: number[]; totalDistanceKm: number; totalDurationMin: number;
  path: LngLat[]; simulated: boolean;
}
export interface RoutingProvider {
  readonly name: string;
  optimize(req: RoutePlanRequest): Promise<RoutePlanResult>;
}

const nearestNeighbor = (start: LngLat, stops: RoutePlanRequest["stops"]) => {
  const remaining = [...stops];
  const order: typeof stops = [];
  let current = start;
  while (remaining.length) {
    let bestIdx = 0, bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineM(current, remaining[i].point);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    const [next] = remaining.splice(bestIdx, 1);
    order.push(next); current = next.point;
  }
  return order as typeof stops;
};

const twoOpt = (start: LngLat, order: RoutePlanRequest["stops"], end: LngLat, rounds = 40) => {
  const dist = (a: LngLat, b: LngLat) => haversineM(a, b);
  const total = (o: typeof order) => {
    let d = 0, cur = start;
    for (const s of o) { d += dist(cur, s.point); cur = s.point; }
    return d + dist(cur, end);
  };
  let best = [...order];
  let bestD = total(best);
  for (let r = 0; r < rounds; r++) {
    let improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const cand = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const d = total(cand);
        if (d < bestD - 1) { best = cand; bestD = d; improved = true; }
      }
    }
    if (!improved) break;
  }
  return best;
};

/** DEMO routing — deterministic geometric optimization over straight-ish demo roads. NOT a real road network. */
export class DemoRoutingProvider implements RoutingProvider {
  readonly name = "demo";
  async optimize(req: RoutePlanRequest): Promise<RoutePlanResult> {
    const speed = req.averageSpeedKmh ?? 32;
    let ordered: RoutePlanRequest["stops"];
    if (req.mode === "manual" || req.mode === "priority") {
      ordered = req.mode === "priority" ? [...req.stops] : [...req.stops];
    } else {
      ordered = twoOpt(req.start, nearestNeighbor(req.start, req.stops), req.end);
    }
    const perLegKm: number[] = [];
    let cur = req.start, totalM = 0;
    for (const s of ordered) { const d = haversineM(cur, s.point); perLegKm.push(+(d / 1000).toFixed(2)); totalM += d; cur = s.point; }
    totalM += haversineM(cur, req.end);
    const totalDistanceKm = +(totalM / 1000).toFixed(2);
    const totalDurationMin = Math.round((totalDistanceKm / speed) * 60 + ordered.length * 30);
    const path = buildCurvedPath([req.start, ...ordered.map(s => s.point), req.end]);
    return { orderedStopIds: ordered.map(s => s.id), perLegKm, totalDistanceKm, totalDurationMin, path, simulated: true };
  }
}

/** OSRM-compatible adapter — works against any OSRM route service (self-hosted or public demo server). */
export class OsrmRoutingProvider implements RoutingProvider {
  readonly name = "osrm";
  constructor(private baseUrl: string = process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org") {}
  async optimize(req: RoutePlanRequest): Promise<RoutePlanResult> {
    const ordered = req.mode === "manual" ? req.stops : twoOpt(req.start, nearestNeighbor(req.start, req.stops), req.end);
    const coords = [req.start, ...ordered.map(s => s.point), req.end].map(p => `${p[0]},${p[1]}`).join(";");
    const url = `${this.baseUrl}/route/v1/driving/${coords}?geometries=geojson&overview=full`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`OSRM request failed: ${res.status}`);
    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route) throw new Error("OSRM returned no route");
    const legs = (route.legs ?? []) as Array<{ distance: number; duration: number }>;
    return {
      orderedStopIds: ordered.map(s => s.id),
      perLegKm: legs.slice(0, -1).map(l => +(l.distance / 1000).toFixed(2)),
      totalDistanceKm: +(route.distance / 1000).toFixed(2),
      totalDurationMin: Math.round(route.duration / 60 + ordered.length * 30),
      path: (route.geometry?.coordinates ?? []) as LngLat[],
      simulated: false,
    };
  }
}

export const getRoutingProvider = (): RoutingProvider =>
  process.env.NEXT_PUBLIC_ROUTING_PROVIDER === "osrm" ? new OsrmRoutingProvider() : new DemoRoutingProvider();
