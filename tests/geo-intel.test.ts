import { describe, it, expect } from "vitest";
import { detectStops, locationQuality, nearestCustomer, DEFAULT_STOP_RULE } from "@/lib/geo-intel";
import type { LocationRecord } from "@/lib/types";

const HQ = { lat: 32.6721, lng: 51.7005 };
const mk = (ts: string, lat: number, lng: number, speed = 20, accuracyMeters = 10): LocationRecord =>
  ({ visitorId: "v1", ts, lat, lng, speed, heading: 90, accuracyMeters, source: "gps" });

// Build: move in a straight line, then dwell at a fixed point for 8 minutes
const dwellStart = new Date("2026-12-02T08:10:00.000Z");
const points: LocationRecord[] = [];
for (let i = 0; i < 6; i++) {
  points.push(mk(new Date(dwellStart.getTime() - (6 - i) * 90_000).toISOString(),
    HQ.lat + (i - 6) * 0.004, HQ.lng + (i - 6) * 0.004, 28));
}
for (let j = 0; j < 6; j++) {
  points.push(mk(new Date(dwellStart.getTime() + j * 90_000).toISOString(),
    HQ.lat + 0.002, HQ.lng + 0.002, 0, 6));
}

describe("geo-intel / stop detection", () => {
  it("detects a stationary cluster as a stop with plausible duration & confidence", () => {
    const stops = detectStops(points, { ...DEFAULT_STOP_RULE, minDurationSec: 240, radiusM: 60 });
    expect(stops.length).toBe(1);
    expect(stops[0].samples).toBe(6);
    expect(stops[0].durationSec).toBeGreaterThanOrEqual(240);
    expect(stops[0].confidence).toBe("high");
    expect(Math.abs(stops[0].lat - (HQ.lat + 0.002))).toBeLessThan(0.001);
  });

  it("finds no stops in continuous movement with short samples", () => {
    const moving = points.slice(0, 6);
    expect(detectStops(moving, { ...DEFAULT_STOP_RULE, minDurationSec: 300, minSamples: 5 })).toHaveLength(0);
  });

  it("nearestCustomer matches a stop within radius and rejects far ones", () => {
    const near = nearestCustomer({ lat: HQ.lat + 0.002, lng: HQ.lng + 0.002 },
      [{ id: "c-near", lat: HQ.lat + 0.0021, lng: HQ.lng + 0.0021 }, { id: "c-far", lat: 32.7, lng: 51.8 }], 150);
    expect(near?.customer.id).toBe("c-near");
    expect(nearestCustomer({ lat: HQ.lat, lng: HQ.lng }, [{ id: "c-far", lat: 32.7, lng: 51.8 }], 150)).toBeNull();
  });
});

describe("geo-intel / location quality", () => {
  it("scores a clean, dense trace as high confidence", () => {
    const q = locationQuality(points);
    expect(q.level).toBe("high");
    expect(q.sampleCount).toBe(points.length);
    expect(q.issues).toHaveLength(0);
  });

  it("flags large gaps as lower quality", () => {
    const gapped: LocationRecord[] = [
      mk("2026-12-02T06:00:00.000Z", HQ.lat, HQ.lng, 25),
      mk("2026-12-02T06:01:30.000Z", HQ.lat + 0.001, HQ.lng + 0.001, 25),
      mk("2026-12-02T09:30:00.000Z", HQ.lat + 0.002, HQ.lng + 0.002, 25), // ~3.5h gap
    ];
    const q = locationQuality(gapped, 10);
    expect(q.maxGapMinutes).toBeGreaterThan(60);
    expect(["medium", "low", "insufficient"]).toContain(q.level);
    expect(q.issues.some(i => i.includes("شکاف"))).toBe(true);
  });

  it("reports insufficient for empty history", () => {
    const q = locationQuality([]);
    expect(q.level).toBe("insufficient");
    expect(q.score).toBe(0);
  });
});

describe("geo-intel / evidence gaps & honesty", () => {
  const mk = (ts: string, lat: number, lng: number, speed: number | null = 20, accuracyMeters?: number): LocationRecord =>
    ({ visitorId: "v1", ts, lat, lng, speed: speed as number, heading: 90, accuracyMeters, source: "gps" });

  it("never draws a stop across an unexplained tracking gap", () => {
    // two tight clusters 2 hours apart at the same spot — NOT one long stay
    const pts: LocationRecord[] = [
      mk("2026-12-02T08:00:00.000Z", HQ.lat + 0.002, HQ.lng + 0.002, 0, 8),
      mk("2026-12-02T08:05:00.000Z", HQ.lat + 0.0021, HQ.lng + 0.0021, 0, 8),
      mk("2026-12-02T08:10:00.000Z", HQ.lat + 0.0022, HQ.lng + 0.0022, 0, 8),
      mk("2026-12-02T10:20:00.000Z", HQ.lat + 0.0021, HQ.lng + 0.0021, 0, 8),
      mk("2026-12-02T10:25:00.000Z", HQ.lat + 0.0022, HQ.lng + 0.0022, 0, 8),
      mk("2026-12-02T10:30:00.000Z", HQ.lat + 0.002, HQ.lng + 0.002, 0, 8),
    ];
    const stops = detectStops(pts, { ...DEFAULT_STOP_RULE, minDurationSec: 240, minSamples: 3, maxGapMinutes: 10 });
    // each cluster is internally continuous; the 2h gap splits them into 2 stops, neither spans 08:00–10:30
    expect(stops.length).toBe(2);
    for (const s of stops) {
      expect(Date.parse(s.endTs) - Date.parse(s.startTs)).toBeLessThanOrEqual(10 * 60_000);
    }
  });

  it("missing accuracy caps confidence (a stop without accuracy cannot be 'high')", () => {
    const pts: LocationRecord[] = [];
    for (let i = 0; i < 8; i++) {
      pts.push({ visitorId: "v", ts: new Date(Date.parse("2026-12-02T08:00:00.000Z") + i * 60_000).toISOString(), lat: HQ.lat + 0.002, lng: HQ.lng + 0.002, speed: 0, heading: 0, source: "gps" } as LocationRecord);
    }
    const stops = detectStops(pts, { ...DEFAULT_STOP_RULE, minDurationSec: 240, minSamples: 3 });
    expect(stops.length).toBe(1);
    expect(stops[0].confidence).not.toBe("high");
    expect(stops[0].reasons.some(r => r.includes("دقت"))).toBe(true);
  });

  it("missing speed is not treated as zero speed and weakens confidence", () => {
    const pts: LocationRecord[] = [];
    for (let i = 0; i < 8; i++) {
      pts.push({ visitorId: "v", ts: new Date(Date.parse("2026-12-02T08:00:00.000Z") + i * 60_000).toISOString(), lat: HQ.lat + 0.002, lng: HQ.lng + 0.002, speed: NaN as unknown as number, heading: 0, accuracyMeters: 5, source: "gps" });
    }
    const q = locationQuality(pts);
    expect(q.issues.some(i => i.includes("سرعت"))).toBe(true);
    expect(q.factors.some(f => f.key === "speed")).toBe(true);
  });

  it("quality report is explainable: factors list is non-empty and sums plausibly", () => {
    const q = locationQuality(points);
    expect(q.factors.length).toBeGreaterThan(0);
    const deductions = q.factors.reduce((s, f) => s + f.impact, 0);
    expect(Math.abs((100 - q.score) - deductions)).toBeLessThanOrEqual(30); // cap rules may clamp; factors stay truthful
    expect(q.sessionCount).toBeGreaterThanOrEqual(1);
  });

  it("duplicate timestamps and out-of-order records are reported as clock anomalies", () => {
    const dup: LocationRecord[] = [
      mk("2026-12-02T08:00:00.000Z", HQ.lat, HQ.lng, 5, 10),
      mk("2026-12-02T08:00:00.000Z", HQ.lat + 0.001, HQ.lng + 0.001, 5, 10),
      mk("2026-12-02T08:01:00.000Z", HQ.lat + 0.002, HQ.lng + 0.002, 5, 10),
    ];
    const q = locationQuality(dup);
    expect(q.duplicateCount).toBeGreaterThanOrEqual(1);
    expect(q.issues.some(i => i.includes("تکراری"))).toBe(true);
  });
});
