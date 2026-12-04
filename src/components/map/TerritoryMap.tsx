"use client";
import { useEffect, useRef } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Territory } from "@/lib/types";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export function TerritoryMap({ territories }: { territories: Territory[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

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
      center: [51.668, 32.6546], zoom: 9.6, attributionControl: { compact: true },
    });
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || territories.length === 0) return;
    const update = () => {
      const fc: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: territories.filter(t => t.polygon.length >= 3).map(t => ({
          type: "Feature" as const,
          properties: { id: t.id, name: t.name, color: t.color },
          geometry: { type: "Polygon" as const, coordinates: [[...t.polygon, t.polygon[0]]] },
        })),
      };
      if (map.getSource("terr")) {
        (map.getSource("terr") as maplibregl.GeoJSONSource).setData(fc);
      } else {
        map.addSource("terr", { type: "geojson", data: fc });
        map.addLayer({ id: "terr-fill", type: "fill", source: "terr", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.22 } });
        map.addLayer({ id: "terr-line", type: "line", source: "terr", paint: { "line-color": ["get", "color"], "line-width": 2.2, "line-dasharray": [2.5, 1.5] } });
        map.on("click", "terr-fill", e => {
          const p = e.features?.[0]?.properties;
          if (p) new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setHTML(`<div style="padding:6px 10px;font-size:11px;font-weight:700">${p.name}</div>`).addTo(map);
        });
      }
    };
    if (map.isStyleLoaded()) update(); else map.once("load", update);
  }, [territories]);

  return <div ref={containerRef} className="h-56 w-full overflow-hidden rounded-xl border border-slate-200" aria-label="نقشه قلمروها" />;
}
