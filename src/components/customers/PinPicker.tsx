"use client";
// ─── Pin picker: «این مغازه کجاست؟» ───
// A small, RTL-friendly map used in two places:
//   • on the operations map, when pinning a shop that has no location yet;
//   • inside the customer profile, when correcting an address.
// It always tells the truth: a simulated/approximate pin is labelled as such, and the
// coordinates are written back as plain lat/lng so the caller decides what to save.
import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import type { Map as MlMap, Marker } from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Crosshair, Loader2, LocateFixed, MapPin } from "lucide-react";
import { Button } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { HQ } from "@/infrastructure/mock/reference-data";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export interface PinPickerProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
  /** existing customer pins to show for context (never editable here) */
  context?: Array<{ id: string; name: string; lat: number | null; lng: number | null }>;
  /** highlight ring around an existing shop, e.g. the candidate being merged */
  focus?: { lat: number; lng: number } | null;
  height?: number;
  className?: string;
  /** compact = no helper text, used inside modals */
  compact?: boolean;
}

export function PinPicker({ lat, lng, onChange, context = [], focus = null, height = 240, className, compact = false }: PinPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const contextMarkersRef = useRef<Marker[]>([]);
  const onChangeRef = useRef(onChange);
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsNote, setGpsNote] = useState<string | null>(null);

  // Keep the newest callback without re-creating the map on every render.
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const points = useMemo(() => context.filter(c => c.lat != null && c.lng != null), [context]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: { osm: { type: "raster", tiles: [TILE_URL], tileSize: 256, attribution: "© OpenStreetMap contributors" } },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: [lng ?? HQ.lng, lat ?? HQ.lat],
      zoom: lat != null && lng != null ? 14.5 : 12,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.on("load", () => setReady(true));
    // Clicking the map drops (or moves) the pin — the most direct way to answer «کجاست؟»
    map.on("click", event => onChangeRef.current(event.lngLat.lat, event.lngLat.lng));
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.resize()) : null;
    observer?.observe(containerRef.current);
    return () => {
      observer?.disconnect();
      markerRef.current?.remove(); markerRef.current = null;
      contextMarkersRef.current.forEach(marker => marker.remove()); contextMarkersRef.current = [];
      map.remove(); mapRef.current = null; setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the map is created once; moves are handled below
  }, []);

  /* Keep the draggable pin in sync with the value */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (lat == null || lng == null) { markerRef.current?.remove(); markerRef.current = null; return; }
    if (!markerRef.current) {
      const element = document.createElement("div");
      element.className = "flex h-9 w-9 -translate-y-1 items-center justify-center rounded-full bg-brand-700 text-white shadow-pop ring-2 ring-white";
      element.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 21s7-5.686 7-11a7 7 0 1 0-14 0c0 5.314 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>';
      element.setAttribute("aria-label", "موقعیت انتخاب‌شده");
      markerRef.current = new maplibregl.Marker({ element, anchor: "bottom", draggable: true })
        .setLngLat([lng, lat])
        .addTo(map);
      markerRef.current.on("dragend", () => {
        const position = markerRef.current?.getLngLat();
        if (position) onChangeRef.current(position.lat, position.lng);
      });
    } else {
      markerRef.current.setLngLat([lng, lat]);
    }
  }, [lat, lng, ready]);

  /* Context pins (other shops) + focus ring */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    contextMarkersRef.current.forEach(marker => marker.remove());
    contextMarkersRef.current = points.map(customer => {
      const element = document.createElement("div");
      element.className = "h-3 w-3 rounded-full border-2 border-white bg-sky-500/80 shadow";
      element.title = customer.name;
      return new maplibregl.Marker({ element, anchor: "center" }).setLngLat([customer.lng!, customer.lat!]).addTo(map);
    });
    return () => { contextMarkersRef.current.forEach(marker => marker.remove()); contextMarkersRef.current = []; };
  }, [points, ready]);

  const locate = () => {
    setGpsNote(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsNote("این مرورگر موقعیت مکانی نمی‌دهد؛ نقطه را روی نقشه انتخاب کنید.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        setLocating(false);
        onChangeRef.current(position.coords.latitude, position.coords.longitude);
        mapRef.current?.flyTo({ center: [position.coords.longitude, position.coords.latitude], zoom: 16 });
        setGpsNote(`موقعیت ثبت شد (دقت حدود ${toFaDigits(Math.round(position.coords.accuracy))} متر)`);
      },
      () => {
        setLocating(false);
        setGpsNote("دسترسی به موقعیت مکانی ممکن نشد؛ نقطه را با کلیک روی نقشه انتخاب کنید.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="relative overflow-hidden rounded-xl border border-slate-200" style={{ height }}>
        <div ref={containerRef} className="absolute inset-0" aria-label="انتخاب موقعیت روی نقشه" />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between p-1.5">
          <span className="pointer-events-auto rounded-md bg-white/95 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-500 shadow">برای انتخاب نقطه، روی نقشه بزنید و نشانگر را بکشید</span>
        </div>
        <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1.5">
          <Button type="button" size="sm" variant="secondary" onClick={locate} disabled={locating}>
            {locating ? <Loader2 size={12} className="animate-spin" /> : <LocateFixed size={12} />}موقعیت من (GPS)
          </Button>
          {focus && (
            <Button type="button" size="sm" variant="ghost" onClick={() => mapRef.current?.flyTo({ center: [focus.lng, focus.lat], zoom: 15.5 })}>
              <Crosshair size={12} />نمایش موقعیت ثبت‌شده
            </Button>
          )}
        </div>
      </div>
      {!compact && (
        <p className="flex items-start gap-1 text-[9.5px] leading-5 text-slate-500">
          <MapPin size={10} className="mt-0.5 shrink-0" />
          {lat != null && lng != null
            ? <>مختصات انتخاب‌شده: <span dir="ltr" className="font-num font-bold text-slate-700">{lat.toFixed(5)}, {lng.toFixed(5)}</span></>
            : "هنوز نقطه‌ای انتخاب نشده است."}
          {gpsNote && <span className="mr-1 text-brand-700">· {gpsNote}</span>}
        </p>
      )}
      {compact && gpsNote && <p className="text-[9.5px] leading-5 text-brand-700">{gpsNote}</p>}
    </div>
  );
}
