"use client";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { toFaDigits } from "@/lib/format";
import { HQ } from "@/infrastructure/mock/reference-data";

export type PlannerMapCustomer = { id: string; name: string; lat: number | null; lng: number | null; inside: boolean | null };
export function PlannerCustomerMap({ customers, selectedIds, onToggle, readOnly = false }: { customers: PlannerMapCustomer[]; selectedIds: string[]; onToggle: (id: string) => void; readOnly?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const callback = useRef(onToggle);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false), [error, setError] = useState(false);
  useEffect(() => { callback.current = onToggle; }, [onToggle]);
  useEffect(() => {
    if (!container.current) return;
    let map: maplibregl.Map;
    try { map = new maplibregl.Map({ container: container.current, style: { version: 8, sources: { osm: { type: "raster", tiles: [process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap contributors" } }, layers: [{ id: "base", type: "raster", source: "osm" }] }, center: [HQ.lng, HQ.lat], zoom: 11, attributionControl: { compact: true } }); } catch { setError(true); return; }
    mapRef.current = map;
    const onLoad = () => setReady(true), onError = () => setError(true);
    map.on("load", onLoad); map.on("error", onError);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.resize()) : null;
    observer?.observe(container.current);
    return () => { observer?.disconnect(); map.off("load", onLoad); map.off("error", onError); markers.current.forEach(m => m.remove()); markers.current = []; map.remove(); mapRef.current = null; };
  }, []);
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    markers.current.forEach(m => m.remove()); markers.current = [];
    customers.forEach(customer => {
      if (customer.lat == null || customer.lng == null || !Number.isFinite(customer.lat) || !Number.isFinite(customer.lng) || Math.abs(customer.lat) > 90 || Math.abs(customer.lng) > 180) return;
      const button = document.createElement("button"); button.type = "button"; button.disabled = readOnly;
      const selected = selectedIds.includes(customer.id);
      button.className = `planner-map-marker ${selected ? "planner-map-marker-selected" : ""}`;
      button.textContent = selected ? toFaDigits(selectedIds.indexOf(customer.id) + 1) : "+";
      button.setAttribute("aria-label", `${selected ? "حذف" : "انتخاب"} ${customer.name}${customer.inside === false ? "، خارج از محدوده" : customer.inside === null ? "، محدوده نامشخص" : ""}`);
      button.title = customer.name; button.addEventListener("click", () => callback.current(customer.id));
      markers.current.push(new maplibregl.Marker({ element: button }).setLngLat([customer.lng, customer.lat]).addTo(map));
    });
    return () => { markers.current.forEach(m => m.remove()); markers.current = []; };
  }, [customers, selectedIds, ready, readOnly]);
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    const segments: number[][][] = [];
    for (let i = 1; i < selectedIds.length; i++) {
      const a = customers.find(c => c.id === selectedIds[i - 1]), b = customers.find(c => c.id === selectedIds[i]);
      if (a?.lat != null && a.lng != null && b?.lat != null && b.lng != null && [a.lat, a.lng, b.lat, b.lng].every(Number.isFinite) && Math.abs(a.lat) <= 90 && Math.abs(b.lat) <= 90 && Math.abs(a.lng) <= 180 && Math.abs(b.lng) <= 180) segments.push([[a.lng, a.lat], [b.lng, b.lat]]);
    }
    const data: GeoJSON.Feature<GeoJSON.MultiLineString> = { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: segments } };
    const source = map.getSource("planner-order") as maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(data); else { map.addSource("planner-order", { type: "geojson", data }); map.addLayer({ id: "planner-order-line", type: "line", source: "planner-order", paint: { "line-color": "#d97706", "line-width": 3, "line-dasharray": [2, 2] } }); }
  }, [customers, selectedIds, ready]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const valid = customers.filter(c => c.lat != null && c.lng != null && Number.isFinite(c.lat) && Number.isFinite(c.lng) && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180);
    if (valid.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      valid.forEach(c => bounds.extend([c.lng!, c.lat!]));
      map.fitBounds(bounds, { padding: 35, maxZoom: 14, duration: 0 });
    } else if (valid.length === 1) map.jumpTo({ center: [valid[0].lng!, valid[0].lat!], zoom: 13 });
  }, [customers, ready]);
  return <div><div ref={container} className="h-80 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100" aria-label="انتخاب مشتری روی نقشه" />{error && <p role="status" className="mt-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">نقشه در دسترس نیست؛ انتخاب از فهرست همچنان ممکن است.</p>}</div>;
}
