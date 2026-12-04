"use client";
// Historical GPS playback: review a visitor's day on the map with play/pause/seek,
// stop detection and a transparent location-quality score. DEMO-labelled simulation.
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import * as maplibregl from "@/lib/maplibre-client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Play, Pause, SkipBack, SkipForward, Gauge, MapPin, OctagonPause, Route as RouteIcon,
  ShieldCheck, ShieldAlert, ShieldQuestion, AlertTriangle, Info, Check, X, OctagonX,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Card, Badge, Spinner, useToast } from "@/components/ui";
import { cn, toFaDigits, formatJalali } from "@/lib/format";
import { haversineM } from "@/infrastructure/maps/geo";
import { detectStops, locationQuality, nearestCustomer, splitSessions, type DetectedStop } from "@/lib/geo-intel";
import { STOP_REVIEW_ACTION_LABELS, type Customer, type LocationRecord, type StopReview } from "@/lib/types";
import type { GeofenceEvent } from "@/lib/geofence";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const QUALITY_META = {
  high: { label: "قابلیت اطمینان بالا", icon: ShieldCheck, tone: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  medium: { label: "قابلیت اطمینان متوسط", icon: ShieldCheck, tone: "text-amber-700 bg-amber-50 border-amber-200" },
  low: { label: "قابلیت اطمینان پایین", icon: ShieldAlert, tone: "text-orange-700 bg-orange-50 border-orange-200" },
  insufficient: { label: "شواهد ناکافی", icon: ShieldQuestion, tone: "text-rose-700 bg-rose-50 border-rose-200" },
} as const;

const SPEED_STEPS = [1, 4, 10, 30];

export function PlaybackPanel({ visitorId }: { visitorId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [simTime, setSimTime] = useState(0); // seconds since first observation
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);

  const { data: points = [], isLoading } = useQuery({
    queryKey: ["visitor-locations", visitorId],
    queryFn: () => api.get<LocationRecord[]>(`/visitors/${visitorId}/locations`).then(r => r.data),
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["customers-geo"],
    queryFn: () => api.get<Customer[]>("/customers", { per_page: 200, has_location: 1 }).then(r => r.data),
    staleTime: Infinity,
  });
  const qc = useQueryClient();
  const toast = useToast();
  const { data: geofence } = useQuery({
    queryKey: ["geofence-events", visitorId],
    queryFn: () => api.get<{ events: GeofenceEvent[]; note: string }>(`/geofence`, { visitorId }).then(r => r.data),
    staleTime: 60_000,
  });
  const { data: stopReviews = [] } = useQuery({
    queryKey: ["stop-reviews", visitorId],
    queryFn: () => api.get<StopReview[]>("/stop-reviews", { visitorId }).then(r => r.data),
    staleTime: 30_000,
  });
  const latestReview = useMemo(() => {
    const m = new Map<string, StopReview>();
    for (const r of stopReviews) if (!m.has(r.stopStartTs)) m.set(r.stopStartTs, r);
    return m;
  }, [stopReviews]);
  const reviewMutation = useMutation({
    mutationFn: (body: { visitorId: string; stopStartTs: string; action: StopReview["action"] }) => api.post("/stop-reviews", { ...body, note: "" }),
    onSuccess: () => { toast("طبقه‌بندی ثبت شد", "success"); qc.invalidateQueries({ queryKey: ["stop-reviews", visitorId] }); },
    onError: e => toast(e instanceof Error ? e.message : "ثبت طبقه‌بندی ممکن نشد (فقط مدیر/سرپرست)", "error"),
  });

  const sorted = useMemo(() => [...points].sort((a, b) => a.ts.localeCompare(b.ts)), [points]);
  const firstTs = sorted.length ? Date.parse(sorted[0].ts) : 0;
  const lastTs = sorted.length ? Date.parse(sorted[sorted.length - 1].ts) : 0;
  const durationSec = Math.max(0, Math.floor((lastTs - firstTs) / 1000));

  const stops = useMemo(() => detectStops(sorted), [sorted]);
  const quality = useMemo(() => locationQuality(sorted), [sorted]);
  // tracking sessions: consecutive observations closer than 10 minutes. Gaps are NEVER drawn as route.
  const sessionSegments = useMemo(() => {
    const sessions = splitSessions(sorted.map(p => ({ ...p, ts: Date.parse(p.ts) })), 10);
    return sessions.map(sess => sess.map(p => [p.lng, p.lat] as [number, number]));
  }, [sorted]);
  const stats = useMemo(() => {
    let dist = 0, maxSpeed = 0;
    for (let i = 1; i < sorted.length; i++) {
      dist += haversineM([sorted[i - 1].lng, sorted[i - 1].lat], [sorted[i].lng, sorted[i].lat]);
      if (sorted[i].speed > maxSpeed) maxSpeed = sorted[i].speed;
    }
    return { distKm: dist / 1000, maxSpeedKmh: maxSpeed * 3.6, samples: sorted.length };
  }, [sorted]);

  // current position (interpolated between neighbouring observations)
  const current = useMemo(() => {
    if (!sorted.length) return null;
    const t = firstTs + simTime * 1000;
    let lo = 0, hi = sorted.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (Date.parse(sorted[mid].ts) < t) lo = mid + 1; else hi = mid; }
    const i = Math.max(0, lo);
    if (i === 0 || Date.parse(sorted[i].ts) <= t) return sorted[i];
    const a = sorted[i - 1], b = sorted[i];
    const ta = Date.parse(a.ts), tb = Date.parse(b.ts);
    const f = tb === ta ? 0 : (t - ta) / (tb - ta);
    return { ...a, lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, speed: a.speed + (b.speed - a.speed) * f };
  }, [sorted, firstTs, simTime]);

  const locate = useCallback((lat: number, lng: number, heading = 0) => {
    const map = mapRef.current;
    if (!map) return;
    const el = document.createElement("div");
    el.innerHTML = `<div style="width:30px;height:30px;border-radius:50%;background:#276e54;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(16,24,40,.45);display:grid;place-items:center;transform:rotate(${heading}deg)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="#fde68a"><path d="M12 2 L19 21 L12 16.5 L5 21 Z"/></svg></div>`;
    if (markerRef.current) { markerRef.current.setLngLat([lng, lat]); return; }
    markerRef.current = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(map);
  }, []);

  // map init once we have data
  useEffect(() => {
    if (!containerRef.current || mapRef.current || sorted.length === 0) return;
    const mid = sorted[Math.floor(sorted.length / 2)];
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
        sources: { osm: { type: "raster", tiles: [TILE_URL], tileSize: 256, attribution: "© OpenStreetMap contributors | مسیر نمایشی" } },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: [mid.lng, mid.lat], zoom: 12.5, attributionControl: { compact: true },
    });
    mapRef.current = map;
    const onLoad = () => {
      const trailFC = { type: "FeatureCollection" as const, features: sessionSegments.filter(seg => seg.length > 1).map(seg => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: seg } })) };
      map.addSource("trail", { type: "geojson", data: trailFC });
      map.addLayer({ id: "trail-line", type: "line", source: "trail", paint: { "line-color": "#94a3b8", "line-width": 3, "line-opacity": 0.9, "line-dasharray": [1.5, 1.5] } });
      // session boundary markers — «داده‌ای ثبت نشده» points
      for (let i = 1; i < sorted.length; i++) {
        if (Date.parse(sorted[i].ts) - Date.parse(sorted[i - 1].ts) > 10 * 60_000) {
          const mid: [number, number] = [(sorted[i - 1].lng + sorted[i].lng) / 2, (sorted[i - 1].lat + sorted[i].lat) / 2];
          const el = document.createElement("div");
          el.title = "شکاف بدون مشاهده — مسیری بین این دو نقطه ترسیم نشده است";
          el.innerHTML = '<div style="width:20px;height:20px;border-radius:50%;background:#fff;border:2px dashed #94a3b8;display:grid;place-items:center;font-size:10px;color:#64748b">؟</div>';
          new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(mid).addTo(map);
        }
      }
      // stop markers
      for (const s of stops) {
        const el = document.createElement("div");
        el.innerHTML = `<div style="width:22px;height:22px;border-radius:6px;background:#f59e0b;border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.35);display:grid;place-items:center"><svg width="10" height="10" viewBox="0 0 24 24" fill="#78350f"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></div>`;
        stopMarkersRef.current.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([s.lng, s.lat]).addTo(map));
      }
      // fit trail
      const b = new maplibregl.LngLatBounds();
      for (const p of sorted) b.extend([p.lng, p.lat]);
      map.fitBounds(b, { padding: 44, maxZoom: 15, duration: 0 });
      // place marker at start
      locate(sorted[0].lat, sorted[0].lng, sorted[0].heading);
    };
    if (map.isStyleLoaded()) onLoad(); else map.once("load", onLoad);
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); stopMarkersRef.current = []; markerRef.current = null; map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted.length]);

  // advance simulation clock
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setSimTime(s => {
        const next = s + SPEED_STEPS[speedIdx] * 0.25;
        if (next >= durationSec) { setPlaying(false); return durationSec; }
        return next;
      });
    }, 250);
    return () => window.clearInterval(t);
  }, [playing, speedIdx, durationSec]);

  // keep marker + time in sync
  useEffect(() => {
    if (current) locate(current.lat, current.lng, sorted[Math.max(0, sorted.findIndex(p => Date.parse(p.ts) >= firstTs + simTime * 1000))]?.heading ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, locate]);

  const seekTo = (iso: string) => setSimTime(Math.max(0, Math.floor((Date.parse(iso) - firstTs) / 1000)));
  const jumpStop = (dir: 1 | -1) => {
    const cur = firstTs + simTime * 1000;
    const starts = stops.map(s => Date.parse(s.startTs));
    let target: number | undefined;
    if (dir === 1) target = starts.find(t => t > cur + 1000);
    else { const prev = [...starts].reverse().find(t => t < cur - 1000); target = prev; }
    if (target != null) setSimTime(Math.floor((target - firstTs) / 1000));
  };
  const currentTime = new Date(firstTs + simTime * 1000);
  const qMeta = QUALITY_META[quality.level];

  if (isLoading) return <Spinner label="در حال بارگذاری ردپای GPS…" />;
  if (sorted.length === 0) return <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-[11px] text-slate-400">برای امروز مشاهداتی ثبت نشده است. ردپای GPS فقط برای ویزیتورهای متصل به شبیه‌ساز موجود است.</div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[9px] font-bold text-amber-700"><Info size={11} />ردپای موقعیت <b>شبیه‌سازی‌شده</b> (DEMO) است و صرفاً برای نمایش قابلیت بازپخش ثبت شده — مختصات واقعی نیست.</p>
        <span className={cn("flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[9px] font-extrabold", qMeta.tone)}><qMeta.icon size={12} />{qMeta.label} — امتیاز {toFaDigits(quality.score)} از ۱۰۰</span>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {/* Map + transport controls */}
        <div className="lg:col-span-2">
          <div ref={containerRef} className="h-72 w-full overflow-hidden rounded-xl border border-slate-200" aria-label="نقشه بازپخش مسیر" />
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/60 p-2">
            <button onClick={() => jumpStop(-1)} className="rounded-lg p-2 text-slate-500 hover:bg-white" title="توقف قبلی" aria-label="توقف قبلی"><SkipBack size={15} /></button>
            <button onClick={() => setPlaying(p => !p)} className="grid h-10 w-10 place-items-center rounded-xl bg-brand-700 text-white transition-transform hover:scale-105" aria-label={playing ? "توقف بازپخش" : "پخش بازپخش"} aria-pressed={playing}>
              {playing ? <Pause size={18} /> : <Play size={18} className="mr-[-2px]" />}
            </button>
            <button onClick={() => jumpStop(1)} className="rounded-lg p-2 text-slate-500 hover:bg-white" title="توقف بعدی" aria-label="توقف بعدی"><SkipForward size={15} /></button>
            <input type="range" min={0} max={durationSec} step={1} value={Math.floor(simTime)} onChange={e => { setSimTime(Number(e.target.value)); setPlaying(false); }} aria-label="زمان بازپخش" className="h-1.5 flex-1 accent-brand-700" dir="ltr" />
            <button onClick={() => setSpeedIdx(i => (i + 1) % SPEED_STEPS.length)} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-extrabold text-slate-600 hover:border-brand-300" title="سرعت بازپخش"><Gauge size={12} /><span className="font-num">{toFaDigits(SPEED_STEPS[speedIdx])}x</span></button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-400">
            <span className="font-num" dir="ltr">{currentTime.toLocaleTimeString("fa-IR", { hour12: false })}</span>
            <span>شروع {formatJalali(sorted[0].ts, true)} — پایان {currentTime.toLocaleTimeString("fa-IR", { hour12: false })}</span>
            <span className="font-num">{toFaDigits(stats.samples)} مشاهده</span>
          </div>
        </div>

        {sessionSegments.length > 1 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-5 text-amber-800">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>ردپای این ویزیتور در <b className="font-num">{toFaDigits(sessionSegments.length)}</b> نشست جدا ثبت شده است؛ بین آن‌ها <b>هیچ مشاهده‌ای وجود ندارد</b> — مسیر پیوسته‌ای بین این فاصله‌ها ترسیم نشده و نباید به‌عنوان واقعیت نمایش داده شود.</span>
          </div>
        )}

        {/* Side panel: stats + stops + quality */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { icon: RouteIcon, label: "مسافت طی‌شده", value: `${stats.distKm.toFixed(1)} km` },
              { icon: OctagonPause, label: "توقف‌های شناسایی‌شده", value: toFaDigits(stops.length) },
              { icon: Gauge, label: "حداکثر سرعت", value: `${Math.round(stats.maxSpeedKmh)} km/h` },
            ].map(x => (
              <div key={x.label} className="rounded-xl border border-slate-100 bg-white p-2 text-center">
                <x.icon size={15} className="mx-auto text-brand-700" />
                <div className="mt-1 text-[11px] font-extrabold text-slate-800 font-num" dir="ltr">{x.value}</div>
                <div className="text-[8px] text-slate-400">{x.label}</div>
              </div>
            ))}
          </div>

          <Card className="p-3">
            <h4 className="text-[10px] font-extrabold text-slate-600">توقف‌های شناسایی‌شده (با سطح اطمینان)</h4>
            {stops.length === 0 ? (
              <p className="mt-1.5 text-[9px] text-slate-400">توقفی با معیارهای تعریف‌شده یافت نشد (حداقل ۵ مشاهده در شعاع ۶۰ متری به‌مدت ۵ دقیقه).</p>
            ) : (
              <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
                {stops.map((s: DetectedStop, i: number) => {
                  const near = nearestCustomer(s, customers, 150);
                  return (
                    <li key={i}>
                      <button onClick={() => seekTo(s.startTs)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-100 px-2 py-1.5 text-right transition-colors hover:border-amber-300 hover:bg-amber-50/50">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1 text-[9px] font-bold text-slate-600"><OctagonPause size={10} className="text-amber-500" />توقف {toFaDigits(i + 1)} — {Math.round(s.durationSec / 60)} دقیقه</span>
                          <span className="mt-0.5 block truncate text-[8px] text-slate-400">{near ? <>نزدیک «{near.customer.name}» ({toFaDigits(near.distanceM)} متر)</> : "مشتری ثبت‌شده‌ای نزدیک نیست"}</span>
                        </span>
                        <Badge title={s.reasons.join(" · ")} tone={s.confidence === "high" ? "green" : s.confidence === "medium" ? "amber" : "rose"}>{s.confidence === "high" ? "اطمینان بالا" : s.confidence === "medium" ? "متوسط" : "پایین"}</Badge>
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1 pr-1">
                        {latestReview.get(s.startTs) ? (
                          <span className="flex items-center gap-1 text-[8px] font-bold text-slate-500">
                            <Check size={9} className="text-emerald-600" />{STOP_REVIEW_ACTION_LABELS[latestReview.get(s.startTs)!.action]}
                            <span className="font-normal text-slate-400">— {latestReview.get(s.startTs)!.reviewedBy}</span>
                          </span>
                        ) : <span className="text-[8px] text-slate-400">طبقه‌بندی نشده</span>}
                        <span className="flex-1" />
                        {([["confirmed_visit", Check, "تأیید ویزیت"], ["confirmed_stop", OctagonX, "تأیید توقف"], ["rejected", X, "رد"]] as const).map(([action, Icon, label]) => (
                          <button key={action} disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ visitorId, stopStartTs: s.startTs, action })}
                            className="flex items-center gap-0.5 rounded-md border border-slate-200 px-1.5 py-0.5 text-[8px] font-bold text-slate-500 transition-colors hover:border-brand-300 hover:text-brand-700 disabled:opacity-50">
                            <Icon size={9} />{label}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-1.5 border-t border-slate-50 pt-1 text-[8px] text-slate-400">توقف الزاماً به‌معنی ویزیت نیست — هیچ طبقه‌بندی خودکار قطعی انجام نمی‌شود. مدیر/سرپرست هر توقف را «ویزیت تأیید شد» یا «توقف تأیید شد» یا «رد» می‌کند؛ هر نظر با نام ثبت‌کننده و زمان در تاریخچهٔ سرور نگه داشته می‌شود و جدیدترین نظر معتبر است.</p>
          </Card>

          {geofence && geofence.events.length > 0 && (
            <Card className="p-3">
              <h4 className="text-[10px] font-extrabold text-slate-600">رویدادهای ژئوفنس (ورود/خروج از حریم مشتری)</h4>
              <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto">
                {geofence.events.slice(-12).reverse().map((e, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-2 py-1 text-[8.5px]">
                    <span className="flex items-center gap-1.5">
                      <span className={cn("h-2 w-2 rounded-full", e.type === "entered" ? "bg-emerald-500" : "bg-slate-400")} />
                      <b className="text-slate-600">{e.type === "entered" ? "ورود" : "خروج"}</b>
                      <span className="max-w-36 truncate text-slate-500">{e.customerName ?? e.customerId}</span>
                    </span>
                    <span className="font-num shrink-0 text-slate-400" dir="ltr">{new Date(e.ts).toLocaleTimeString("fa-IR", { hour12: false })}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 border-t border-slate-50 pt-1 text-[8px] text-slate-400">{geofence.note} — با hysteresis (۳ مشاهدهٔ متوالی برای ورود/خروج) و حداقل دقت ۱۰۰ متر.</p>
            </Card>
          )}

          {(quality.issues.length > 0 || quality.maxGapMinutes > 0) && (
            <Card className="p-3">
              <h4 className="flex items-center gap-1 text-[10px] font-extrabold text-slate-600"><AlertTriangle size={12} className="text-amber-500" />کیفیت داده GPS</h4>
              <ul className="mt-1 space-y-0.5 text-[8.5px] text-slate-500">
                {quality.issues.map((iss, i) => <li key={i}>• {iss}</li>)}
                {quality.maxGapMinutes > 0 && <li>• بزرگ‌ترین شکاف داده: {toFaDigits(quality.maxGapMinutes)} دقیقه</li>}
              </ul>
              <details className="mt-1.5 border-t border-slate-50 pt-1">
                <summary className="cursor-pointer text-[8px] font-bold text-slate-500">جزئیات امتیاز (تفکیک عامل‌ها)</summary>
                <ul className="mt-1 space-y-0.5 text-[8px] text-slate-500">
                  {quality.factors.map(f => (
                    <li key={f.key} className="flex items-center justify-between gap-2">
                      <span>{f.label}: {f.detail}</span>
                      <span className={cn("font-num shrink-0", f.impact > 0 ? "text-rose-500" : "text-emerald-600")}>{f.impact > 0 ? `−${toFaDigits(f.impact)}` : "۰"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
