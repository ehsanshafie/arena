// Geographic primitives isolated from UI. Valid GeoJSON + ray-casting point-in-polygon.
export type LngLat = [number, number];

export const haversineM = (a: LngLat, b: LngLat): number => {
  const R = 6371e3;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180, dLng = ((b[0] - a[0]) * Math.PI) / 180;
  const la1 = (a[1] * Math.PI) / 180, la2 = (b[1] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export const pathLengthM = (pts: LngLat[]): number => {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += haversineM(pts[i - 1], pts[i]);
  return sum;
};

export const pointAtDistance = (pts: LngLat[], distM: number): { point: LngLat; angle: number } => {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = haversineM(pts[i - 1], pts[i]);
    if (acc + seg >= distM) {
      const t = seg === 0 ? 0 : (distM - acc) / seg;
      const point: LngLat = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
      const angle = (Math.atan2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * 180) / Math.PI;
      return { point, angle: (angle + 360) % 360 };
    }
    acc += seg;
  }
  const last = pts[pts.length - 1];
  return { point: last, angle: 0 };
};

/** Build a smooth curved polyline between waypoints (deterministic, no external service). */
export const buildCurvedPath = (waypoints: LngLat[], segmentsPerLeg = 14): LngLat[] => {
  if (waypoints.length < 2) return [...waypoints];
  const out: LngLat[] = [];
  for (let i = 1; i < waypoints.length; i++) {
    const [x0, y0] = waypoints[i - 1], [x1, y1] = waypoints[i];
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    // perpendicular bow, deterministic by leg index
    const bow = Math.sin(i * 12.9898) * 0.18 + 0.12 * (i % 2 ? 1 : -1);
    const cx = mx - dy * bow, cy = my + dx * bow;
    for (let s = 0; s < segmentsPerLeg; s++) {
      const t = s / segmentsPerLeg;
      const bx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
      const by = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
      out.push([+bx.toFixed(6), +by.toFixed(6)]);
    }
  }
  out.push(waypoints[waypoints.length - 1]);
  return out;
};

export const pointInPolygon = (pt: LngLat, polygon: [number, number][]): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

export const polygonGeoJSON = (polygon: [number, number][]) => ({
  type: "Feature" as const,
  properties: {},
  geometry: { type: "Polygon" as const, coordinates: [[...polygon, polygon[0]]] },
});

export const routeLineGeoJSON = (path: LngLat[]) => ({
  type: "Feature" as const,
  properties: {},
  geometry: { type: "LineString" as const, coordinates: path },
});

export const boundsOf = (pts: LngLat[]): [[number, number], [number, number]] => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  return [[minX, minY], [maxX, maxY]];
};
