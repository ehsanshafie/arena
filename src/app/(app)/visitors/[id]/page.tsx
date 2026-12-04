"use client";
import { useParams, useRouter } from "next/navigation";
import { useState, useMemo } from "react";
import Link from "next/link";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, Phone, Mail, Target, Users, Route as RouteIcon, ClipboardCheck, ShoppingCart,
  CalendarCheck2, Activity, BarChart3, ListTodo, CheckCircle2, XCircle, Wallet, Radio, MapPin, Pencil,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { useSimulation } from "@/lib/store/simulation";
import { PlaybackPanel } from "@/components/map/PlaybackPanel";
import { Card, CardHeader, Badge, Button, Tabs, Avatar, Spinner, DemoBadge, useToast } from "@/components/ui";
import { cn, formatToman, formatJalali, toFaDigits, timeAgoFa } from "@/lib/format";
import {
  VISITOR_STATUS_LABELS, VISIT_STATUS_LABELS, ORDER_STATUS_LABELS, TASK_STATUS_LABELS, ATTENDANCE_STATUS_LABELS,
  type User, type Visit, type Order, type SalesRoute, type Task, type Attendance, type ActivityEvent,
} from "@/lib/types";

interface VisitorDetail extends User {
  stats: { totalVisits: number; completedVisits: number; missedVisits: number; conversionRate: number; totalOrders: number; totalSales: number; avgOrderValue: number; newCustomers: number };
  territory: Array<{ id: string; name: string; color: string }>;
  supervisor: User | null;
}

export default function VisitorProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState("overview");
  const [editingTarget, setEditingTarget] = useState(false);
  const [target, setTarget] = useState<number>(8);

  const { data: v, isLoading, isError } = useQuery({ queryKey: ["visitor", id], queryFn: () => api.get<VisitorDetail>(`/visitors/${id}`).then(r => r.data) });
  const { data: visits = [] } = useQuery({ queryKey: ["visitor-visits", id], queryFn: () => api.get<Visit[]>("/visits", { visitor_id: id, per_page: 50 }).then(r => r.data) });
  const { data: orders = [] } = useQuery({ queryKey: ["visitor-orders", id], queryFn: () => api.get<Order[]>("/orders", { visitor_id: id, per_page: 50 }).then(r => r.data) });
  const { data: routes = [] } = useQuery({ queryKey: ["visitor-routes", id], queryFn: () => api.get<SalesRoute[]>("/routes", { visitor_id: id, per_page: 20 }).then(r => r.data) });
  const { data: tasks = [] } = useQuery({ queryKey: ["visitor-tasks", id], queryFn: () => api.get<Task[]>("/tasks", { visitor_id: id, per_page: 30 }).then(r => r.data) });
  const { data: attendance = [] } = useQuery({ queryKey: ["visitor-attendance", id], queryFn: () => api.get<Attendance[]>(`/visitors/${id}/attendance`).then(r => r.data) });
  const { data: activities = [] } = useQuery({ queryKey: ["visitor-activities", id], queryFn: () => api.get<ActivityEvent[]>(`/visitors/${id}/activities`).then(r => r.data) });

  const live = useSimulation(s => s.visitors[id]);

  const patchMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/visitors/${id}`, body),
    onSuccess: () => { toast("تغییرات ذخیره شد", "success"); setEditingTarget(false); qc.invalidateQueries({ queryKey: ["visitor", id] }); },
    onError: () => toast("خطا در ذخیره", "error"),
  });

  const customerNames = useMemo(() => new Map<string, string>(), []);

  if (isLoading) return <Spinner label="در حال بارگذاری پرونده ویزیتور…" />;
  if (isError || !v) return <Card className="p-8 text-center text-slate-500">ویزیتور یافت نشد یا خطا در دریافت اطلاعات.</Card>;

  const tabs = [
    { key: "overview", label: "نمای کلی" },
    { key: "live", label: "موقعیت زنده" },
    { key: "playback", label: "پخش مسیر GPS" },
    { key: "routes", label: "مسیرها", count: routes.length },
    { key: "visits", label: "ویزیت‌ها", count: visits.length },
    { key: "orders", label: "سفارشات", count: orders.length },
    { key: "attendance", label: "حضور و غیاب", count: attendance.length },
    { key: "activities", label: "فعالیت‌ها", count: activities.length },
    { key: "performance", label: "عملکرد" },
    { key: "tasks", label: "وظایف", count: tasks.length },
  ];

  return (
    <div className="space-y-4">
      {/* Breadcrumb / back */}
      <div className="flex items-center justify-between">
        <button onClick={() => router.push("/visitors")} className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-brand-700"><ArrowRight size={14} />بازگشت به ویزیتورها</button>
        <DemoBadge />
      </div>

      {/* Profile header */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={v.name} initials={v.initials} color={v.avatarColor} size={72} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold text-slate-800">{v.name}</h1>
              <Badge tone={v.status === "offline" ? "rose" : v.status === "at_customer" ? "sky" : "green"}>{VISITOR_STATUS_LABELS[v.status]}</Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">{v.title} · سرپرست: {v.supervisor?.name ?? "—"}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
              <a href={`tel:${v.phone}`} className="flex items-center gap-1 hover:text-brand-700 font-num" dir="ltr"><Phone size={11} />{v.phone}</a>
              <span className="flex items-center gap-1" dir="ltr"><Mail size={11} />{v.email}</span>
              <span className="flex items-center gap-1"><CalendarCheck2 size={11} />استخدام: {formatJalali(v.hireDate)}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">{v.territory.map(t => <Badge key={t.id} tone="slate">{t.name}</Badge>)}</div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-2 text-center">
              <div className="text-[9px] text-slate-400">میانگین سفارش تأییدشده</div>
              <div className="text-base font-extrabold text-slate-800 font-num">{formatToman(v.stats.avgOrderValue, true)}</div>
            </div>
            {editingTarget ? (
              <div className="flex items-center gap-1.5">
                <input type="number" value={target} min={0} max={50} onChange={e => setTarget(Number(e.target.value))} className="h-8 w-16 rounded-lg border border-slate-200 px-2 text-center text-[12px]" autoFocus />
                <Button size="sm" onClick={() => patchMutation.mutate({ dailyTarget: target })}>ذخیره</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingTarget(false)}>لغو</Button>
              </div>
            ) : (
              <button onClick={() => { setTarget(v.dailyTarget); setEditingTarget(true); }} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold text-slate-600 hover:border-brand-400">
                <Target size={12} className="text-amber-500" />تارگت روزانه: {toFaDigits(v.dailyTarget)} ویزیت<Pencil size={11} />
              </button>
            )}
          </div>
        </div>
      </Card>

      <RelatedDocuments kind="visitor" id={id} />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {/* ── Tabs ── */}
      {tab === "overview" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "کل ویزیت‌ها", value: toFaDigits(v.stats.totalVisits), icon: ClipboardCheck, tone: "text-slate-600 bg-slate-100" },
            { label: "ویزیت موفق", value: toFaDigits(v.stats.completedVisits), icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50" },
            { label: "ویزیت از دست رفته", value: toFaDigits(v.stats.missedVisits), icon: XCircle, tone: "text-rose-600 bg-rose-50" },
            { label: "نرخ تبدیل", value: `${toFaDigits(v.stats.conversionRate)}٪`, icon: BarChart3, tone: "text-sky-600 bg-sky-50" },
            { label: "تعداد سفارشات", value: toFaDigits(v.stats.totalOrders), icon: ShoppingCart, tone: "text-violet-600 bg-violet-50" },
            { label: "مجموع فروش", value: formatToman(v.stats.totalSales, true), icon: Wallet, tone: "text-emerald-700 bg-emerald-50" },
            { label: "مشتریان جدید", value: toFaDigits(v.stats.newCustomers), icon: Users, tone: "text-amber-700 bg-amber-50" },
            { label: "میانگین ارزش سفارش", value: formatToman(v.stats.avgOrderValue, true), icon: Target, tone: "text-brand-700 bg-brand-50" },
          ].map(x => (
            <Card key={x.label} className="p-3.5">
              <div className={cn("grid h-9 w-9 place-items-center rounded-lg", x.tone)}><x.icon size={17} /></div>
              <div className="mt-2 text-base font-extrabold text-slate-800 font-num">{x.value}</div>
              <div className="text-[10px] font-semibold text-slate-500">{x.label}</div>
            </Card>
          ))}
        </div>
      )}

      {tab === "playback" && (
        <Card className="p-4">
          <CardHeader title="بازپخش ردپای GPS امروز" subtitle="پخش/مکث/سرعت متغیر، نوار زمان، توقف‌های شناسایی‌شده و امتیاز قابلیت اطمینان داده" icon={Radio} />
          <div className="mt-2"><PlaybackPanel visitorId={id} /></div>
        </Card>
      )}
      {tab === "live" && (
        <Card className="p-6 text-center">
          <Radio size={28} className="mx-auto text-rose-500" />
          <h3 className="mt-2 text-sm font-extrabold text-slate-700">موقعیت زنده (شبیه‌سازی)</h3>
          {live ? (
            <>
              <p className="mt-2 text-[13px] text-slate-600 font-num" dir="ltr">{live.lat.toFixed(5)}, {live.lng.toFixed(5)}</p>
              <p className="mt-1 text-[10px] text-slate-400">سرعت: {toFaDigits(Math.round(live.speedKmh))} km/h · آخرین بروزرسانی: {timeAgoFa(live.lastUpdateIso)}</p>
              <Link href="/map"><Button className="mt-4"><MapPin size={15} />مشاهده روی نقشه زنده</Button></Link>
            </>
          ) : <p className="mt-2 text-[11px] text-slate-400">این ویزیتور در حال حاضر در شبیه‌ساز فعال نیست.</p>}
        </Card>
      )}

      {tab === "routes" && (
        <Card>
          <CardHeader title="مسیرهای تخصیص‌یافته" icon={RouteIcon} />
          <div className="divide-y divide-slate-50">
            {routes.map(r => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-[12px] font-bold text-slate-700"><Link href={`/routes/${r.id}`} className="text-brand-700 hover:underline">{r.name}</Link></div>
                  <div className="text-[10px] text-slate-400 font-num">{formatJalali(r.date)} · {toFaDigits(r.stops.length)} مقصد · {toFaDigits(r.distanceKm)} km · ~{toFaDigits(r.durationMin)} دقیقه</div>
                </div>
                <div className="flex items-center gap-2"><Badge tone="slate">{r.status === "completed" ? "تکمیل‌شده" : r.status === "in_progress" ? "در جریان" : "تخصیص‌یافته"}</Badge>{r.simulated && <DemoBadge />}</div>
              </div>
            ))}
            {!routes.length && <p className="p-6 text-center text-[11px] text-slate-400">مسیری ثبت نشده است.</p>}
          </div>
        </Card>
      )}

      {tab === "visits" && (
        <Card>
          <CardHeader title="تاریخچه و برنامه ویزیت‌ها" icon={ClipboardCheck} />
          <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
            <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">تاریخ</th><th className="px-3 py-2">هدف</th><th className="px-3 py-2">وضعیت</th><th className="px-3 py-2">نتیجه</th></tr></thead>
            <tbody>{visits.slice(0, 30).map(x => (
              <tr key={x.id} className="border-b border-slate-50 hover:bg-slate-50">
                <td className="px-3 py-2 font-num text-slate-500"><Link href={`/visits/${x.id}`} className="font-bold text-brand-700 hover:underline">{formatJalali(x.plannedAt, true)}</Link></td>
                <td className="px-3 py-2 text-slate-600">{x.purpose}</td>
                <td className="px-3 py-2"><Badge tone={x.status === "completed" ? "green" : x.status === "missed" ? "rose" : "amber"}>{VISIT_STATUS_LABELS[x.status]}</Badge></td>
                <td className="px-3 py-2 text-slate-500">{x.result ?? "—"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      {tab === "orders" && (
        <Card>
          <CardHeader title="سفارشات ثبت‌شده" icon={ShoppingCart} />
          <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
            <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">کد</th><th className="px-3 py-2">تاریخ</th><th className="px-3 py-2">مبلغ</th><th className="px-3 py-2">وضعیت</th></tr></thead>
            <tbody>{orders.slice(0, 30).map(o => (
              <tr key={o.id} className="border-b border-slate-50 hover:bg-slate-50">
                <td className="px-3 py-2"><Link href={`/orders/${o.id}`} className="font-bold text-brand-800 hover:underline font-num">{o.code}</Link></td>
                <td className="px-3 py-2 font-num text-slate-500">{formatJalali(o.createdAt)}</td>
                <td className="px-3 py-2 font-bold text-slate-700 font-num">{formatToman(o.total, true)}</td>
                <td className="px-3 py-2"><Badge tone={o.status === "pending_approval" ? "amber" : o.status === "rejected" ? "rose" : "green"}>{ORDER_STATUS_LABELS[o.status]}</Badge></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      {tab === "attendance" && (
        <Card>
          <CardHeader title="سوابق حضور و غیاب" subtitle="شبیه‌سازی — چک‌این/چک‌اوت با موقعیت GPS نمایشی" icon={CalendarCheck2} action={<DemoBadge />} />
          <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
            <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">تاریخ</th><th className="px-3 py-2">ورود</th><th className="px-3 py-2">خروج</th><th className="px-3 py-2">وضعیت</th><th className="px-3 py-2">GPS</th></tr></thead>
            <tbody>{attendance.map(a => (
              <tr key={a.id} className="border-b border-slate-50 hover:bg-slate-50">
                <td className="px-3 py-2 font-num text-slate-600">{formatJalali(a.date)}</td>
                <td className="px-3 py-2 font-num">{a.checkIn ? formatJalali(a.checkIn, true).split(" - ")[1] : "—"}</td>
                <td className="px-3 py-2 font-num">{a.checkOut ? formatJalali(a.checkOut, true).split(" - ")[1] : "—"}</td>
                <td className="px-3 py-2"><Badge tone={a.status === "late" ? "amber" : "green"}>{ATTENDANCE_STATUS_LABELS[a.status]}</Badge></td>
                <td className="px-3 py-2">{a.gpsVerified ? <Badge tone="sky">تأیید شده</Badge> : <Badge tone="slate">ثبت‌نشده</Badge>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      {tab === "activities" && (
        <Card>
          <CardHeader title="رویدادهای ثبت‌شده" icon={Activity} />
          <div className="divide-y divide-slate-50 p-2">
            {activities.map(a => (
              <div key={a.id} className="flex items-start gap-2 px-2 py-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                <div><p className="text-[11px] text-slate-600">{a.message}</p><p className="text-[9px] text-slate-400 font-num">{formatJalali(a.createdAt, true)}</p></div>
              </div>
            ))}
            {!activities.length && <p className="p-6 text-center text-[11px] text-slate-400">رویدادی ثبت نشده است.</p>}
          </div>
        </Card>
      )}

      {tab === "performance" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="شاخص‌های عملکرد" icon={BarChart3} />
            <div className="space-y-3 p-4">
              {[
                { label: "ویزیت تکمیل‌شده با سفارش تأییدشده", pct: v.stats.conversionRate },
                { label: "نسبت ویزیت موفق", pct: v.stats.totalVisits ? Math.round((v.stats.completedVisits / v.stats.totalVisits) * 100) : 0 },
                { label: "نسبت عدم مراجعه", pct: v.stats.totalVisits ? Math.round((v.stats.missedVisits / v.stats.totalVisits) * 100) : 0 },
              ].map(x => (
                <div key={x.label}>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600"><span>{x.label}</span><span className="font-num">{toFaDigits(x.pct)}٪</span></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.min(100, x.pct)}%` }} /></div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="جمع‌بندی مالی" subtitle="فروش و میانگین فقط سفارش‌های تأییدشده، در آماده‌سازی یا تحویل‌شده؛ تعداد شامل همهٔ وضعیت‌ها" icon={Wallet} />
            <div className="grid grid-cols-2 gap-3 p-4">
              <div className="rounded-xl bg-emerald-50 p-4 text-center"><div className="text-[10px] text-emerald-700">مجموع فروش</div><div className="mt-1 text-base font-extrabold text-emerald-800 font-num">{formatToman(v.stats.totalSales, true)}</div></div>
              <div className="rounded-xl bg-sky-50 p-4 text-center"><div className="text-[10px] text-sky-700">میانگین سفارش</div><div className="mt-1 text-base font-extrabold text-sky-800 font-num">{formatToman(v.stats.avgOrderValue, true)}</div></div>
              <div className="rounded-xl bg-violet-50 p-4 text-center"><div className="text-[10px] text-violet-700">تعداد سفارشات</div><div className="mt-1 text-base font-extrabold text-violet-800 font-num">{toFaDigits(v.stats.totalOrders)}</div></div>
              <div className="rounded-xl bg-amber-50 p-4 text-center"><div className="text-[10px] text-amber-700">مشتریان جدید</div><div className="mt-1 text-base font-extrabold text-amber-800 font-num">{toFaDigits(v.stats.newCustomers)}</div></div>
            </div>
          </Card>
        </div>
      )}

      {tab === "tasks" && (
        <Card>
          <CardHeader title="وظایف محوله" icon={ListTodo} action={<Link href="/tasks"><Button size="sm" variant="secondary">مدیریت وظایف</Button></Link>} />
          <div className="divide-y divide-slate-50">
            {tasks.map(t => (
              <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0"><Link href={`/tasks/${t.id}`} className="text-[11px] font-semibold text-brand-700 hover:underline">{t.title}</Link><p className="text-[9px] text-slate-400 font-num">سررسید: {formatJalali(t.dueDate)}</p></div>
                <Badge tone={t.status === "done" ? "green" : t.status === "overdue" ? "rose" : "amber"}>{TASK_STATUS_LABELS[t.status]}</Badge>
              </div>
            ))}
            {!tasks.length && <p className="p-6 text-center text-[11px] text-slate-400">وظیفه‌ای ثبت نشده است.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}
