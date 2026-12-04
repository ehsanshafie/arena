// RoutingProvider abstraction. The default is the free public OSRM demo service (no API key);
// the deterministic geometric provider remains available as an explicit offline fallback.
import { haversineM, buildCurvedPath, type LngLat } from "./geo";

export interface RoutePlanRequest {
  start: LngLat; end: LngLat; stops: Array<{ id: string; point: LngLat }>;
  mode: "distance" | "time" | "priority" | "manual";
  averageSpeedKmh?: number;
}
export interface RoutePlanResult {
  orderedStopIds: string[];
  perLegKm: number[];
  perLegDurationMin: number[];
  totalDistanceKm: number;
  totalDurationMin: number;
  path: LngLat[];
  simulated: boolean;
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

/** DEMO routing — deterministic geometric optimization. It is not a road-network route. */
export class DemoRoutingProvider implements RoutingProvider {
  readonly name = "demo";
  async optimize(req: RoutePlanRequest): Promise<RoutePlanResult> {
    const speed = req.averageSpeedKmh ?? 32;
    let ordered: RoutePlanRequest["stops"];
    if (req.mode === "manual" || req.mode === "priority") ordered = [...req.stops];
    else ordered = twoOpt(req.start, nearestNeighbor(req.start, req.stops), req.end);
    const perLegKm: number[] = [];
    const perLegDurationMin: number[] = [];
    let cur = req.start, totalM = 0;
    for (const stop of ordered) {
      const distanceM = haversineM(cur, stop.point);
      const distanceKm = distanceM / 1000;
      perLegKm.push(+distanceKm.toFixed(2));
      perLegDurationMin.push(Math.round(distanceKm / speed * 60));
      totalM += distanceM;
      cur = stop.point;
    }
    totalM += haversineM(cur, req.end);
    const totalDistanceKm = +(totalM / 1000).toFixed(2);
    const totalDurationMin = Math.round((totalDistanceKm / speed) * 60 + ordered.length * 30);
    const path = buildCurvedPath([req.start, ...ordered.map(stop => stop.point), req.end]);
    return { orderedStopIds: ordered.map(stop => stop.id), perLegKm, perLegDurationMin, totalDistanceKm, totalDurationMin, path, simulated: true };
  }
}

type OsrmTable = { code?: string; distances?: Array<Array<number | null>>; durations?: Array<Array<number | null>>; message?: string };
type OsrmRoute = {
  code?: string; message?: string;
  routes?: Array<{ distance: number; duration: number; geometry?: { coordinates?: LngLat[] }; legs?: Array<{ distance: number; duration: number }> }>;
};

const matrixCost = (matrix: Array<Array<number | null>>, from: number, to: number) => {
  const value = matrix[from]?.[to];
  return typeof value === "number" && Number.isFinite(value) ? value : Infinity;
};

/** Nearest-neighbour seed + 2-opt over OSRM's real road distance/duration matrix. */
function optimizeRoadMatrix(
  stopCount: number,
  distances: Array<Array<number | null>>,
  durations: Array<Array<number | null>>,
  mode: "distance" | "time",
): number[] {
  const matrix = mode === "time" ? durations : distances;
  const endIndex = stopCount + 1;
  const remaining = new Set(Array.from({ length: stopCount }, (_, i) => i + 1));
  const order: number[] = [];
  let current = 0;
  while (remaining.size) {
    let next = -1, bestCost = Infinity;
    for (const candidate of remaining) {
      const cost = matrixCost(matrix, current, candidate);
      if (cost < bestCost) { bestCost = cost; next = candidate; }
    }
    if (next < 0 || !Number.isFinite(bestCost)) throw new Error("OSRM could not connect all route stops");
    remaining.delete(next);
    order.push(next);
    current = next;
  }

  const total = (candidate: number[]) => {
    let sum = 0, from = 0;
    for (const to of candidate) { sum += matrixCost(matrix, from, to); from = to; }
    return sum + matrixCost(matrix, from, endIndex);
  };
  let best = [...order];
  let bestCost = total(best);
  for (let round = 0; round < 30; round++) {
    let improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const candidate = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const cost = total(candidate);
        if (cost < bestCost) { best = candidate; bestCost = cost; improved = true; }
      }
    }
    if (!improved) break;
  }
  return best;
}

/**
 * OSRM-compatible free routing. The default endpoint is the public demo instance and needs no
 * key. It uses a road-network table for stop ordering, then requests the final route geometry.
 * Public demo infrastructure has no SLA; production can point NEXT_PUBLIC_OSRM_BASE_URL at a
 * self-hosted OSRM instance without changing the UI.
 */
export class OsrmRoutingProvider implements RoutingProvider {
  readonly name = "osrm";
  private readonly baseUrl: string;
  constructor(baseUrl = process.env.NEXT_PUBLIC_OSRM_BASE_URL ?? "https://router.project-osrm.org") {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async getJson<T>(url: string): Promise<T> {
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`OSRM request failed (${response.status})`);
    return response.json() as Promise<T>;
  }

  async optimize(req: RoutePlanRequest): Promise<RoutePlanResult> {
    if (req.stops.length > 23) throw new Error("برای سرویس رایگان OSRM حداکثر ۲۳ مقصد در هر مسیر پشتیبانی می‌شود");
    let ordered = [...req.stops];
    if (req.mode === "distance" || req.mode === "time") {
      const allPoints = [req.start, ...req.stops.map(stop => stop.point), req.end];
      const tableCoordinates = allPoints.map(point => `${point[0]},${point[1]}`).join(";");
      const table = await this.getJson<OsrmTable>(`${this.baseUrl}/table/v1/driving/${tableCoordinates}?annotations=distance,duration`);
      if (table.code !== "Ok" || !table.distances || !table.durations) {
        throw new Error(table.message ?? "سرویس OSRM ماتریس مسیر را برنگرداند");
      }
      const orderIndexes = optimizeRoadMatrix(req.stops.length, table.distances, table.durations, req.mode);
      ordered = orderIndexes.map(index => req.stops[index - 1]);
    }

    const orderedPoints = [req.start, ...ordered.map(stop => stop.point), req.end];
    const routeCoordinates = orderedPoints.map(point => `${point[0]},${point[1]}`).join(";");
    const route = await this.getJson<OsrmRoute>(`${this.baseUrl}/route/v1/driving/${routeCoordinates}?overview=full&geometries=geojson&steps=false`);
    const result = route.routes?.[0];
    if (route.code !== "Ok" || !result) throw new Error(route.message ?? "OSRM مسیر جاده‌ای پیدا نکرد");
    const legs = result.legs ?? [];
    return {
      orderedStopIds: ordered.map(stop => stop.id),
      // The final leg returns to the depot; the list in the UI corresponds to each visit stop.
      perLegKm: legs.slice(0, ordered.length).map(leg => +(leg.distance / 1000).toFixed(2)),
      perLegDurationMin: legs.slice(0, ordered.length).map(leg => Math.round(leg.duration / 60)),
      totalDistanceKm: +(result.distance / 1000).toFixed(2),
      totalDurationMin: Math.round(result.duration / 60 + ordered.length * 30),
      path: result.geometry?.coordinates ?? [],
      simulated: false,
    };
  }
}

export const getRoutingProvider = (): RoutingProvider =>
  process.env.NEXT_PUBLIC_ROUTING_PROVIDER === "demo" ? new DemoRoutingProvider() : new OsrmRoutingProvider();
