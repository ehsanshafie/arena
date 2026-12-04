import { afterEach, describe, it, expect, vi } from "vitest";
import { DemoRoutingProvider, OsrmRoutingProvider } from "@/infrastructure/maps/routing";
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

describe("free OSRM road routing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("optimizes stop order with road costs and returns actual road geometry", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: "Ok",
        distances: [[0, 100_000, 10_000, 20_000], [100_000, 0, 50_000, 10_000], [10_000, 5_000, 0, 10_000], [20_000, 10_000, 10_000, 0]],
        durations: [[0, 900, 100, 200], [900, 0, 500, 100], [100, 50, 0, 100], [200, 100, 100, 0]],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: "Ok",
        routes: [{
          distance: 30_000, duration: 1_020,
          geometry: { coordinates: [[51.7, 32.67], [51.71, 32.68]] },
          legs: [{ distance: 1_200, duration: 300 }, { distance: 2_300, duration: 600 }, { distance: 26_500, duration: 120 }],
        }],
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await new OsrmRoutingProvider("https://osrm.test").optimize({
      start: [51.7, 32.67], end: [51.7, 32.67],
      stops: [{ id: "a", point: [51.71, 32.68] }, { id: "b", point: [51.72, 32.69] }],
      mode: "distance",
    });

    expect(result.orderedStopIds).toEqual(["b", "a"]);
    expect(result.perLegKm).toEqual([1.2, 2.3]);
    expect(result.perLegDurationMin).toEqual([5, 10]);
    expect(result.totalDistanceKm).toBe(30);
    expect(result.totalDurationMin).toBe(77);
    expect(result.path).toEqual([[51.7, 32.67], [51.71, 32.68]]);
    expect(result.simulated).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/table/v1/driving/");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/route/v1/driving/");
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
