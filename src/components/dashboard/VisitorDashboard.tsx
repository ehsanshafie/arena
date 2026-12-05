"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle, ArrowLeft, BriefcaseBusiness, CalendarCheck2, Check, Clock3, MapPin,
  Navigation, PackageCheck, Phone, Route as RouteIcon, ShoppingCart, Target, Coins, Store,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { useAuth } from "@/lib/store/auth";
import { Badge, Button, Card, CardHeader, KpiCard, Spinner, useToast } from "@/components/ui";
import { GradeMix, TargetBar, TargetRing } from "@/components/commissions/CommissionCharts";
import { cn, formatJalali, formatToman, formatTime, toFaDigits } from "@/lib/format";
import {
  ORDER_STATUS_LABELS, TASK_PRIORITY_LABELS, VISIT_STATUS_LABELS,
  type AttendanceSelfState, type Order, type RouteStatus, type SalesRoute,
  type Task, type Visit,
} from "@/lib/types";

export interface DashboardCustomer {
  id: string; name: string; category: string; address: string; phones: string[];
  lat: number | null; lng: number | null;
}
export type RouteWithCustomers = Omit<SalesRoute, "stops"> & {
  stops: Array<SalesRoute["stops"][number] & { customer: DashboardCustomer | null }>;
};
export type VisitorVisit = Visit & { customer: DashboardCustomer | null };
type VisitorTask = Task & { customerName: string | null };
type VisitorOrder = Order & { customerName: string };
export interface VisitorDashboardData {
  date: string;
  visitor: { id: string; name: string; title: string; dailyTarget: number };
  self: AttendanceSelfState;
  route: RouteWithCustomers | null;
  visits: VisitorVisit[];
  tasks: VisitorTask[];
  recentOrders: VisitorOrder[];
  commission: VisitorCommissionBlock | null;
  summary: {
    visitsTotal: number; visitsPending: number; visitsInProgress: number; visitsCompleted: number;
    visitsMissed: number; openTasks: number; overdueTasks: number; todayOrders: number;
    pendingOrders: number; todaySales: number;
  };
}

export interface VisitorCommissionBlock {
  period: string; periodLabel: string; previousPeriod: string; periodLabelPrevious: string;
  sales: number; commission: number; zeroRatedSales: number; baseRatePct: number;
  targetAmount: number | null; targetAchievedPct: number | null; targetRemaining: number;
  bonus: { earned: number; label: string | null; tiers: Array<{ minAchievedPct: number; bonusAmount: number; label: string }> };
  trend: Array<{ periodKey: string; label: string; sales: number; commission: number }>;
  bySource: Array<{ key: string; label: string; sales: number; commission: number; ratePct: number; level: number }>;
  byProduct: Array<{ productId: string; label: string; sales: number; qty: number; commission: number; ratePct: number; source: string }>;
  coverage: { zeroRated: Array<{ productId: string; name: string; sales: number }>; baseRated: Array<{ productId: string; name: string; sales: number }>; graded: Array<{ productId: string; name: string; sales: number }> };
  shopPlan: Array<{ customerId: string; customerName: string; amount: number; sales: number; achievedPct: number | null; visitTarget: number | null; note: string }>;
}

const routeStatusTone = (status: RouteStatus): "green" | "amber" | "sky" | "slate" | "rose" => {
  if (status === "completed") return "green";
  if (status === "in_progress") return "sky";
  if (status === "cancelled") return "rose";
  return "amber";
};
const visitTone = (status: Visit["status"]): "green" | "amber" | "sky" | "rose" | "slate" => {
  if (status === "completed") return "green";
  if (status === "in_progress") return "sky";
  if (status === "missed" || status === "cancelled") return "rose";
  if (status === "planned" || status === "assigned") return "amber";
  return "slate";
};
const orderTone = (status: Order["status"]): "green" | "amber" | "sky" | "rose" | "slate" => {
  if (status === "completed") return "green";
  if (status === "cancelled" || status === "rejected") return "rose";
  if (status === "pending_approval" || status === "submitted") return "amber";
  if (status === "draft") return "slate";
  return "sky";
};

export function VisitorDashboard() {
  const queryClient = useQueryClient();
  const userId = useAuth(s => s.user?.id);
  const toast = useToast();
  const query = useQuery({
    queryKey: ["visitor-dashboard", userId],
    queryFn: () => api.get<VisitorDashboardData>("/dashboard/visitor").then(result => result.data),
    refetchInterval: 60_000,
  });
  const finishTask = useMutation({
    mutationFn: (id: string) => api.patch(`/tasks/${id}`, { status: "done" }),
    onSuccess: () => {
      toast("وظیفه انجام‌شده ثبت شد", "success");
      void queryClient.invalidateQueries({ queryKey: ["visitor-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
    },
    onError: error => toast(error instanceof Error ? error.message : "ثبت انجام وظیفه ناموفق بود", "error"),
  });

  if (query.isLoading) return <div className="py-12"><Spinner label="در حال دریافت برنامهٔ شخصی امروز…" /></div>;
  if (query.isError || !query.data) return <Card className="flex items-start gap-3 border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle size={18} className="mt-0.5 shrink-0" /><div><b>برنامهٔ شخصی بارگذاری نشد.</b><p className="mt-1 text-xs">{query.error instanceof Error ? query.error.message : "چند لحظهٔ دیگر دوباره تلاش کنید."}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => void query.refetch()}>تلاش دوباره</Button></div></Card>;

  const data = query.data;
  const record = data.self.record;
  const nextAttendanceAction = !record?.checkIn ? "check_in" : !record.checkOut ? "check_out" : null;
  const nextVisit = data.visits.find(visit => visit.status === "in_progress")
    ?? data.visits.find(visit => visit.status === "planned" || visit.status === "assigned");
  const checkedOut = !!record?.checkOut;

  return (
    <div className="mx-auto max-w-6xl space-y-4 sm:space-y-5">
      <section className="overflow-hidden rounded-2xl bg-gradient-to-l from-[#123b30] to-[#276e54] p-4 text-white shadow-card sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2"><Badge tone="emerald" className="border-white/20 bg-white/10 text-white">برنامهٔ روزانه</Badge><span className="text-[11px] text-emerald-50/70">{formatJalali(data.date)}</span></div>
            <h1 className="text-xl font-extrabold sm:text-2xl">سلام {data.visitor.name.split(" ")[0]}</h1>
            <p className="mt-1 max-w-2xl text-xs leading-6 text-emerald-50/80 sm:text-sm">برنامهٔ امروز، کارهای باز و وضعیت سفارش‌های خودت را از همین‌جا دنبال کن.</p>
          </div>
          {data.route && <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs backdrop-blur"><RouteIcon size={16} /><span>{data.route.name}</span><Badge tone={routeStatusTone(data.route.status)}>{data.route.status === "completed" ? "پایان‌یافته" : data.route.status === "in_progress" ? "در حال اجرا" : "تخصیص‌یافته"}</Badge></div>}
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Link href="/attendance" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/70 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 sm:w-auto sm:px-4 sm:text-sm"><CalendarCheck2 size={15} />{checkedOut ? "حضور امروز ثبت شد" : nextAttendanceAction === "check_out" ? "ثبت خروج GPS" : "ثبت ورود GPS"}</Link>
          <Link href={nextVisit ? `/visits/${nextVisit.id}` : "/visits"} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/70 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 sm:w-auto sm:px-4 sm:text-sm"><Target size={15} />{nextVisit ? "ادامهٔ ویزیت بعدی" : "برنامهٔ ویزیت‌ها"}</Link>
          <Link href="/visit-planner" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/70 bg-white px-3 text-xs font-semibold text-slate-700 sm:w-auto sm:text-sm"><CalendarCheck2 size={15} />تقویم و برنامه‌ریزی</Link>
          <Link href={nextVisit?.status === "in_progress" && nextVisit.orderId ? `/orders/${nextVisit.orderId}` : nextVisit?.status === "in_progress" ? `/orders/new?customer=${encodeURIComponent(nextVisit.customerId)}&visit=${encodeURIComponent(nextVisit.id)}` : "/orders/new"} className="col-span-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 text-xs font-extrabold text-emerald-950 shadow-sm transition-colors hover:bg-amber-300 sm:col-span-1 sm:w-auto sm:text-sm"><ShoppingCart size={15} />{nextVisit?.status === "in_progress" && nextVisit.orderId ? "مشاهدهٔ سفارش" : "ثبت سفارش"}</Link>
        </div>
      </section>

      <section aria-label="خلاصهٔ عملکرد امروز" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="ویزیت تکمیل‌شده" value={`${toFaDigits(data.summary.visitsCompleted)} از ${toFaDigits(data.visitor.dailyTarget)}`} icon={Target} tone="emerald" hint={`برنامه امروز: ${toFaDigits(data.summary.visitsTotal)}`} />
        <Link href="/visits" className="block"><KpiCard label="ویزیت باقی‌مانده" value={toFaDigits(data.summary.visitsPending + data.summary.visitsInProgress)} icon={Clock3} tone="amber" /></Link>
        <Link href="/tasks" className="block"><KpiCard label="وظیفهٔ باز" value={toFaDigits(data.summary.openTasks)} icon={BriefcaseBusiness} tone={data.summary.overdueTasks ? "rose" : "sky"} /></Link>
        <Link href="/orders" className="block"><KpiCard label="سفارش در جریان" value={toFaDigits(data.summary.pendingOrders)} icon={PackageCheck} tone="violet" /></Link>
        <KpiCard label="فروش سفارش‌های امروز" value={formatToman(data.summary.todaySales, true)} icon={ShoppingCart} tone="brand" />
      </section>

      {/* ── پورسانت و تارگت ماه: هم نموداری، هم فهرستی ── */}
      {data.commission && (
      <section aria-label="پورسانت و تارگت ماه" className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="min-w-0">
          <CardHeader title="تارگت و پورسانت ماه" icon={Coins}
            subtitle={`${data.commission.periodLabel} · هر فروش تأییدشده در همین ماه`}
            action={<Link href="/commissions" className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-brand-700 hover:underline">جزئیات<ArrowLeft size={14} /></Link>} />
          <div className="flex flex-wrap items-center justify-center gap-3 p-3 sm:flex-nowrap sm:justify-start sm:gap-4">
            <TargetRing achievedPct={data.commission.targetAchievedPct} size={104} label="تحقق" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Row label="فروش تأییدشده" value={formatToman(data.commission.sales)} />
              <Row label="پورسانت محاسبه‌شده" value={formatToman(data.commission.commission)} tone="emerald" />
              <Row label="تارگت ماه" value={data.commission.targetAmount ? formatToman(data.commission.targetAmount) : "تعیین نشده"} />
              <Row label={data.commission.targetAmount ? "مانده تا تارگت" : "فروش بدون پورسانت"} tone="amber"
                value={data.commission.targetAmount ? formatToman(data.commission.targetRemaining) : formatToman(data.commission.zeroRatedSales)} />
              {data.commission.bonus.earned > 0 && <Row label="پاداش تارگت" value={formatToman(data.commission.bonus.earned)} tone="emerald" />}
            </div>
          </div>
          <div className="border-t border-slate-100 px-3 py-2.5">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9px] text-slate-400">
              <span className="min-w-0">سهم گریدها از پورسانت</span>
              <span className="shrink-0 whitespace-nowrap font-num">نرخ پایه {toFaDigits(data.commission.baseRatePct)}٪</span>
            </div>
            <GradeMix rows={data.commission.bySource.map(source => ({ key: source.key, label: source.label, commission: source.commission, ratePct: source.ratePct }))} />
          </div>
        </Card>

        <Card className="min-w-0">
          <CardHeader title="طرح مغازه‌های من" icon={Store}
            subtitle={`${toFaDigits(data.commission.shopPlan.length)} مغازه با تارگت در ${data.commission.periodLabel}`} />
          {data.commission.shopPlan.length === 0
            ? <p className="m-3 rounded-xl border border-dashed border-slate-200 py-6 text-center text-[10px] text-slate-400">برای مغازه‌های شما این ماه طرح فروشی تعیین نشده است.</p>
            : <ul className="space-y-2 p-3">
              {data.commission.shopPlan.map(shop => (
                <li key={shop.customerId} className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/customers/${shop.customerId}`} className="min-w-0 flex-1 truncate text-[11px] font-extrabold text-slate-800 hover:text-brand-700">{shop.customerName}</Link>
                    <span className={cn("shrink-0 rounded-full px-1.5 text-[9px] font-extrabold font-num",
                      (shop.achievedPct ?? 0) >= 100 ? "bg-emerald-50 text-emerald-700" : (shop.achievedPct ?? 0) >= 70 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-600")}>
                      {shop.achievedPct == null ? "—" : `${toFaDigits(Math.round(shop.achievedPct))}٪`}
                    </span>
                  </div>
                  <div className="mt-1"><TargetBar sales={shop.sales} target={shop.amount} compact /></div>
                  <div className="mt-1 flex items-center justify-between text-[8.5px] text-slate-400 font-num">
                    <span>{formatToman(shop.sales, true)}</span>
                    <span>{formatToman(shop.amount, true)}</span>
                  </div>
                  {(shop.visitTarget != null || shop.note) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-[8.5px] text-slate-500">
                      {shop.visitTarget != null && <span className="shrink-0 rounded bg-slate-100 px-1">هدف {toFaDigits(shop.visitTarget)} ویزیت</span>}
                      {shop.note && <span className="min-w-0 flex-1 truncate">{shop.note}</span>}
                    </div>
                  )}
                </li>
              ))}
            </ul>}
        </Card>
      </section>
      )}

      <Card className="overflow-hidden">
        <CardHeader title="ویزیت‌های امروز" subtitle="از اینجا مراجعه را شروع کنید و نتیجه یا سفارش را ثبت کنید" icon={CalendarCheck2} action={<Link href="/visits" className="text-xs font-bold text-brand-700 hover:underline">همهٔ ویزیت‌ها</Link>} />
        {data.visits.length ? <ul className="divide-y divide-slate-100">{data.visits.map(visit => <li key={visit.id} className="flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Target size={18} /></span>
          <div className="min-w-0 flex-1"><p className="text-sm font-bold text-slate-800">{visit.customer?.name ?? "مشتری"}</p><p className="mt-1 text-xs text-slate-500">{formatTime(visit.plannedAt)} · {visit.purpose}</p></div>
          <Badge tone={visitTone(visit.status)}>{VISIT_STATUS_LABELS[visit.status]}</Badge>
          <Link href={`/visits/${visit.id}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-3 text-xs font-bold text-brand-800 hover:bg-brand-100">{visit.status === "in_progress" ? "ادامهٔ ویزیت" : visit.status === "planned" || visit.status === "assigned" ? "شروع مراجعه" : "جزئیات"}<ArrowLeft size={14} /></Link>
        </li>)}</ul> : <p className="p-5 text-center text-sm text-slate-500">برای امروز ویزیتی برنامه‌ریزی نشده است.</p>}
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(19rem,.85fr)]">
        <Card className="overflow-hidden">
          <CardHeader title="مسیر و مقصدهای امروز" subtitle={data.route ? `${toFaDigits(data.route.stops.length)} مقصد · ${data.route.distanceKm > 0 ? `حدود ${toFaDigits(data.route.distanceKm)} کیلومتر` : "مسافت محاسبه نشده"}` : "برنامهٔ تخصیص‌یافته به حساب شما"} icon={Navigation} action={<Link href="/my-route" className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-brand-700 hover:underline">نقشه و مسیر<ArrowLeft size={14} /></Link>} />
          {data.route?.stops.length ? <ol className="divide-y divide-slate-100">
            {data.route.stops.map((stop, index) => {
              const visit = data.visits.find(item => item.customerId === stop.customerId);
              return <li key={`${stop.customerId}-${stop.sequence}`} className="flex gap-3 p-3 sm:p-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-800">{toFaDigits(index + 1)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {stop.customer ? <Link href={`/customers/${stop.customer.id}`} className="text-sm font-bold text-slate-800 hover:text-brand-700">{stop.customer.name}</Link> : <span className="text-sm font-bold text-slate-600">مشتری مسیر</span>}
                    {visit && <Badge tone={visitTone(visit.status)}>{VISIT_STATUS_LABELS[visit.status]}</Badge>}
                  </div>
                  {stop.customer?.address && <p className="mt-1 flex items-start gap-1 text-[11px] leading-5 text-slate-500"><MapPin size={12} className="mt-1 shrink-0" />{stop.customer.address}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {stop.customer?.phones?.[0] && <a href={`tel:${stop.customer.phones[0]}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-700"><Phone size={13} />تماس با مشتری</a>}
                    {visit && <Link href={`/visits/${visit.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 text-[11px] font-bold text-brand-800 hover:bg-brand-100"><Target size={13} />جزئیات ویزیت</Link>}
                  </div>
                </div>
                {stop.etaMinutes != null && <span className="shrink-0 text-[10px] text-slate-400">حدود {toFaDigits(stop.etaMinutes)} دقیقه</span>}
              </li>;
            })}
          </ol> : <div className="p-5"><div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center"><RouteIcon size={22} className="mx-auto text-slate-300" /><p className="mt-2 text-sm font-bold text-slate-600">برای امروز مسیری به شما تخصیص نیافته است</p><p className="mt-1 text-xs leading-5 text-slate-400">اگر ویزیت برنامه‌ریزی شده باشد، فهرست آن در بخش «ویزیت‌ها» قابل مشاهده است.</p><Link href="/visits" className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-brand-700 px-4 text-xs font-bold text-white hover:bg-brand-800">رفتن به برنامهٔ ویزیت‌ها</Link></div></div>}
        </Card>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <CardHeader title="کارهای نیازمند پیگیری" subtitle={data.summary.overdueTasks ? `${toFaDigits(data.summary.overdueTasks)} وظیفه سررسید گذشته` : "وظایف باز شما"} icon={BriefcaseBusiness} action={<Link href="/tasks" className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-brand-700 hover:underline">همه<ArrowLeft size={14} /></Link>} />
            {data.tasks.length ? <ul className="divide-y divide-slate-100">
              {data.tasks.slice(0, 5).map(task => <li key={task.id} className="flex items-start gap-2.5 p-3">
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${task.status === "overdue" ? "bg-rose-500" : task.priority === "urgent" || task.priority === "high" ? "bg-amber-500" : "bg-sky-400"}`} />
                <div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-800">{task.title}</p><p className="mt-1 text-[10px] text-slate-500">{task.customerName ?? "بدون مشتری"} · {TASK_PRIORITY_LABELS[task.priority]}</p><p className="mt-1 text-[10px] text-slate-400">سررسید: {formatJalali(task.dueDate, true)}</p></div>
                <button type="button" onClick={() => finishTask.mutate(task.id)} disabled={finishTask.isPending} aria-label={`ثبت انجام وظیفه: ${task.title}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-200 text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-50"><Check size={16} /></button>
              </li>)}
            </ul> : <p className="p-4 text-center text-xs text-slate-400">فعلاً وظیفهٔ بازی برای شما ثبت نشده است.</p>}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="وضعیت سفارش‌های من" subtitle={`${toFaDigits(data.summary.pendingOrders)} سفارش در انتظار/جریان`} icon={ShoppingCart} action={<Link href="/orders" className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-brand-700 hover:underline">همه<ArrowLeft size={14} /></Link>} />
            {data.recentOrders.length ? <ul className="divide-y divide-slate-100">
              {data.recentOrders.slice(0, 4).map(order => <li key={order.id} className="flex items-center gap-2.5 p-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><PackageCheck size={17} /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-extrabold text-slate-800">{order.code} · {order.customerName}</p><p className="mt-1 text-[10px] text-slate-400">{formatJalali(order.createdAt, true)} · {formatToman(order.total, true)}</p></div>
                <Badge tone={orderTone(order.status)}>{ORDER_STATUS_LABELS[order.status]}</Badge>
              </li>)}
            </ul> : <p className="p-4 text-center text-xs text-slate-400">هنوز سفارشی از حساب شما ثبت نشده است.</p>}
          </Card>
        </div>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-3 border-brand-100 bg-brand-50/60 p-3 sm:p-4">
        <div className="flex items-center gap-2.5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-brand-700"><CalendarCheck2 size={19} /></span><div><p className="text-xs font-extrabold text-slate-800">حضور و غیاب امروز</p><p className="mt-0.5 text-[10px] text-slate-500">{record?.checkOut ? `ورود ${formatTime(record.checkIn)} · خروج ${formatTime(record.checkOut)}` : record?.checkIn ? `ورود ثبت شده: ${formatTime(record.checkIn)} · خروج ثبت نشده` : `هنوز ورود ثبت نشده · مقصد: ${data.self.checkInTarget?.label ?? "مسیر امروز"}`}</p></div></div>
        <Link href="/attendance" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 shadow-sm transition-colors hover:border-brand-300 hover:text-brand-700">{checkedOut ? "مشاهدهٔ حضور" : nextAttendanceAction === "check_out" ? "ثبت خروج" : "ثبت ورود"}<ArrowLeft size={14} /></Link>
      </Card>
    </div>
  );
}

/** Small labelled money row used inside the commission card. */
function Row({ label, value, tone = "slate" }: { label: string; value: string; tone?: "slate" | "emerald" | "amber" }) {
  const tones = { slate: "text-slate-800", emerald: "text-emerald-700", amber: "text-amber-700" } as const;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px]">
      <span className="min-w-0 text-slate-400">{label}</span>
      <span className={cn("shrink-0 whitespace-nowrap font-num text-[9.5px] font-extrabold sm:text-[10px]", tones[tone])}>{value}</span>
    </div>
  );
}
