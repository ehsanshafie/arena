"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardCheck, MapPin, Phone, Route as RouteIcon, UserRound } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, Spinner } from "@/components/ui";
import type { VisitorDashboardData, VisitorVisit } from "@/components/dashboard/VisitorDashboard";
import type { VisitorMapStop } from "@/components/map/VisitorRouteMap";
import { groupVisitorRoute } from "@/lib/visitor-route";
import { formatTime, toFaDigits } from "@/lib/format";
import { VISIT_STATUS_LABELS } from "@/lib/types";
import { useAuth } from "@/lib/store/auth";

const VisitorRouteMap = dynamic(() => import("@/components/map/VisitorRouteMap").then(m => m.VisitorRouteMap), { ssr: false, loading: () => <Spinner label="در حال آماده‌سازی نقشه…" /> });

function VisitLinks({ visits }: { visits: VisitorVisit[] }) {
  if (!visits.length) return <p className="text-xs text-slate-500">ویزیت امروز برای این مقصد ثبت نشده است.</p>;
  return <div className="flex flex-wrap gap-2">{visits.map(visit => <Link key={visit.id} href={`/visits/${visit.id}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand-50 px-3 text-xs font-bold text-brand-800 hover:bg-brand-100"><ClipboardCheck size={14} />{formatTime(visit.plannedAt)} · {VISIT_STATUS_LABELS[visit.status]}</Link>)}</div>;
}

export default function MyRoutePage() {
  const user = useAuth(s => s.user);
  const query = useQuery({ queryKey: ["visitor-dashboard", user?.id], queryFn: () => api.get<VisitorDashboardData>("/dashboard/visitor").then(r => r.data), enabled: user?.role === "visitor" });
  const [selected, setSelected] = useState<string | null>(null);
  const grouped = useMemo(() => groupVisitorRoute(query.data?.route ?? null, query.data?.visits ?? []), [query.data]);
  const mapStops = useMemo(() => grouped.stops.map((stop): VisitorMapStop | null => {
    const c = stop.customer;
    if (!c || c.lat == null || c.lng == null || !Number.isFinite(c.lat) || !Number.isFinite(c.lng) || Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180) return null;
    return { key: `${stop.customerId}-${stop.sequence}`, number: stop.displayNumber, name: c.name, lat: c.lat, lng: c.lng };
  }), [grouped]);
  if (user?.role !== "visitor") return <Card className="p-6 text-sm text-slate-600">این صفحه برای حساب ویزیتور است. <Link href="/routes" className="font-bold text-brand-700 underline">برنامه‌ریزی مسیرها</Link></Card>;
  if (query.isLoading) return <Spinner label="در حال دریافت مسیر امروز…" />;
  if (query.isError || !query.data) return <Card className="p-5 text-sm"><p>دریافت مسیر ممکن نشد.</p><Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>تلاش دوباره</Button></Card>;
  const route = query.data.route;
  const selectStop = (key: string) => { setSelected(key); document.getElementById(`stop-${key}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  return <div className="mx-auto max-w-6xl space-y-4 pb-4">
    <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-slate-600 hover:text-brand-700"><ArrowRight size={16} />برنامهٔ روز</Link>
    <section className="rounded-2xl bg-gradient-to-l from-[#123b30] to-[#276e54] p-5 text-white"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-emerald-100">برنامهٔ ویزیتور · نمایشی</p><h1 className="mt-2 text-xl font-extrabold">مسیر امروز من</h1><p className="mt-2 text-sm text-emerald-50/80">{route ? route.name : "برای امروز مسیری تخصیص داده نشده است."}</p></div>{route && <Badge tone="emerald" className="border-white/20 bg-white/10 text-white">{toFaDigits(route.stops.length)} مقصد</Badge>}</div></section>
    {grouped.stops.length > 0 && <Card className="space-y-3 p-4"><h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-800"><RouteIcon size={17} className="text-brand-700" />نمای مقصدها</h2><p className="text-xs leading-6 text-slate-500">خطوط تنها ترتیب تقریبی مقصدها را نشان می‌دهند؛ مسیر جاده‌ای یا موقعیت زنده نیستند. برای جزئیات روی شمارهٔ مقصد بزنید.</p>{mapStops.some(Boolean) ? <VisitorRouteMap stops={mapStops} onSelect={selectStop} /> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">مختصات مقصدهای مسیر ثبت نشده است؛ از فهرست زیر استفاده کنید.</p>}</Card>}
    {grouped.stops.length > 0 && <Card className="overflow-hidden"><div className="border-b border-slate-100 p-4"><h2 className="text-sm font-extrabold text-slate-800">مقصدها به ترتیب مسیر</h2><p className="mt-1 text-xs text-slate-500">ویزیت مرتبط هر مقصد جداگانه نمایش داده می‌شود.</p></div><ol className="divide-y divide-slate-100">{grouped.stops.map(stop => { const key = `${stop.customerId}-${stop.sequence}`; const c = stop.customer; return <li id={`stop-${key}`} key={key} className={`scroll-mt-20 p-4 ${selected === key ? "bg-brand-50/60" : ""}`}><div className="flex gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-extrabold text-brand-800">{toFaDigits(stop.displayNumber)}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-extrabold text-slate-800">{c?.name ?? "مشتری در دسترس نیست"}</h3>{(!c || c.lat == null || c.lng == null) && <Badge tone="amber">بدون موقعیت</Badge>}</div>{c?.address && <p className="mt-1 flex gap-1 text-xs leading-5 text-slate-500"><MapPin size={13} className="mt-1 shrink-0" />{c.address}</p>}<div className="mt-3 flex flex-wrap gap-2">{c && <Link href={`/customers/${c.id}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"><UserRound size={14} />پروندهٔ مشتری</Link>}{c?.phones[0] && <a href={`tel:${c.phones[0]}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"><Phone size={14} />تماس</a>}</div><div className="mt-3"><VisitLinks visits={stop.visits} /></div></div></div></li>; })}</ol></Card>}
    {grouped.otherVisits.length > 0 && <Card className="p-4"><h2 className="text-sm font-extrabold text-slate-800">ویزیت‌های امروز خارج از مسیر تخصیص‌یافته</h2><p className="mt-1 text-xs leading-5 text-slate-500">این ویزیت‌ها در فهرست مقصدهای مسیر نیستند.</p><ul className="mt-3 divide-y divide-slate-100">{grouped.otherVisits.map(visit => <li key={visit.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-bold text-slate-700">{visit.customer?.name ?? "مشتری"}</p><p className="mt-1 text-xs text-slate-500">{formatTime(visit.plannedAt)} · {VISIT_STATUS_LABELS[visit.status]}</p></div><Link href={`/visits/${visit.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-brand-50 px-3 text-xs font-bold text-brand-800">جزئیات ویزیت</Link></li>)}</ul></Card>}
    {!grouped.stops.length && !grouped.otherVisits.length && <Card className="p-6 text-center text-sm leading-6 text-slate-500">برای امروز مسیر یا ویزیتی تخصیص داده نشده است. <Link href="/visits" className="font-bold text-brand-700 underline">مشاهدهٔ ویزیت‌ها</Link></Card>}
  </div>;
}
