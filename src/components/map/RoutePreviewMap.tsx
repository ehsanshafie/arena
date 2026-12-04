"use client";
// Small preview map for the route builder: HQ + stops + demo polyline.
import { useEffect, useRef } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { HQ } from "@/infrastructure/mock/reference-data";
import { buildCurvedPath, type LngLat } from "@/infrastructure/maps/geo";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export interface PreviewStop { id: string; name: string; lat: number; lng: number }

export function RoutePreviewMap({ stops, path }: { stops: PreviewStop[]; path?: LngLat[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  // Create map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
        sources: { osm: { type: "raster", tiles: [TILE_URL], tileSize: 256, attribution: "© OpenStreetMap contributors | نقشه نمایشی" } },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: [HQ.lng, HQ.lat], zoom: 11.4, attributionControl: { compact: true },
    });
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; markersRef.current = []; };
  }, []);

  // Update line + markers when stops change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const update = () => {
      const lineCoords = path ?? buildCurvedPath([[HQ.lng, HQ.lat], ...stops.map(s => [s.lng, s.lat] as LngLat), [HQ.lng, HQ.lat]]);
      const lineData = { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: lineCoords } }] } as GeoJSON.FeatureCollection;
      if (map.getSource("route")) {
        (map.getSource("route") as maplibregl.GeoJSONSource).setData(lineData);
      } else {
        map.addSource("route", { type: "geojson", data: lineData });
        map.addLayer({ id: "route-line", type: "line", source: "route", paint: { "line-color": "#f59e0b", "line-width": 4, "line-dasharray": [2.5, 1.8] } });
      }
      // Markers
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      const hq = document.createElement("div");
      hq.innerHTML = `<div style="width:22px;height:22px;border-radius:6px;background:#12312a;border:2px solid #f5b53f;display:flex;align-items:center;justify-content:center;font-size:9px;color:#f5b53f;font-weight:800">HQ</div>`;
      markersRef.current.push(new maplibregl.Marker({ element: hq, anchor: "center" }).setLngLat([HQ.lng, HQ.lat]).addTo(map));
      stops.forEach((s, i) => {
        const el = document.createElement("div");
        el.innerHTML = `<div style="width:24px;height:24px;border-radius:50%;background:#276e54;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);color:#fff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center">${i + 1}</div>`;
        markersRef.current.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([s.lng, s.lat]).addTo(map));
      });
      // Fit bounds
      const all: LngLat[] = [[HQ.lng, HQ.lat], ...stops.map(s => [s.lng, s.lat] as LngLat)];
      if (all.length > 1) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const [x, y] of all) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
        map.fitBounds([[minX, minY], [maxX, maxY]], { padding: 46, duration: 500, maxZoom: 13 });
      }
    };
    if (map.isStyleLoaded()) update();
    else map.once("load", update);
  }, [stops, path]);

  return <div ref={containerRef} className="h-64 w-full overflow-hidden rounded-xl border border-slate-200" aria-label="پیش‌نمایش مسیر روی نقشه" />;
}
