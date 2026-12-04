"use client";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { toFaDigits } from "@/lib/format";

export type VisitorMapStop = { key: string; number: number; name: string; lat: number; lng: number };
const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

/** Straight segments are schematic, not directions; nulls break the line. */
export function VisitorRouteMap({ stops, onSelect }: { stops: Array<VisitorMapStop | null>; onSelect: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  const [error, setError] = useState(false);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);
  useEffect(() => {
    if (!ref.current) return;
    const validStops = stops.filter((stop): stop is VisitorMapStop => stop !== null);
    if (!validStops.length) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({ container: ref.current, style: { version: 8, sources: { osm: { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: "© OpenStreetMap contributors" } }, layers: [{ id: "osm", type: "raster", source: "osm" }] }, center: [validStops[0].lng, validStops[0].lat], zoom: 12, attributionControl: { compact: true } });
    } catch { setError(true); return; }
    const markers: maplibregl.Marker[] = [];
    const onError = () => setError(true);
    map.on("error", onError);
    const onLoad = () => {
      const segments: number[][][] = [];
      for (let i = 1; i < stops.length; i++) {
        const previous = stops[i - 1], current = stops[i];
        if (previous && current) segments.push([[previous.lng, previous.lat], [current.lng, current.lat]]);
      }
      map.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: segments } } });
      map.addLayer({ id: "route-line", type: "line", source: "route", paint: { "line-color": "#276e54", "line-width": 3, "line-dasharray": [2, 2] } });
      for (const stop of validStops) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "visitor-route-marker";
        button.textContent = toFaDigits(stop.number);
        button.setAttribute("aria-label", `مقصد ${toFaDigits(stop.number)}: ${stop.name}`);
        button.addEventListener("click", () => onSelectRef.current(stop.key));
        markers.push(new maplibregl.Marker({ element: button }).setLngLat([stop.lng, stop.lat]).addTo(map));
      }
      if (validStops.length > 1) {
        const bounds = new maplibregl.LngLatBounds();
        validStops.forEach(stop => bounds.extend([stop.lng, stop.lat]));
        map.fitBounds(bounds, { padding: 40, maxZoom: 14, duration: 0 });
      }
    };
    map.on("load", onLoad);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.resize()) : null;
    observer?.observe(ref.current);
    return () => { observer?.disconnect(); map.off("load", onLoad); map.off("error", onError); markers.forEach(marker => marker.remove()); map.remove(); };
  }, [stops]);
  return <div>
    <div ref={ref} className="h-72 w-full rounded-xl border border-slate-200 bg-slate-100 sm:h-96" aria-label="نقشهٔ تقریبی مقصدهای مسیر" />
    {error && <p role="status" className="mt-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">دریافت نقشه ممکن است با مشکل مواجه شده باشد؛ فهرست مقصدها در پایین همچنان در دسترس است.</p>}
  </div>;
}
