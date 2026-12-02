import { describe, it, expect } from "vitest";
import { DemoRoutingProvider } from "@/infrastructure/maps/routing";
import { pointInPolygon, buildCurvedPath } from "@/infrastructure/maps/geo";

describe("route optimization adapter (demo)", () => {
  it("orders stops without changing the set and computes distance", async () => {
    const provider = new DemoRoutingProvider();
    const result = await provider.optimize({
      start: [51.7005, 32.6721], end: [51.7005, 32.6721],
      stops: [
        { id: "a", point: [51.59, 32.63] },
        { id: "b", point: [51.676, 32.6546] },
        { id: "c", point: [51.648, 32.655] },
      ],
      mode: "distance",
    });
    expect(result.orderedStopIds.sort()).toEqual(["a", "b", "c"]);
    expect(result.totalDistanceKm).toBeGreaterThan(5);
    expect(result.totalDurationMin).toBeGreaterThan(0);
    expect(result.path.length).toBeGreaterThan(20);
    expect(result.simulated).toBe(true);
  });
});

describe("geo primitives", () => {
  it("point-in-polygon works for a square", () => {
    const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(pointInPolygon([5, 5], square)).toBe(true);
    expect(pointInPolygon([15, 5], square)).toBe(false);
  });
  it("curved path starts at first waypoint and ends at last", () => {
    const path = buildCurvedPath([[51.6, 32.63], [51.7, 32.67]]);
    expect(path[0]).toEqual([51.6, 32.63]);
    expect(path[path.length - 1]).toEqual([51.7, 32.67]);
  });
});
