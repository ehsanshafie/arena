"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  ArrowRight, Route as RouteIcon, Search, Plus, X, Trash2, GripVertical, ArrowUp, ArrowDown,
  Wand2, Save, MapPin, Clock3, Milestone, ListOrdered, Building2,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Card, CardHeader, Badge, Input, Select, Label, useToast, EmptyState, Spinner } from "@/components/ui";
import { cn, formatToman, toFaDigits } from "@/lib/format";
import { DemoRoutingProvider, getRoutingProvider, type RoutePlanRequest, type RoutePlanResult } from "@/infrastructure/maps/routing";
import { haversineM, type LngLat } from "@/infrastructure/maps/geo";
import { tehranDateKey } from "@/lib/attendance";
import { HQ } from "@/infrastructure/mock/reference-data";
import type { Customer, User } from "@/lib/types";

const RoutePreviewMap = dynamic(() => import("@/components/map/RoutePreviewMap").then(m => m.RoutePreviewMap), {
  ssr: false,
  loading: () => <div className="grid h-64 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-[11px] text-slate-400">در حال بارگذاری نقشه…</div>,
});

type RoutePlanView = RoutePlanResult & { fallbackReason?: string };

async function planRoute(request: RoutePlanRequest): Promise<RoutePlanView> {
  const provider = getRoutingProvider();
  try {
    return await provider.optimize(request);
  } catch (error) {
    if (provider.name === "demo") throw error;
    const fallback = await new DemoRoutingProvider().optimize(request);
    return { ...fallback, fallbackReason: error instanceof Error ? error.message : "سرویس OSRM در دسترس نیست" };
  }
}

export default function NewRoutePage() {
  const router = useRouter();
  const toast = useToast();
  const [visitorId, setVisitorId] = useState("");
  const [date, setDate] = useState(() => tehranDateKey(new Date()));
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [stopIds, setStopIds] = useState<string[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const [plan, setPlan] = useState<RoutePlanView | null>(null);

  const { data: customers = [] } = useQuery({ queryKey: ["customers-all"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });

  const locatable = useMemo(() => customers.filter(c => c.lat != null && c.lng != null), [customers]);
  const searchResults = useMemo(() => {
    const nq = q.trim();
    if (nq.length < 2) return [];
    return locatable.filter(c => !stopIds.includes(c.id) && `${c.name} ${c.address} ${c.contactPerson}`.includes(nq)).slice(0, 8);
  }, [q, locatable, stopIds]);

  const stops = useMemo(() => stopIds.map(id => locatable.find(c => c.id === id)).filter(Boolean) as Customer[], [stopIds, locatable]);

  // Recompute the preview from the free OSRM road network after the stop list settles.
  useEffect(() => {
    if (stops.length === 0) { setPlan(null); return; }
    let active = true;
    const timer = window.setTimeout(() => {
      const request: RoutePlanRequest = {
        start: [HQ.lng, HQ.lat], end: [HQ.lng, HQ.lat],
        stops: stops.map(stop => ({ id: stop.id, point: [stop.lng!, stop.lat!] as LngLat })),
        mode: "manual",
      };
      planRoute(request).then(result => { if (active) setPlan(result); }).catch(() => { if (active) setPlan(null); });
    }, 450);
    return () => { active = false; window.clearTimeout(timer); };
  }, [stops]);

  const optimize = async (mode: "distance" | "time") => {
    if (stops.length < 2) { toast("حداقل دو مقصد برای بهینه‌سازی لازم است", "error"); return; }
    setOptimizing(true);
    try {
      const result = await planRoute({
        start: [HQ.lng, HQ.lat], end: [HQ.lng, HQ.lat],
        stops: stops.map(stop => ({ id: stop.id, point: [stop.lng!, stop.lat!] as LngLat })),
        mode,
      });
      setStopIds(result.orderedStopIds);
      setPlan(result);
      toast(result.fallbackReason
        ? "سرویس رایگان OSRM در دسترس نبود؛ ترتیب تقریبی دمو نمایش داده شد"
        : "مسیر جاده‌ای با سرویس رایگان OSRM بهینه شد", result.fallbackReason ? "info" : "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "بهینه‌سازی مسیر انجام نشد", "error");
    } finally {
      setOptimizing(false);
    }
  };

  const move = (from: number, to: number) => {
    setStopIds(prev => {
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const save = useMutation({
    mutationFn: () => api.post("/routes", {
      name: name.trim() || `مسیر ${date} — ${visitors.find(v => v.id === visitorId)?.name ?? ""}`,
      visitorId, date, stopCustomerIds: stopIds,
      distanceKm: plan?.totalDistanceKm ?? 0, durationMin: plan?.totalDurationMin ?? 0,
      simulated: plan?.simulated ?? true,
    }),
    onSuccess: () => { toast("مسیر ذخیره و تخصیص داده شد (DEMO)", "success"); router.push("/routes"); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ذخیره مسیر", "error"),
  });

  // Cumulative ETAs from 08:30 start
  const startMinutes = 8 * 60 + 30;
  const legMinutes = useMemo(() => {
    if (!plan) return [];
    return plan.perLegKm.map((km, i) => (plan.perLegDurationMin?.[i] ?? Math.round((km / 32) * 60)) + (i === 0 ? 0 : 30));
  }, [plan]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/routes")} className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-brand-700"><ArrowRight size={14} />مسیرها</button>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><RouteIcon size={20} className="text-brand-700" />ساخت و بهینه‌سازی مسیر</h1>
        </div>
        <span className={cn("rounded-lg border px-2 py-1 text-[9px] font-bold", plan && !plan.simulated ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800")}>
          {plan?.simulated ? "مسیر تقریبی دمو — سرویس جاده‌ای در دسترس نیست" : "OSRM رایگان — شبکهٔ جاده‌ای، بدون ترافیک زنده"}
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        {/* ── Builder column ── */}
        <div className="space-y-4 xl:col-span-3">
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>ویزیتور *</Label>
                <Select value={visitorId} onChange={e => setVisitorId(e.target.value)}>
                  <option value="">انتخاب ویزیتور…</option>
                  {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </Select>
              </div>
              <div>
                <Label>تاریخ مسیر</Label>
                <Input type="date" dir="ltr" className="text-left font-num" value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div>
                <Label>نام مسیر (اختیاری)</Label>
                <Input value={name} onChange={e => setName(e.target.value)} placeholder="مثال: مسیر سه‌شنبه — غرب اصفهان" />
              </div>
            </div>
          </Card>

          {/* Customer picker */}
          <Card className="p-4">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Search size={14} />افزودن مقصد از مشتریان</h3>
            <div className="relative mt-2">
              <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={e => setQ(e.target.value)} placeholder="جستجوی مشتری با نام یا آدرس…" className="pr-9" aria-label="جستجوی مشتری" />
              {searchResults.length > 0 && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop">
                  {searchResults.map(c => (
                    <button key={c.id} onClick={() => { setStopIds(s => [...s, c.id]); setQ(""); }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-right text-[11px] text-slate-600 transition-colors hover:bg-brand-50">
                      <Plus size={12} className="shrink-0 text-brand-600" />
                      <span className="min-w-0"><b className="block truncate">{c.name}</b><span className="block truncate text-[9px] text-slate-400">{c.address}</span></span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Ordered stop list with DnD */}
            <div className="mt-3 flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-600"><ListOrdered size={13} />ترتیب مقاصد ({toFaDigits(stops.length)})</h4>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => optimize("distance")} disabled={optimizing || stops.length < 2}>
                  {optimizing ? <Spinner /> : <Wand2 size={13} />}بهینه‌ترین مسیر (مسافت)
                </Button>
                <Button size="sm" variant="secondary" onClick={() => optimize("time")} disabled={optimizing || stops.length < 2}>زمانی</Button>
                {stops.length > 0 && <Button size="sm" variant="ghost" onClick={() => setStopIds([])}><Trash2 size={13} />پاک‌سازی</Button>}
              </div>
            </div>

            <ol className="mt-2 space-y-1.5">
              {stops.map((c, i) => (
                <li key={c.id} draggable
                  onDragStart={() => setDragIndex(i)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => { if (dragIndex != null) move(dragIndex, i); setDragIndex(null); }}
                  className={cn("flex items-center gap-2 rounded-xl border bg-white p-2 transition-shadow", dragIndex === i ? "border-brand-400 shadow-md" : "border-slate-100")}>
                  <GripVertical size={14} className="shrink-0 cursor-grab text-slate-300" aria-hidden />
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-700 text-[10px] font-extrabold text-white font-num">{toFaDigits(i + 1)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10.5px] font-bold text-slate-700">{c.name}</p>
                    <p className="truncate text-[8.5px] text-slate-400">{c.address}</p>
                    {legMinutes[i] != null && (() => { const totalMin = startMinutes + legMinutes.slice(0, i + 1).reduce((a, b) => a + b, 0); const hh = Math.floor(totalMin / 60); const mm = totalMin % 60; return <p className="text-[8.5px] font-num text-brand-700">ورود تقریبی: {toFaDigits(String(hh).padStart(2, "0"))}:{toFaDigits(String(mm).padStart(2, "0"))}</p>; })()}
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button onClick={() => move(i, i - 1)} className="rounded-md p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600" aria-label="انتقال به بالا"><ArrowUp size={12} /></button>
                    <button onClick={() => move(i, i + 1)} className="rounded-md p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600" aria-label="انتقال به پایین"><ArrowDown size={12} /></button>
                    <button onClick={() => setStopIds(s => s.filter(id => id !== c.id))} className="rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500" aria-label="حذف مقصد"><X size={13} /></button>
                  </div>
                </li>
              ))}
              {!stops.length && <li><EmptyState title="مقصدی اضافه نشده است" description="از جستجوی بالا مشتریان را به ترتیب مراجعه اضافه کنید؛ سپس با دکمه بهینه‌سازی، بهترین ترتیب را دریافت کنید." icon={MapPin} /></li>}
            </ol>
          </Card>
        </div>

        {/* ── Preview + summary column ── */}
        <div className="space-y-4 xl:col-span-2">
          <Card className="p-3">
            <RoutePreviewMap stops={stops.map(c => ({ id: c.id, name: c.name, lat: c.lat!, lng: c.lng! }))} path={plan?.path} />
          </Card>
          {plan?.fallbackReason && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] leading-5 text-amber-800">سرویس رایگان OSRM پاسخ نداد؛ برای جلوگیری از نمایش نتیجهٔ ساختگی، مسیر تقریبی دمو مشخص شده است. خطا: {plan.fallbackReason}</div>}

          <Card className="p-4">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Milestone size={14} />خلاصه مسیر</h3>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              {[
                { label: "مسافت کل", value: plan ? `${toFaDigits(plan.totalDistanceKm)} km` : "—", icon: Milestone },
                { label: "زمان تقریبی", value: plan ? `~${toFaDigits(plan.totalDurationMin)} دقیقه` : "—", icon: Clock3 },
                { label: "تعداد مقاصد", value: toFaDigits(stops.length), icon: MapPin },
              ].map(x => (
                <div key={x.label} className="rounded-xl bg-slate-50 p-3">
                  <x.icon size={16} className="mx-auto text-brand-700" />
                  <div className="mt-1 text-[13px] font-extrabold text-slate-800 font-num">{x.value}</div>
                  <div className="text-[9px] text-slate-400">{x.label}</div>
                </div>
              ))}
            </div>
            {plan && plan.perLegKm.length > 0 && (
              <div className="mt-3">
                <div className="text-[10px] font-bold text-slate-500">فاصله بین مقاصد (کیلومتر)</div>
                <div className="mt-1 flex flex-wrap gap-1" dir="ltr">
                  {plan.perLegKm.map((km, i) => <span key={i} className="rounded-md bg-brand-50 px-2 py-1 text-[9px] font-bold text-brand-800 font-num">{toFaDigits(km)}</span>)}
                </div>
              </div>
            )}
            <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50/60 p-2 text-[8.5px] leading-4 text-slate-500">
              نقطه شروع و پایان: {HQ.name}. مسیرها با سرویس عمومی و رایگان OSRM و شبکهٔ جاده‌ای OpenStreetMap محاسبه می‌شوند؛ کلید API لازم نیست. سرویس عمومی تضمین دسترس‌پذیری ندارد و اطلاعات ترافیک زنده ارائه نمی‌کند.
            </div>
            <Button className="mt-3 w-full" disabled={!visitorId || !stops.length || save.isPending} onClick={() => save.mutate()}>
              <Save size={15} />ذخیره و تخصیص مسیر
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
