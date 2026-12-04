"use client";
// Live Operations Map — MapLibre GL + OSM tiles + GeoJSON sources.
// Visitor markers move from the centralized simulation store; nothing else creates timers.
import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import type { Map as MlMap, Marker } from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Plus, Minus, Maximize2, MapPin, Building2, Layers, Radio, Play, Pause, RotateCcw, Square,
  X, Phone, UserRound, ClipboardPlus, ShoppingCart, ChevronDown, Navigation, LocateFixed,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { useSimulation } from "@/lib/store/simulation";
import { buildCurvedPath, boundsOf, type LngLat } from "@/infrastructure/maps/geo";
import { HQ } from "@/infrastructure/mock/reference-data";
import { Badge, Button, Card, DemoBadge, useToast } from "@/components/ui";
import { cn, formatNumber, formatToman, timeAgoFa, toFaDigits } from "@/lib/format";
import { VISITOR_STATUS_LABELS, type Customer, type Territory, type User, type VisitorStatus } from "@/lib/types";
import { formatJalali } from "@/lib/format";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const STATUS_COLOR: Record<VisitorStatus, string> = {
  online: "#10b981", moving: "#276e54", at_customer: "#0ea5e9", offline: "#94a3b8",
  on_break: "#f59e0b", not_started: "#64748b", shift_completed: "#059669", gps_disabled: "#f43f5e",
};

interface RouteLite {
  id: string; name: string; visitorId: string; date: string; status: string;
  stops: Array<{ customerId: string; sequence: number }>;
  distanceKm: number; durationMin: number; simulated: boolean;
}
interface TrackPoint { visitorId: string; ts: string; lat: number; lng: number; }

type LayerToggles = { visitors: boolean; customers: boolean; routes: boolean; territories: boolean; tracks: boolean };

export function LiveMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const hqMarkerRef = useRef<Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [toggles, setToggles] = useState<LayerToggles>({ visitors: true, customers: true, routes: true, territories: true, tracks: true });
  const [territoryFilter, setTerritoryFilter] = useState("");
  const [visitorFilter, setVisitorFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedVisitorId, setSelectedVisitorId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<"feed" | "visitor" | "customer">("feed");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const toast = useToast();

  const liveVisitors = useSimulation(s => s.visitors);
  const simEvents = useSimulation(s => s.events);
  const simStatus = useSimulation(s => s.status);
  const simSpeed = useSimulation(s => s.speed);
  const simTick = useSimulation(s => s.tick);

  const { data: customers = [] } = useQuery({ queryKey: ["map-customers"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200, has_location: 1 }).then(r => r.data) });
  const { data: territories = [] } = useQuery({ queryKey: ["map-territories"], queryFn: () => api.get<Territory[]>("/territories").then(r => r.data) });
  const { data: routes = [] } = useQuery({ queryKey: ["map-routes"], queryFn: () => api.get<RouteLite[]>("/routes", { per_page: 50 }).then(r => r.data) });
  const { data: visitorUsers = [] } = useQuery({ queryKey: ["map-visitors"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: trackPoints = [] } = useQuery({
    queryKey: ["map-track", selectedVisitorId],
    queryFn: () => api.get<TrackPoint[]>(`/visitors/${selectedVisitorId}/locations`).then(r => r.data),
    enabled: !!selectedVisitorId,
  });
  const { data: customerDetail } = useQuery({
    queryKey: ["customer-detail", selectedCustomerId],
    queryFn: () => api.get<Customer & { assignedVisitor: User | null; visits: Array<{ id: string; plannedAt: string; status: string }>; orders: Array<{ id: string; code: string; total: number; createdAt: string }> }>(`/customers/${selectedCustomerId}`).then(r => r.data),
    enabled: !!selectedCustomerId,
  });
  const { data: visitorDetail } = useQuery({
    queryKey: ["visitor-detail", selectedVisitorId],
    queryFn: () => api.get<User & { stats: { completedVisits: number; totalOrders: number; totalSales: number; conversionRate: number } }>(`/visitors/${selectedVisitorId}`).then(r => r.data),
    enabled: !!selectedVisitorId,
  });
  const { data: seededEvents } = useQuery({ queryKey: ["seeded-events"], queryFn: () => api.get<Array<{ id: string; createdAt: string; message: string; type: string; lat?: number | null; lng?: number | null; visitorId?: string | null }>>("/events", { per_page: 8 }).then(r => r.data) });

  /* ── Create map once ── */
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
        sources: {
          osm: { type: "raster", tiles: [TILE_URL], tileSize: 256, attribution: "© OpenStreetMap contributors | دادهٔ نقشه نمایشی" },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: [51.668, 32.6546], zoom: 11.6, minZoom: 9, maxZoom: 17, attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.on("load", () => setMapReady(true));
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; setMapReady(false); };
  }, []);

  /* ── Layers & sources after load + data ready ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || territories.length === 0) return;

    // Territories
    if (!map.getSource("territories")) {
      map.addSource("territories", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: territories.map(t => ({
            type: "Feature",
            properties: { id: t.id, name: t.name, color: t.color },
            geometry: { type: "Polygon", coordinates: [[...t.polygon, t.polygon[0]]] },
          })),
        },
      });
      map.addLayer({ id: "territories-fill", type: "fill", source: "territories", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.13 } });
      map.addLayer({ id: "territories-line", type: "line", source: "territories", paint: { "line-color": ["get", "color"], "line-width": 2, "line-dasharray": [2, 1.4] } });
    }

    // Customers (clustered)
    if (!map.getSource("customers")) {
      const fc = customersToFC(customers, territoryFilter);
      map.addSource("customers", { type: "geojson", data: fc, cluster: true, clusterRadius: 46, clusterMaxZoom: 13 });
      map.addLayer({
        id: "customers-clusters", type: "circle", source: "customers", filter: ["has", "point_count"],
        paint: { "circle-color": "#276e54", "circle-opacity": 0.88, "circle-stroke-width": 2, "circle-stroke-color": "#ffffff",
          "circle-radius": ["step", ["get", "point_count"], 14, 20, 19, 50, 25] },
      });
      map.addLayer({
        id: "customers-cluster-count", type: "symbol", source: "customers", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"] },
        paint: { "text-color": "#ffffff" },
      });
      map.addLayer({
        id: "customers-unclustered", type: "circle", source: "customers", filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": ["case", [">", ["get", "balance"], 0], "#c2410c", "#1d6fb8"],
          "circle-radius": 6.5, "circle-stroke-width": 1.8, "circle-stroke-color": "#ffffff", "circle-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "customers-highlight", type: "circle", source: "customers",
        filter: ["==", ["get", "id"], "__none__"],
        paint: { "circle-color": "transparent", "circle-radius": 11, "circle-stroke-width": 3, "circle-stroke-color": "#f59e0b" },
      });
      map.on("click", "customers-unclustered", e => {
        const f = e.features?.[0]; if (!f) return;
        setSelectedCustomerId(String(f.properties?.id)); setPanelTab("customer");
      });
      map.on("click", "customers-clusters", e => {
        const f = e.features?.[0]; if (!f) return;
        const clusterId = f.properties?.cluster_id;
        (map.getSource("customers") as maplibregl.GeoJSONSource).getClusterExpansionZoom(clusterId).then((zoom: number) => {
          map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.4 });
        });
      });
      map.on("mouseenter", "customers-unclustered", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "customers-unclustered", () => { map.getCanvas().style.cursor = ""; });
    }

    // Routes (polylines through stops)
    if (!map.getSource("routes")) {
      const features: GeoJSON.Feature[] = routes.map(r => {
        const pts: LngLat[] = [[HQ.lng, HQ.lat]];
        for (const s of [...r.stops].sort((a, b) => a.sequence - b.sequence)) {
          const c = customers.find(c => c.id === s.customerId);
          if (c?.lat != null && c.lng != null) pts.push([c.lng, c.lat]);
        }
        pts.push([HQ.lng, HQ.lat]);
        return { type: "Feature", properties: { id: r.id, name: r.name, visitorId: r.visitorId }, geometry: { type: "LineString", coordinates: buildCurvedPath(pts) } } as GeoJSON.Feature;
      });
      map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features } });
      map.addLayer({ id: "routes-line", type: "line", source: "routes", paint: { "line-color": "#f59e0b", "line-width": 2.5, "line-dasharray": [3, 2], "line-opacity": 0.9 } });
    }

    // Historical track (for selected visitor)
    if (!map.getSource("track")) {
      map.addSource("track", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "track-line", type: "line", source: "track", paint: { "line-color": "#12312a", "line-width": 3, "line-opacity": 0.75 } });
    }

    // HQ marker
    if (!hqMarkerRef.current) {
      const el = document.createElement("div");
      el.innerHTML = `<div style="width:34px;height:34px;border-radius:10px;background:#12312a;border:2px solid #f5b53f;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.35)" title="انبار مرکزی چراغستان"><svg width="16" height="16" viewBox="0 0 24 24" fill="#f5b53f"><path d="M13 2 3 14h7l-1 8 11-13h-7l0-7z"/></svg></div>`;
      hqMarkerRef.current = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([HQ.lng, HQ.lat]).addTo(map);
    }
  }, [mapReady, territories, customers, routes, territoryFilter]);

  /* ── Update customer source when filter changes ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource("customers")) return;
    (map.getSource("customers") as maplibregl.GeoJSONSource).setData(customersToFC(customers, territoryFilter));
  }, [territoryFilter, customers, mapReady]);

  /* ── Update track source ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource("track")) return;
    const features = trackPoints.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: trackPoints.map(p => [p.lng, p.lat]) } }] : [];
    (map.getSource("track") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features } as GeoJSON.FeatureCollection);
  }, [trackPoints, mapReady]);

  /* ── Layer visibility toggles ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const setVis = (id: string, on: boolean) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
    setVis("territories-fill", toggles.territories); setVis("territories-line", toggles.territories);
    setVis("routes-line", toggles.routes);
    setVis("customers-clusters", toggles.customers); setVis("customers-cluster-count", toggles.customers); setVis("customers-unclustered", toggles.customers); setVis("customers-highlight", toggles.customers);
    setVis("track-line", toggles.tracks);
  }, [toggles, mapReady]);

  /* ── Highlight selected customer ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer("customers-highlight")) return;
    map.setFilter("customers-highlight", ["==", ["get", "id"], selectedCustomerId ?? "__none__"]);
  }, [selectedCustomerId, mapReady]);

  /* ── Visitor DOM markers (updated imperatively each tick) ── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const seen = new Set<string>();
    for (const v of Object.values(liveVisitors)) {
      seen.add(v.id);
      const visible = toggles.visitors
        && (!visitorFilter || v.id === visitorFilter)
        && (!statusFilter || v.status === statusFilter)
        && (!territoryFilter || v.territoryId === territoryFilter);
      let marker = markersRef.current.get(v.id);
      const existed = !!marker;
      if (!marker) {
        const el = document.createElement("button");
        el.className = `visitor-marker ${v.status}`;
        el.style.background = STATUS_COLOR[v.status];
        el.setAttribute("aria-label", `ویزیتور ${v.name}`);
        el.innerHTML = `<span>${v.initials}</span>`;
        el.addEventListener("click", ev => {
          ev.stopPropagation();
          setSelectedVisitorId(v.id); setPanelTab("visitor");
        });
        marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([v.lng, v.lat]).addTo(map);
        markersRef.current.set(v.id, marker);
      }
      const m = marker as Marker;
      m.setLngLat([v.lng, v.lat]);
      const el = m.getElement();
      el.style.display = visible ? "" : "none";
      el.className = `visitor-marker ${v.status}`;
      el.style.background = STATUS_COLOR[v.status];
    }
    return () => { /* markers persist across renders */ };
  }, [liveVisitors, toggles.visitors, visitorFilter, statusFilter, territoryFilter, mapReady]);

  const flyTo = (lat: number, lng: number, zoom = 13.5) => mapRef.current?.flyTo({ center: [lng, lat], zoom, speed: 1.4 });
  const fitAll = () => {
    const pts: LngLat[] = customers.filter(c => c.lat != null).map(c => [c.lng!, c.lat!]);
    Object.values(liveVisitors).forEach(v => pts.push([v.lng, v.lat]));
    if (!pts.length || !mapRef.current) return;
    const [[minX, minY], [maxX, maxY]] = boundsOf(pts);
    mapRef.current.fitBounds([[minX, minY], [maxX, maxY]], { padding: 60, duration: 800 });
  };

  const combinedFeed = useMemo(() => {
    const seeded = (seededEvents ?? []).map(e => ({ ...e, demo: true as const, live: false }));
    const live = simEvents.map(e => ({ ...e, live: true }));
    return [...live, ...seeded].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
  }, [simEvents, seededEvents]);

  const selectedLiveVisitor = selectedVisitorId ? liveVisitors[selectedVisitorId] : null;

  return (
    <div className="relative h-[calc(100vh-7.5rem)] min-h-[560px] overflow-hidden rounded-2xl border border-slate-200 shadow-card">
      {/* Map canvas */}
      <div ref={containerRef} className="absolute inset-0" aria-label="نقشه عملیات زنده — اصفهان" />

      {/* Top-left: title + layer toggles */}
      <div className="absolute right-3 top-3 z-10 w-60 space-y-2">
        <div className="rounded-xl border border-slate-200 bg-white/95 p-3 shadow-pop backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Navigation size={15} className="text-brand-700" />
              <span className="text-[12px] font-extrabold text-slate-800">نقشه عملیات زنده</span>
            </div>
            <DemoBadge />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <button onClick={() => setFiltersOpen(v => !v)} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50">
              <Layers size={12} />فیلترها<ChevronDown size={11} className={cn("transition-transform", filtersOpen && "rotate-180")} />
            </button>
            <div className="flex items-center gap-1">
              <button onClick={() => mapRef.current?.zoomIn()} aria-label="بزرگ‌نمایی" className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"><Plus size={13} /></button>
              <button onClick={() => mapRef.current?.zoomOut()} aria-label="کوچک‌نمایی" className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"><Minus size={13} /></button>
              <button onClick={fitAll} aria-label="نمایش همه" className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"><Maximize2 size={13} /></button>
              <button onClick={() => mapRef.current?.flyTo({ center: [51.668, 32.6546], zoom: 11.6 })} aria-label="مرکز شهر" className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"><LocateFixed size={13} /></button>
            </div>
          </div>
          {filtersOpen && (
            <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2">
              <select value={visitorFilter} onChange={e => setVisitorFilter(e.target.value)} className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px]" aria-label="فیلتر ویزیتور">
                <option value="">همه ویزیتورها</option>
                {visitorUsers.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              <select value={territoryFilter} onChange={e => setTerritoryFilter(e.target.value)} className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px]" aria-label="فیلتر قلمرو">
                <option value="">همه قلمروها</option>
                {territories.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px]" aria-label="فیلتر وضعیت">
                <option value="">همه وضعیت‌ها</option>
                {Object.entries(VISITOR_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          )}
          {/* Layer toggles */}
          <div className="mt-2 grid grid-cols-2 gap-1 border-t border-slate-100 pt-2 text-[10px] font-semibold text-slate-600">
            {([
              ["visitors", "ویزیتورهای زنده"], ["customers", "مشتریان"], ["routes", "مسیرها"], ["territories", "قلمروها"], ["tracks", "مسیر تاریخی"],
            ] as Array<[keyof LayerToggles, string]>).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-100 bg-slate-50/60 px-2 py-1.5 hover:border-brand-200">
                <input type="checkbox" checked={toggles[key]} onChange={() => setToggles(t => ({ ...t, [key]: !t[key] }))} className="accent-[#276e54]" />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel */}
      <div className="absolute left-3 top-3 z-10 flex max-h-[calc(100%-6.5rem)] w-80 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-pop backdrop-blur">
        {/* Tabs */}
        <div className="flex border-b border-slate-100 text-[10.5px] font-bold">
          {([["feed", "رویدادها"], ["visitor", "ویزیتور"], ["customer", "مشتری"]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setPanelTab(key)}
              className={cn("flex-1 py-2.5 transition-colors", panelTab === key ? "border-b-2 border-brand-600 text-brand-800" : "text-slate-400 hover:text-slate-600")}>
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {panelTab === "feed" && (
            <div className="divide-y divide-slate-50">
              {combinedFeed.length === 0 && <p className="p-6 text-center text-[11px] text-slate-400">هنوز رویدادی ثبت نشده است.</p>}
              {combinedFeed.map(e => (
                <button key={e.id} onClick={() => { if (e.lat != null && e.lng != null) flyTo(e.lat, e.lng); }}
                  className="flex w-full items-start gap-2 px-3 py-2 text-right transition-colors hover:bg-slate-50">
                  <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", "live" in e && e.live ? "animate-pulse bg-rose-500" : "bg-slate-300")} />
                  <span className="min-w-0">
                    <span className="block text-[10.5px] leading-5 text-slate-600">{e.message}</span>
                    <span className="mt-0.5 flex items-center gap-1 text-[8.5px] text-slate-400">
                      {"live" in e && e.live && <span className="font-extrabold text-rose-500">LIVE</span>}
                      {formatJalali(e.createdAt, true)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {panelTab === "visitor" && (
            selectedLiveVisitor ? (
              <div className="p-3">
                <div className="flex items-center gap-2.5">
                  <div className="grid h-12 w-12 place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: selectedLiveVisitor.color }}>{selectedLiveVisitor.initials}</div>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-extrabold text-slate-800">{selectedLiveVisitor.name}</div>
                    <div className="mt-0.5"><Badge tone={selectedLiveVisitor.status === "offline" ? "rose" : selectedLiveVisitor.status === "at_customer" ? "sky" : "green"}>{VISITOR_STATUS_LABELS[selectedLiveVisitor.status]}</Badge></div>
                  </div>
                  <button onClick={() => setSelectedVisitorId(null)} className="mr-auto rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={15} /></button>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[10.5px]">
                  {[
                    ["سرعت فعلی", `${toFaDigits(Math.round(selectedLiveVisitor.speedKmh))} km/h`],
                    ["آخرین بروزرسانی", timeAgoFa(selectedLiveVisitor.lastUpdateIso)],
                    ["مسیر امروز", selectedLiveVisitor.routeName ?? "—"],
                    ["فشار GPS (دقت)", "شبیه‌سازی ±۵m"],
                    ["ویزیت تکمیل‌شده امروز", visitorDetail ? toFaDigits(visitorDetail.stats.completedVisits) : "…"],
                    ["سفارشات کل", visitorDetail ? toFaDigits(visitorDetail.stats.totalOrders) : "…"],
                  ].map(([k2, v]) => (
                    <div key={String(k2)} className="rounded-lg bg-slate-50 px-2 py-1.5">
                      <dt className="text-[9px] text-slate-400">{k2}</dt>
                      <dd className="mt-0.5 truncate font-bold text-slate-700" title={String(v)}>{String(v)}</dd>
                    </div>
                  ))}
                </dl>
                {visitorDetail && (
                  <div className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-[10.5px] text-brand-900">
                    فروش کل: <b className="font-num">{formatToman(visitorDetail.stats.totalSales, true)}</b> · نرخ تبدیل: <b className="font-num">{toFaDigits(visitorDetail.stats.conversionRate)}٪</b>
                  </div>
                )}
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <Link href={`/visitors/${selectedLiveVisitor.id}`} className="flex items-center justify-center gap-1 rounded-lg bg-brand-700 px-2 py-2 text-[10px] font-bold text-white hover:bg-brand-800"><UserRound size={12} />پروفایل کامل</Link>
                  <a href={`tel:${selectedLiveVisitor.phone}`} className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50"><Phone size={12} />تماس تلفنی</a>
                  <button onClick={() => flyTo(selectedLiveVisitor.lat, selectedLiveVisitor.lng, 14.5)} className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50"><MapPin size={12} />مرکز روی نقشه</button>
                  <Link href="/tasks" className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50"><ClipboardPlus size={12} />ارجاع وظیفه</Link>
                </div>
              </div>
            ) : <p className="p-6 text-center text-[11px] text-slate-400">برای مشاهده جزئیات، روی نشانگر یک ویزیتور روی نقشه کلیک کنید.</p>
          )}

          {panelTab === "customer" && (
            customerDetail ? (
              <div className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-11 w-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><Building2 size={19} /></div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-extrabold leading-5 text-slate-800">{customerDetail.name}</div>
                      <div className="mt-0.5 text-[9px] text-slate-400">{customerDetail.category}</div>
                    </div>
                  </div>
                  <button onClick={() => setSelectedCustomerId(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={15} /></button>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[10.5px]">
                  {[
                    ["شخص رابط", customerDetail.contactPerson],
                    ["تلفن", customerDetail.phones[0]],
                    ["مانده‌حساب (دمو)", customerDetail.outstandingBalance > 0 ? formatToman(customerDetail.outstandingBalance, true) : "تسویه"],
                    ["خرید کل", formatToman(customerDetail.totalPurchases, true)],
                    ["آخرین ویزیت", customerDetail.lastVisitAt ? formatJalali(customerDetail.lastVisitAt) : "—"],
                    ["ویزیتور اختصاصی", customerDetail.assignedVisitor?.name ?? "—"],
                  ].map(([k2, v]) => (
                    <div key={String(k2)} className="rounded-lg bg-slate-50 px-2 py-1.5">
                      <dt className="text-[9px] text-slate-400">{k2}</dt>
                      <dd className="mt-0.5 truncate font-bold text-slate-700" title={String(v)}>{String(v)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 rounded-lg border border-slate-100 bg-slate-50/50 px-2 py-1.5 text-[9px] leading-4 text-slate-500">{customerDetail.address}</p>
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <Link href={`/customers/${customerDetail.id}`} className="flex items-center justify-center gap-1 rounded-lg bg-brand-700 px-2 py-2 text-[10px] font-bold text-white hover:bg-brand-800"><Building2 size={12} />پرونده مشتری</Link>
                  <Link href={`/orders/new?customer=${customerDetail.id}`} className="flex items-center justify-center gap-1 rounded-lg bg-amber-500 px-2 py-2 text-[10px] font-bold text-[#12312a] hover:bg-amber-400"><ShoppingCart size={12} />ثبت سفارش</Link>
                </div>
              </div>
            ) : <p className="p-6 text-center text-[11px] text-slate-400">برای مشاهده جزئیات، روی نشانگر یک مشتری کلیک کنید.</p>
          )}
        </div>
      </div>

      {/* Bottom-center: simulation controls */}
      <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-slate-800/20 bg-[#12312a]/95 px-3 py-2 shadow-pop backdrop-blur">
        <span className="flex items-center gap-1.5 text-[10px] font-extrabold text-amber-400"><Radio size={13} className={simStatus === "running" ? "animate-pulse" : ""} />DEMO LIVE</span>
        <span className="hidden h-4 w-px bg-white/15 sm:block" />
        <button onClick={() => (simStatus === "running" ? useSimulation.getState().pause() : useSimulation.getState().start())}
          aria-label={simStatus === "running" ? "توقف موقت" : "شروع شبیه‌سازی"}
          className="grid h-8 w-8 place-items-center rounded-full bg-amber-400 text-[#12312a] transition-transform hover:scale-105">
          {simStatus === "running" ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="mr-0.5" />}
        </button>
        <button onClick={() => useSimulation.getState().stop()} aria-label="توقف" className="grid h-8 w-8 place-items-center rounded-full border border-white/15 text-emerald-100/80 hover:bg-white/10"><Square size={12} fill="currentColor" /></button>
        <button onClick={() => { useSimulation.getState().reset(); toast("شبیه‌ساز به حالت اولیه بازنشانی شد", "info"); }} aria-label="بازنشانی" className="grid h-8 w-8 place-items-center rounded-full border border-white/15 text-emerald-100/80 hover:bg-white/10"><RotateCcw size={13} /></button>
        <span className="h-4 w-px bg-white/15" />
        <div className="flex items-center gap-1" role="group" aria-label="سرعت شبیه‌سازی">
          {([1, 2, 4, 8] as const).map(s => (
            <button key={s} onClick={() => useSimulation.getState().setSpeed(s)}
              className={cn("h-7 w-8 rounded-lg text-[10px] font-extrabold transition-colors font-num", simSpeed === s ? "bg-emerald-400 text-[#12312a]" : "text-emerald-100/70 hover:bg-white/10")}>
              {toFaDigits(s)}×
            </button>
          ))}
        </div>
        <span className="hidden text-[8.5px] text-emerald-100/40 md:block">GPS شبیه‌سازی‌شده</span>
      </div>
    </div>
  );
}

function customersToFC(customers: Customer[], territoryFilter: string): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: customers
      .filter(c => c.lat != null && c.lng != null && (!territoryFilter || c.territoryId === territoryFilter))
      .map(c => ({
        type: "Feature",
        properties: { id: c.id, name: c.name, category: c.category, balance: c.outstandingBalance },
        geometry: { type: "Point", coordinates: [c.lng!, c.lat!] },
      })),
  };
}
