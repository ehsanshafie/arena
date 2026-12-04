// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import type { Map360Data } from "@/lib/map-360";

const state = vi.hoisted(() => ({ instance: null as null | FakeMap }));
class FakeSource { data: unknown; constructor(public definition: Record<string, unknown>) { this.data = definition.data; } setData(d: unknown) { this.data = d; } }
class FakeMap {
  callbacks: Record<string, () => void> = {}; sources = new Map<string, FakeSource>(); layers: unknown[] = []; base: Record<string, unknown>;
  constructor(options: { style: Record<string, unknown> }) { state.instance = this; this.base = options.style; }
  on(event: string, layerOrCallback: string | (() => void), callback?: () => void) { if (typeof layerOrCallback === "function") this.callbacks[event] = layerOrCallback; else if (callback) this.callbacks[`${event}-${layerOrCallback}`] = callback; }
  addControl() {} addSource(id: string, definition: Record<string, unknown>) { this.sources.set(id, new FakeSource(definition)); } getSource(id: string) { return this.sources.get(id); } addLayer(layer: unknown) { this.layers.push(layer); }
  setLayoutProperty() {} resize() {} remove() {} getCanvas() { return { style: {} }; } getZoom() { return 11; } easeTo() {} fitBounds() {}
}
vi.mock("maplibre-gl", () => ({ Map: FakeMap, setWorkerUrl: () => {}, NavigationControl: class {}, LngLatBounds: class { extend() {} } }));
class FakeResizeObserver { observe() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", FakeResizeObserver);
afterEach(() => { cleanup(); state.instance = null; });

it("constructs valid MapLibre layers and updates filtered GeoJSON after load", async () => {
  const { Map360Canvas } = await import("@/components/map/Map360Canvas");
  const data = { territories: [], tracks: [], routes: [], stops: [], range: { timezone: "Asia/Tehran" } } as unknown as Map360Data;
  const customer = { id: "c", name: "مشتری", category: "خرده", address: "", lat: 32, lng: 51, territoryId: null, assignedVisitorId: null, sales: 100, balance: 40, completedVisits: 2, plannedVisits: 0, orderCount: 1, nextVisit: null, lastVisit: null };
  render(<Map360Canvas data={data} customers={[customer]} metric="sales" layers={{ points: true, heat: true, territories: false, tracks: false, stops: false, routes: false, live: true }} onSelect={() => {}} fitSignal={0} selected={null} territoryFilter="" liveMarkers={[]} selectedLive={null} onSelectLive={() => {}} />);
  expect(state.instance).toBeTruthy(); state.instance!.callbacks.load();
  await waitFor(() => expect((state.instance!.getSource("customers")!.data as GeoJSON.FeatureCollection).features).toHaveLength(1));
  const map = state.instance!;
  const style = { ...map.base, sources: { ...(map.base.sources as object), ...Object.fromEntries([...map.sources.entries()].map(([id, src]) => [id, src.definition])) }, layers: [...(map.base.layers as unknown[]), ...map.layers] };
  const errors = validateStyleMin(style as never);
  expect(errors.map(e => e.message)).toEqual([]);
});
