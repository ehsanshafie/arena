"use client";
import { useState, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Users, UserCheck, UserX, MapPinned, CheckCircle2, Hourglass, XCircle, ShoppingCart,
  Banknote, UserPlus, Gauge, ClipboardList, ArrowLeft, Radio, Zap, Activity,
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";
import { api } from "@/infrastructure/api/client";
import { useSimulation } from "@/lib/store/simulation";
import { KpiCard, Card, CardHeader, Badge, Spinner } from "@/components/ui";
import { formatToman, formatJalali, toFaDigits } from "@/lib/format";
import { ORDER_STATUS_LABELS, type Order, type Customer, type ActivityEvent, type User } from "@/lib/types";
import { useAuth } from "@/lib/store/auth";
import { VisitorDashboard } from "@/components/dashboard/VisitorDashboard";

interface Overview {
  range: string;
  kpis: {
    totalVisitors: number; activeVisitors: number; onlineVisitors: number; offlineVisitors: number;
    visitorsOnVisit: number; onBreak: number; todayCompletedVisits: number; todayPendingVisits: number;
    todayMissedVisits: number; todayOrders: number; todaySales: number; pendingApproval: number;
    newCustomers30d: number; avgVisitsPerVisitor: number; totalCustomers: number;
  };
  salesByDay: Array<{ day: string; date: string; sales: number; orders: number }>;
  visitsByDay: Array<{ day: string; date: string; completed: number; missed: number; planned: number }>;
  orderStatusDist: Array<{ status: string; count: number }>;
  territoryPerformance: Array<{ id: string; name: string; color: string; customers: number; sales: number; visits: number }>;
  topVisitors: Array<{ id: string; name: string; sales: number; visits: number; orders: number; aov: number }>;
  attendanceOverview: { present: number; late: number; absent: number; gpsVerified: number };
  recentOrders: Order[];
  recentCustomers: Customer[];
  latestActivities: ActivityEvent[];
}

const RANGE_OPTIONS = [
  { value: "today", label: "امروز" },
  { value: "yesterday", label: "دیروز" },
  { value: "7d", label: "۷ روز اخیر" },
  { value: "30d", label: "۳۰ روز اخیر" },
];
const STATUS_COLORS = ["#f59e0b", "#276e54", "#0ea5e9", "#10b981", "#f43f5e", "#94a3b8", "#a78bfa"];

export default function DashboardPage() {
  const { user } = useAuth();
  if (user?.role === "visitor") return <VisitorDashboard />;
  return <OperationsDashboard />;
}

function OperationsDashboard() {
  const { user } = useAuth();
  const [range, setRange] = useState("today");
  const [visitorId, setVisitorId] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const sim = useSimulation();

  const { data: visitors } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: territories } = useQuery({ queryKey: ["territories-lite"], queryFn: () => api.get<Array<{ id: string; name: string }>>("/territories").then(r => r.data) });

  const queryKey = ["dashboard-overview", range, visitorId, territoryId];
  const { data, isLoading, isError, error } = useQuery({
    queryKey,
    queryFn: () => api.get<Overview>("/dashboard/overview", { range, visitor_id: visitorId || undefined, territory_id: territoryId || undefined }).then(r => r.data),
    refetchInterval: 60_000,
  });

  const k = data?.kpis;
  const maxTerrSales = useMemo(() => Math.max(1, ...(data?.territoryPerformance.map(t => t.sales) ?? [1])), [data]);

  return (
    <div className="space-y-4">
      {/* Header + filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-slate-800">داشبورد مدیریتی فروش میدانی</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">سلام {user?.name?.split(" ")[0]} — نمای کلی عملیات فروش میدانی چراغستان</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {RANGE_OPTIONS.map(o => (
              <button key={o.value} onClick={() => setRange(o.value)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${range === o.value ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100"}`}>
                {o.label}
              </button>
            ))}
          </div>
          <select value={visitorId} onChange={e => setVisitorId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] shadow-sm" aria-label="فیلتر ویزیتور">
            <option value="">همه ویزیتورها</option>
            {visitors?.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <select value={territoryId} onChange={e => setTerritoryId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] shadow-sm" aria-label="فیلتر قلمرو">
            <option value="">همه قلمروها</option>
            {territories?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      </div>

      {/* Live simulation strip */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl2 border border-rose-100 bg-gradient-to-l from-rose-50/60 to-amber-50/60 px-4 py-2">
        <Badge tone="rose" className="font-extrabold"><Radio size={11} />DEMO LIVE</Badge>
        <span className="text-[11px] font-bold text-slate-600">رویدادهای زنده در این نشست:</span>
        <span className="text-[11px] font-num text-slate-700">{toFaDigits(sim.visitsCompleted)} ویزیت تکمیل‌شده</span>
        <span className="text-[11px] font-num text-slate-700">{toFaDigits(sim.ordersCreated)} سفارش ثبت‌شده</span>
        <span className="text-[11px] font-num text-slate-700">{formatToman(sim.salesSum, true)} فروش شبیه‌سازی‌شده</span>
        <Link href="/map" className="mr-auto flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:underline">مشاهده نقشه زنده<ArrowLeft size={12} /></Link>
      </div>

      {isError && <Card className="border-rose-200 bg-rose-50 p-4 text-[12px] text-rose-700">خطا در دریافت اطلاعات داشبورد: {error instanceof Error ? error.message : "خطای نامشخص"}</Card>}
      {isLoading && !data && <Spinner label="در حال محاسبه شاخص‌ها…" />}

      {k && (
        <>
          {/* KPI grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            <KpiCard label="کل ویزیتورها" value={toFaDigits(k.totalVisitors)} icon={Users} tone="brand" onClick={() => window.location.assign("/visitors")} />
            <KpiCard label="ویزیتور آنلاین" value={toFaDigits(k.onlineVisitors)} icon={UserCheck} tone="emerald" hint="آنلاین + در حرکت" onClick={() => window.location.assign("/visitors?status=moving")} />
            <KpiCard label="ویزیتور آفلاین" value={toFaDigits(k.offlineVisitors)} icon={UserX} tone="rose" onClick={() => window.location.assign("/visitors?status=offline")} />
            <KpiCard label="در محل مشتری" value={toFaDigits(k.visitorsOnVisit)} icon={MapPinned} tone="sky" onClick={() => window.location.assign("/visits?status=in_progress")} />
            <KpiCard label="ویزیت تکمیل‌شده امروز" value={toFaDigits(k.todayCompletedVisits)} icon={CheckCircle2} tone="emerald" onClick={() => window.location.assign("/visits?status=completed")} />
            <KpiCard label="ویزیت در انتظار امروز" value={toFaDigits(k.todayPendingVisits)} icon={Hourglass} tone="amber" onClick={() => window.location.assign("/visits?status=planned")} />
            <KpiCard label="ویزیت از دست رفته" value={toFaDigits(k.todayMissedVisits)} icon={XCircle} tone="rose" onClick={() => window.location.assign("/visits?status=missed")} />
            <KpiCard label="سفارشات امروز" value={toFaDigits(k.todayOrders)} icon={ShoppingCart} tone="violet" onClick={() => window.location.assign("/orders")} />
            <KpiCard label="فروش بازه انتخابی" value={formatToman(k.todaySales, true)} icon={Banknote} tone="emerald" onClick={() => window.location.assign("/orders")} />
            <KpiCard label="سفارش در انتظار تأیید" value={toFaDigits(k.pendingApproval)} icon={ClipboardList} tone="amber" onClick={() => window.location.assign("/orders?status=pending_approval")} />
            <KpiCard label="مشتری جدید (۳۰ روز)" value={toFaDigits(k.newCustomers30d)} icon={UserPlus} tone="sky" onClick={() => window.location.assign("/customers")} />
            <KpiCard label="میانگین ویزیت / ویزیتور" value={toFaDigits(k.avgVisitsPerVisitor)} icon={Gauge} tone="slate" />
          </div>

          {/* Main charts */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {/* Sales chart */}
            <Card className="xl:col-span-2">
              <CardHeader title="روند فروش ۱۴ روز اخیر" subtitle="مبلغ سفارشات تأیید/در حال انجام (تومان)" icon={Banknote} />
              <div className="p-3" dir="ltr">
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={data?.salesByDay} margin={{ left: 0, right: 4 }}>
                    <defs>
                      <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#276e54" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#276e54" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e6" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#64748b" }} stroke="#e2e8f0" />
                    <YAxis tick={{ fontSize: 10, fill: "#64748b" }} stroke="#e2e8f0" width={52}
                      tickFormatter={(v: number) => v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : `${Math.round(v / 1e6)}M`} />
                    <Tooltip formatter={(v) => [formatToman(Number(v)), "فروش"]} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 11 }} />
                    <Area type="monotone" dataKey="sales" name="فروش" stroke="#276e54" strokeWidth={2.4} fill="url(#salesGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Order status distribution */}
            <Card>
              <CardHeader title="توزیع وضعیت سفارشات" subtitle="در بازه انتخابی" icon={ShoppingCart} />
              <div className="flex items-center justify-center p-3" dir="ltr">
                {(data?.orderStatusDist.length ?? 0) > 0 ? (
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={data?.orderStatusDist} dataKey="count" nameKey="status" innerRadius={48} outerRadius={72} paddingAngle={3}>
                        {data?.orderStatusDist.map((entry, i) => (
                          <Cell key={entry.status} fill={STATUS_COLORS[i % STATUS_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ borderRadius: 12, fontSize: 11 }} formatter={(v, _n, item) => [toFaDigits(Number(v)), ORDER_STATUS_LABELS[(item?.payload as { status: keyof typeof ORDER_STATUS_LABELS }).status] ?? ""]} />
                      <Legend formatter={(value: string) => <span className="text-[10px] text-slate-600">{ORDER_STATUS_LABELS[value as keyof typeof ORDER_STATUS_LABELS] ?? value}</span>} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : <p className="py-16 text-[11px] text-slate-400">در این بازه سفارشی ثبت نشده است.</p>}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {/* Visit activity chart */}
            <Card className="xl:col-span-2">
              <CardHeader title="فعالیت ویزیت‌ها" subtitle="تکمیل‌شده در برابر از دست رفته — ۱۴ روز اخیر" icon={Activity} />
              <div className="p-3" dir="ltr">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data?.visitsByDay} barCategoryGap="22%">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e6" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#64748b" }} stroke="#e2e8f0" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} stroke="#e2e8f0" width={30} />
                    <Tooltip cursor={{ fill: "rgba(39,110,84,.06)" }} contentStyle={{ borderRadius: 12, fontSize: 11 }} />
                    <Legend />
                    <Bar dataKey="completed" name="تکمیل‌شده" fill="#276e54" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="missed" name="از دست رفته" fill="#fb7185" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Attendance overview */}
            <Card>
              <CardHeader title="حضور و غیاب امروز" subtitle="بر اساس چک‌این GPS (شبیه‌سازی)" icon={UserCheck}
                action={<Link href="/attendance" className="flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline">جزئیات<ArrowLeft size={11} /></Link>} />
              <div className="grid grid-cols-2 gap-2 p-4">
                {[
                  { label: "حاضر", value: data?.attendanceOverview.present ?? 0, tone: "bg-emerald-50 text-emerald-700" },
                  { label: "تأخیر", value: data?.attendanceOverview.late ?? 0, tone: "bg-amber-50 text-amber-700" },
                  { label: "غایب / ثبت‌نشده", value: data?.attendanceOverview.absent ?? 0, tone: "bg-rose-50 text-rose-700" },
                  { label: "تأیید GPS", value: data?.attendanceOverview.gpsVerified ?? 0, tone: "bg-sky-50 text-sky-700" },
                ].map(x => (
                  <div key={x.label} className={`rounded-xl p-3 text-center ${x.tone}`}>
                    <div className="text-xl font-extrabold font-num">{toFaDigits(x.value)}</div>
                    <div className="mt-0.5 text-[10px] font-bold">{x.label}</div>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-100 px-4 py-2.5 text-[9px] text-slate-400">ثبت حضور در این نسخه صرفاً شبیه‌سازی شده و مبتنی بر دستگاه واقعی نیست.</div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {/* Territory performance */}
            <Card className="xl:col-span-1">
              <CardHeader title="عملکرد قلمروها" subtitle="فروش کل (۳۰ روز)" icon={MapPinned}
                action={<Link href="/territories" className="flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline">مدیریت قلمروها<ArrowLeft size={11} /></Link>} />
              <div className="divide-y divide-slate-50 p-2">
                {data?.territoryPerformance.slice(0, 6).map(t => (
                  <div key={t.id} className="flex items-center gap-2 px-2 py-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: t.color }} />
                    <span className="w-40 truncate text-[11px] font-semibold text-slate-600" title={t.name}>{t.name}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${(t.sales / maxTerrSales) * 100}%`, background: t.color }} />
                    </div>
                    <span className="w-16 text-left text-[10px] font-bold text-slate-500 font-num" dir="ltr">{(t.sales / 1e6).toFixed(0)}M</span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Top visitors */}
            <Card>
              <CardHeader title="ویزیتورهای برتر" subtitle="بر اساس مبلغ فروش" icon={Zap}
                action={<Link href="/visitors" className="flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline">همه ویزیتورها<ArrowLeft size={11} /></Link>} />
              <div className="divide-y divide-slate-50 p-2">
                {data?.topVisitors.map((v, i) => (
                  <Link key={v.id} href={`/visitors/${v.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50">
                    <span className="w-5 text-center text-[11px] font-extrabold text-slate-300 font-num">{toFaDigits(i + 1)}</span>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-700 text-[11px] font-bold text-white">{v.name.split(" ").map(w => w[0]).slice(0, 2).join("")}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-bold text-slate-700">{v.name}</span>
                      <span className="text-[9px] text-slate-400 font-num">{toFaDigits(v.visits)} ویزیت · {toFaDigits(v.orders)} سفارش</span>
                    </span>
                    <span className="text-[10px] font-extrabold text-slate-600 font-num">{formatToman(v.sales, true)}</span>
                  </Link>
                ))}
              </div>
            </Card>

            {/* Latest activities */}
            <Card>
              <CardHeader title="آخرین رویدادهای عملیاتی" subtitle="رویدادهای ثبت‌شده در سامانه" icon={Activity}
                action={<Link href="/map" className="flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline">نقشه زنده<ArrowLeft size={11} /></Link>} />
              <div className="max-h-64 divide-y divide-slate-50 overflow-y-auto p-2">
                {data?.latestActivities.slice(0, 7).map(a => (
                  <div key={a.id} className="flex items-start gap-2 px-2 py-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                    <div className="min-w-0">
                      <p className="text-[10.5px] leading-5 text-slate-600">{a.message}</p>
                      <p className="text-[9px] text-slate-400 font-num">{formatJalali(a.createdAt, true)}</p>
                    </div>
                  </div>
                ))}
                {!data?.latestActivities.length && <p className="px-3 py-6 text-center text-[11px] text-slate-400">رویدادی ثبت نشده است.</p>}
              </div>
            </Card>
          </div>

          {/* Recent orders & customers */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="آخرین سفارشات" icon={ShoppingCart}
                action={<Link href="/orders" className="flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline">همه سفارشات<ArrowLeft size={11} /></Link>} />
              <div className="overflow-x-auto">
                <table className="w-full text-right text-[11px]">
                  <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">کد</th><th className="px-3 py-2">تاریخ ثبت</th><th className="px-3 py-2">مبلغ</th><th className="px-3 py-2">وضعیت</th></tr></thead>
                  <tbody>
                    {data?.recentOrders.map(o => {
                      return (
                        <tr key={o.id} className="border-b border-slate-50 hover:bg-slate-50">
                          <td className="px-3 py-2"><Link href={`/orders/${o.id}`} className="font-bold text-brand-800 hover:underline font-num">{o.code}</Link></td>
                          <td className="px-3 py-2 text-slate-600">{formatJalali(o.createdAt)}</td>
                          <td className="px-3 py-2 font-bold text-slate-700 font-num">{formatToman(o.total, true)}</td>
                          <td className="px-3 py-2"><Badge tone={o.status === "pending_approval" ? "amber" : o.status === "rejected" ? "rose" : "green"}>{ORDER_STATUS_LABELS[o.status]}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHeader title="آخرین مشتریان ثبت‌شده" icon={UserPlus}
                action={<Link href="/customers" className="flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline">همه مشتریان<ArrowLeft size={11} /></Link>} />
              <div className="divide-y divide-slate-50 p-2">
                {data?.recentCustomers.map(c => (
                  <Link key={c.id} href={`/customers/${c.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50">
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sky-50 text-[11px] font-extrabold text-sky-700">{c.name.slice(0, 1)}</div>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-bold text-slate-700">{c.name}</span>
                      <span className="block truncate text-[9px] text-slate-400">{c.category} · {c.address}</span>
                    </span>
                    <span className="text-[9px] text-slate-400 font-num">{formatJalali(c.createdAt)}</span>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
