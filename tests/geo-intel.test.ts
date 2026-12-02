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
