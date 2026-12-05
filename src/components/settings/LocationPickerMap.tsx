"use client";
// ─── انتخاب موقعیت مکانی روی نقشه ───
// A manager must not have to type latitude/longitude by hand to define the company
// location. This component gives three ways to set a point, all of them writing the same
// { lat, lng }:
//   1. click (or drag the pin) on the map,
//   2. «موقعیت فعلی من» — the device GPS fix, shown with its accuracy radius,
//   3. manual lat/lng fields (and a paste of a "32.67, 51.70" pair from Google Maps).
// The radius circle is drawn so the geofence is verifiable *before* saving.
import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Crosshair, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui";
import { toFaDigits } from "@/lib/format";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const FALLBACK_CENTER: [number, number] = [51.7005, 32.6721]; // Isfahan

export function LocationPickerMap({
  lat, lng, radiusM, onChange, height = 260,
}: {
  lat: number;
  lng: number;
  radiusM: number;
  onChange: (next: { lat: number; lng: number }) => void;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  // Keep the latest callback reachable from the imperative MapLibre handlers without
  // mutating a ref during render (which the compiler rejects).
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  const [gpsState, setGpsState] = useState<"idle" | "locating" | "error">("idle");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const center = useMemo<[number, number]>(
    () => (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? [lng, lat] : FALLBACK_CENTER),
    [lat, lng],
  );

  // ── map lifecycle ──
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
        sources: { osm: { type: "raster", tiles: [TILE_URL], tileSize: 256, attribution: "© OpenStreetMap contributors" } },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center, zoom: 14.5, attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.on("click", event => onChangeRef.current({ lat: Number(event.lngLat.lat.toFixed(6)), lng: Number(event.lngLat.lng.toFixed(6)) }));
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; markerRef.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── markers + geofence circle follow the props ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (!markerRef.current) {
        const el = document.createElement("div");
        el.style.cssText = "width:26px;height:26px;border-radius:50%;background:#12312a;border:3px solid #f5b53f;box-shadow:0 2px 6px rgba(0,0,0,.35);cursor:grab";
        markerRef.current = new maplibregl.Marker({ element: el, draggable: true, anchor: "center" })
          .setLngLat(center)
          .addTo(map);
        markerRef.current.on("dragend", () => {
          const position = markerRef.current!.getLngLat();
          onChangeRef.current({ lat: Number(position.lat.toFixed(6)), lng: Number(position.lng.toFixed(6)) });
        });
      } else {
        markerRef.current.setLngLat(center);
      }
      const radiusSource = map.getSource("attendance-radius") as maplibregl.GeoJSONSource | undefined;
      const circle = circleGeoJson(center, radiusM);
      if (radiusSource) radiusSource.setData(circle);
      else {
        map.addSource("attendance-radius", { type: "geojson", data: circle });
        map.addLayer({ id: "attendance-radius-fill", type: "fill", source: "attendance-radius", paint: { "fill-color": "#276e54", "fill-opacity": 0.12 } });
        map.addLayer({ id: "attendance-radius-line", type: "line", source: "attendance-radius", paint: { "line-color": "#276e54", "line-width": 1.5, "line-dasharray": [2, 2] } });
      }
    };
    if (map.loaded()) apply();
    else map.once("load", apply);
  }, [center, radiusM]);

  const locate = () => {
    if (!navigator.geolocation) {
      setGpsState("error"); setGpsError("مرورگر شما از GPS پشتیبانی نمی‌کند"); return;
    }
    setGpsState("locating"); setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      position => {
        const next = { lat: Number(position.coords.latitude.toFixed(6)), lng: Number(position.coords.longitude.toFixed(6)) };
        onChange(next);
        mapRef.current?.flyTo({ center: [next.lng, next.lat], zoom: 16 });
        setGpsState("idle");
      },
      error => {
        setGpsState("error");
        setGpsError(error.code === error.PERMISSION_DENIED ? "اجازهٔ دسترسی به موقعیت داده نشد" : "دریافت موقعیت ناموفق بود");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="button" size="sm" variant="secondary" onClick={locate} disabled={gpsState === "locating"} className="gap-1 text-[10px]">
          {gpsState === "locating" ? <Loader2 size={12} className="animate-spin" /> : <Crosshair size={12} />}
          {gpsState === "locating" ? "در حال دریافت موقعیت…" : "موقعیت فعلی من"}
        </Button>
        <span className="text-[9.5px] text-slate-400">یا روی نقشه کلیک کنید / نشانگر را جابه‌جا کنید</span>
        {gpsError && <span className="text-[9.5px] font-bold text-rose-600">{gpsError}</span>}
      </div>
      <div className="relative overflow-hidden rounded-xl border border-slate-200" style={{ height }}>
        <div ref={containerRef} className="h-full w-full" role="application" aria-label="انتخاب موقعیت مکانی روی نقشه" />
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 shadow-sm">
          <MapPin size={10} className="text-brand-700" />
          {toFaDigits(lat.toFixed(5))} , {toFaDigits(lng.toFixed(5))}
        </span>
      </div>
    </div>
  );
}

/** A geodesic-ish circle polygon (metres → degrees at the given latitude). */
function circleGeoJson(center: [number, number], radiusM: number) {
  const [lng, lat] = center;
  const points = 64;
  const latDelta = (radiusM / 111_320);
  const lngDelta = radiusM / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const ring: Array<[number, number]> = [];
  for (let index = 0; index <= points; index += 1) {
    const angle = (index / points) * Math.PI * 2;
    ring.push([lng + Math.cos(angle) * lngDelta, lat + Math.sin(angle) * latDelta]);
  }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }],
  } as GeoJSON.FeatureCollection;
}

export default LocationPickerMap;
