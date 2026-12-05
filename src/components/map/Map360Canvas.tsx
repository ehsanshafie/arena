"use client";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { formatNumber, formatToman, toFaDigits } from "@/lib/format";
import type { MapLiveMarker } from "@/lib/map-live";
import type { Map360Data, MapCustomer, MapMetric } from "@/lib/map-360";

const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export type MapLayers = { points: boolean; heat: boolean; territories: boolean; tracks: boolean; stops: boolean; routes: boolean; live: boolean };
export function Map360Canvas({ data, customers, metric, layers, onSelect, fitSignal, selected, territoryFilter, liveMarkers, selectedLive, onSelectLive, pinMode = false, pin = null, onMapClick }: { data: Map360Data; customers: MapCustomer[]; metric: MapMetric; layers: MapLayers; onSelect: (id: string) => void; fitSignal: number; selected: string | null; territoryFilter: string; liveMarkers: MapLiveMarker[]; selectedLive: string | null; onSelectLive: (id: string) => void; pinMode?: boolean; pin?: { lat: number; lng: number } | null; onMapClick?: (lat: number, lng: number) => void }) {
  const ref = useRef<HTMLDivElement>(null), mapRef = useRef<maplibregl.Map | null>(null), selectRef = useRef(onSelect);
  useEffect(() => { selectRef.current = onSelect; }, [onSelect]);
  const selectLiveRef = useRef(onSelectLive);
  useEffect(() => { selectLiveRef.current = onSelectLive; }, [onSelectLive]);
  // Pin-placement mode («ثبت موقعیت»): the next canvas click reports its coordinates upward.
  const pinModeRef = useRef(pinMode), mapClickRef = useRef(onMapClick), pinRef = useRef(pin);
  useEffect(() => { pinModeRef.current = pinMode; }, [pinMode]);
  useEffect(() => { mapClickRef.current = onMapClick; }, [onMapClick]);
  useEffect(() => { pinRef.current = pin; }, [pin]);
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false), [tileFailed, setTileFailed] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    let map: maplibregl.Map;
    let disposed = false;
    try { map = new maplibregl.Map({ container: ref.current, style: { version: 8, glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf", sources: { osm: { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: "© OpenStreetMap contributors" } }, layers: [{ id: "base", type: "raster", source: "osm" }] }, center: [51.668, 32.6546], zoom: 11, attributionControl: { compact: true } }); }
    catch { queueMicrotask(() => { if (!disposed) setFailed(true); }); return () => { disposed = true; }; }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-left");
    map.on("error", e => { if ((e as { sourceId?: string }).sourceId === "osm") setTileFailed(true); });
    map.on("load", () => {
      map.addSource("zones", { type: "geojson", data: empty });
      map.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.16 } });
      map.addLayer({ id: "zones-line", type: "line", source: "zones", paint: { "line-color": ["get", "color"], "line-width": 2, "line-opacity": 0.7 } });
      map.addSource("heat", { type: "geojson", data: empty });
      map.addLayer({ id: "heat-layer", type: "heatmap", source: "heat", paint: { "heatmap-weight": ["get", "weight"], "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 7, 0.7, 14, 1.6], "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 8, 15, 14, 38], "heatmap-opacity": 0.75, "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.2, "#37b4dc", 0.45, "#7cdb75", 0.7, "#fbbf24", 1, "#dc2626"] } });
      map.addSource("tracks", { type: "geojson", data: empty });
      map.addLayer({ id: "tracks-line", type: "line", source: "tracks", paint: { "line-color": "#2563eb", "line-width": 4, "line-opacity": 0.85 } });
      map.addSource("routes", { type: "geojson", data: empty });
      map.addLayer({ id: "routes-line", type: "line", source: "routes", paint: { "line-color": "#7c3aed", "line-width": 3, "line-dasharray": [2, 2] } });
      map.addSource("stops", { type: "geojson", data: empty });
      map.addLayer({ id: "stops-circles", type: "circle", source: "stops", paint: { "circle-color": "#f59e0b", "circle-radius": 7, "circle-stroke-color": "white", "circle-stroke-width": 2 } });
      map.addSource("customers", { type: "geojson", data: empty, cluster: true, clusterRadius: 55, clusterMaxZoom: 14, clusterProperties: { sumSales: ["+", ["get", "sales"]], sumVisits: ["+", ["get", "visits"]], sumBalance: ["+", ["get", "balance"]] } });
      map.addLayer({ id: "cluster", type: "circle", source: "customers", filter: ["has", "point_count"], paint: { "circle-color": "#145c4b", "circle-opacity": 0.95, "circle-stroke-color": "#ffffff", "circle-stroke-width": 3, "circle-radius": ["step", ["get", "point_count"], 18, 15, 23, 50, 29] } });
      map.addLayer({ id: "cluster-count", type: "symbol", source: "customers", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"], "text-size": 12 }, paint: { "text-color": "#ffffff" } });
      map.addLayer({ id: "customer-dot", type: "circle", source: "customers", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["get", "color"], "circle-radius": 7, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
      map.addSource("live-visitors", { type: "geojson", data: empty });
      map.addLayer({ id: "live-visitors-halo", type: "circle", source: "live-visitors", paint: { "circle-color": ["case", [">", ["get", "activeCount"], 0], "#e11d48", "#2563eb"], "circle-radius": 15, "circle-opacity": 0.23 } });
      map.addLayer({ id: "live-visitors-dot", type: "circle", source: "live-visitors", paint: { "circle-color": ["case", [">", ["get", "activeCount"], 0], "#be123c", "#1d4ed8"], "circle-radius": 9, "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 } });
      map.on("click", "live-visitors-dot", e => { const id = e.features?.[0]?.properties?.id; if (id) selectLiveRef.current(String(id)); });
      map.on("click", "cluster", e => {
        const f = e.features?.[0]; if (!f || f.geometry.type !== "Point") return;
        const coords = f.geometry.coordinates as [number, number], props = f.properties;
        const content = document.createElement("div"); content.dir = "rtl"; content.style.cssText = "font: 12px sans-serif; line-height: 1.9; padding: 4px;";
        content.textContent = `خوشه: ${formatNumber(Number(props.point_count))} مشتری · فروش ${formatToman(Number(props.sumSales), true)} · ${formatNumber(Number(props.sumVisits))} ویزیت · مانده ${formatToman(Number(props.sumBalance), true)}`;
        new maplibregl.Popup({ offset: 12 }).setLngLat(coords).setDOMContent(content).addTo(map);
        const source = map.getSource("customers") as maplibregl.GeoJSONSource;
        void source.getClusterExpansionZoom(Number(props.cluster_id)).then(zoom => map.easeTo({ center: coords, zoom }));
      });
      map.on("click", "stops-circles", e => {
        const f = e.features?.[0]; if (!f || f.geometry.type !== "Point") return;
        const p = f.properties, content = document.createElement("div"); content.dir = "rtl"; content.style.cssText = "font: 12px sans-serif; line-height: 1.9; padding: 4px;";
        const clock = (s: string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: p.timezone, dateStyle: "short", timeStyle: "short" }).format(new Date(s));
        content.textContent = `توقف تخمینی ${p.name} · ${toFaDigits(Math.round(Number(p.duration) / 60))} دقیقه · ${clock(p.start)} تا ${clock(p.end)} · اطمینان ${p.confidence === "high" ? "بالا" : p.confidence === "medium" ? "متوسط" : "کم"}`;
        new maplibregl.Popup({ offset: 12 }).setLngLat(f.geometry.coordinates as [number,number]).setDOMContent(content).addTo(map);
      });
      map.on("click", "customer-dot", e => { if (pinModeRef.current) return; const id = e.features?.[0]?.properties?.id; if (id) selectRef.current(String(id)); });
      map.on("click", e => { if (pinModeRef.current) mapClickRef.current?.(e.lngLat.lat, e.lngLat.lng); });
      for (const id of ["cluster", "customer-dot", "stops-circles", "live-visitors-dot"]) { map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; }); map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; }); }
      setReady(true);
    });
    const resize = new ResizeObserver(() => map.resize()); resize.observe(ref.current);
    return () => { disposed = true; resize.disconnect(); map.remove(); mapRef.current = null; };
  }, []);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map) return;
    const located = customers.filter(c => c.lat != null && c.lng != null && Number.isFinite(c.lat) && Number.isFinite(c.lng) && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180);
    const measure = (c: MapCustomer) => metric === "sales" ? c.sales : metric === "visits" ? c.completedVisits : metric === "balance" ? c.balance : 1;
    const max = Math.max(1, ...located.map(measure));
    const points: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: located.map(c => ({ type: "Feature", properties: { id: c.id, sales: c.sales, visits: c.completedVisits, balance: c.balance, weight: measure(c) / max, color: metric === "sales" ? (c.sales > 0 ? "#16a34a" : "#94a3b8") : metric === "visits" ? (c.completedVisits > 0 ? "#2563eb" : "#94a3b8") : metric === "balance" ? (c.balance > 0 ? "#ea580c" : "#94a3b8") : "#087b79" }, geometry: { type: "Point", coordinates: [c.lng!, c.lat!] } })) };
    (map.getSource("customers") as maplibregl.GeoJSONSource).setData(points); (map.getSource("heat") as maplibregl.GeoJSONSource).setData(points);
    (map.getSource("zones") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: data.territories.filter(t => t.polygon.length >= 3 && (!territoryFilter || t.id === territoryFilter)).map(t => ({ type: "Feature", properties: { color: t.color }, geometry: { type: "Polygon", coordinates: [[...t.polygon, t.polygon[0]]] } })) });
    (map.getSource("tracks") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: data.tracks.map(t => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: t.points } })) });
    (map.getSource("routes") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: data.routes.map(t => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: t.points } })) });
    (map.getSource("stops") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: data.stops.map(s => ({ type: "Feature", properties: { name: s.visitorName, duration: s.durationSec, start: s.startTs, end: s.endTs, confidence: s.confidence, timezone: data.range.timezone }, geometry: { type: "Point", coordinates: [s.lng, s.lat] } })) });
    const visibility: Record<string, boolean> = { "zones-fill": layers.territories, "zones-line": layers.territories, "heat-layer": layers.heat, "tracks-line": layers.tracks, "routes-line": layers.routes, "stops-circles": layers.stops, cluster: layers.points, "cluster-count": layers.points, "customer-dot": layers.points };
    Object.entries(visibility).forEach(([id, value]) => map.setLayoutProperty(id, "visibility", value ? "visible" : "none"));
  }, [ready, data, customers, metric, layers, territoryFilter]);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map) return;
    (map.getSource("live-visitors") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: liveMarkers.filter(v => Number.isFinite(v.lat) && Number.isFinite(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180).map(v => ({ type: "Feature", properties: { id: v.id, activeCount: v.activeCount }, geometry: { type: "Point", coordinates: [v.lng, v.lat] } })) });
    for (const id of ["live-visitors-halo", "live-visitors-dot"]) map.setLayoutProperty(id, "visibility", layers.live ? "visible" : "none");
  }, [ready, liveMarkers, layers.live]);
  const liveRef = useRef(liveMarkers);
  useEffect(() => { liveRef.current = liveMarkers; }, [liveMarkers]);
  useEffect(() => { const map = mapRef.current; const v = liveRef.current.find(x => x.id === selectedLive); if (ready && map && v) map.easeTo({ center: [v.lng, v.lat], zoom: Math.max(map.getZoom(), 14), duration: 500 }); }, [selectedLive, ready]);
  const customersRef = useRef(customers);
  useEffect(() => { customersRef.current = customers; }, [customers]);
  useEffect(() => { const map = mapRef.current; if (!ready || !map || !fitSignal) return; const points = customersRef.current.filter(c => c.lat != null && c.lng != null && Number.isFinite(c.lat) && Number.isFinite(c.lng) && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180); if (!points.length) return; const bounds = new maplibregl.LngLatBounds(); points.forEach(c => bounds.extend([c.lng!, c.lat!])); map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 500 }); }, [fitSignal, ready]);
  useEffect(() => { const map = mapRef.current; if (!ready || !map || !selected) return; const c = customersRef.current.find(x => x.id === selected); if (c && c.lat != null && c.lng != null && Number.isFinite(c.lat) && Number.isFinite(c.lng) && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180) map.easeTo({ center: [c.lng, c.lat], zoom: Math.max(map.getZoom(), 14), duration: 500 }); }, [selected, ready]);
  /* Draggable marker for the pin being placed (only while the flow is open). */
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!pin) { map.getCanvas().style.cursor = pinMode ? "crosshair" : ""; return; }
    const element = document.createElement("div");
    element.className = "flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-white shadow-pop ring-2 ring-white";
    element.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 21s7-5.686 7-11a7 7 0 1 0-14 0c0 5.314 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>';
    const marker = new maplibregl.Marker({ element, anchor: "bottom", draggable: true }).setLngLat([pin.lng, pin.lat]).addTo(map);
    marker.on("dragend", () => { const at = marker.getLngLat(); mapClickRef.current?.(at.lat, at.lng); });
    map.getCanvas().style.cursor = pinMode ? "crosshair" : "";
    return () => { marker.remove(); map.getCanvas().style.cursor = ""; };
  }, [ready, pin, pinMode]);
  return <><div className="absolute inset-0"><div ref={ref} className="h-full w-full" aria-label="نقشه مشتریان و فعالیت‌ها" /></div>{failed && <div className="absolute inset-0 grid place-items-center bg-slate-100 p-6 text-center text-sm text-slate-600">نقشه در این دستگاه در دسترس نیست؛ از فهرست زیر استفاده کنید.</div>}{tileFailed && !failed && <div role="status" className="absolute bottom-3 left-3 max-w-64 rounded-lg bg-white/95 px-3 py-2 text-xs text-amber-800 shadow">زمینهٔ نقشه دریافت نشد؛ داده‌ها در فهرست پایین نیز در دسترس‌اند.</div>}</>;
}
