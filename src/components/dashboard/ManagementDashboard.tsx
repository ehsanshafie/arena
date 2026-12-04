"use client";
// ─── مدیریت داشبورد تحلیلی ────────────────────────────────────────────────────
// Everything on this screen is driven by one server payload (GET /api/v1/analytics/dashboard)
// built from the shared filter object in the URL: time range, place, visitor, supervisor,
// customer group, product, brand, payment method, order status…
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  Activity, AlertTriangle, ArrowLeftRight, BadgePercent, Banknote, Boxes, Building2, CalendarClock,
  CircleDollarSign, Download, Flame, Gauge as GaugeIcon, LineChart as LineChartIcon,
  PackageSearch, Percent, PieChart, Radar as RadarIcon, Receipt, Route, ShoppingCart, Sparkles, Target, TrendingUp,
  Trophy, UserRound, Users, Wand2,
} from "lucide-react";
import { cn, formatNumber, formatToman, timeAgoFa, toFaDigits } from "@/lib/format";
import { Avatar, Button, EmptyState, Skeleton, useToast } from "@/components/ui";
import { Sparkline, DeltaBadge, ChartCard, TrendChart, RankedBars, PaymentDonut, Heatmap, Funnel, RadarCompare, Gauge, DataTableMini, fmtMetric, type MetricFormat } from "@/components/analytics/charts";
import { FilterBar, useAnalyticsFilters, type FilterOptions } from "@/components/analytics/FilterBar";

type Kpi = { key: string; label: string; value: number; format: MetricFormat; previous: number; delta: number | null; inverse?: boolean; hint: string };
type Row = { key: string; label: string; sales: number; orders: number; qty: number; aov: number; visits: number; completedVisits: number; conversionRate: number; share: number; extra?: string | null };
type Point = { key: string; label: string; sales: number; orders: number; visits: number; completedVisits: number; aov: number; qty: number; conversionRate: number; prevSales: number; prevOrders: number };
type TeamRow = { id: string; name: string; initials: string; avatarColor: string; sales: number; orders: number; visits: number; completedVisits: number; missedVisits: number; completionRate: number; conversionRate: number; productivity: number; targetProgress: number; trend: number; supervisorName: string | null };
type ProductRow = { id: string; name: string; sku: string; category: string; brand: string; price: number; stock: number; soldQty: number; revenue: number; orders: number; margin: number; monthsOfStock: number | null; lowStock: boolean; dead: boolean; stockValue: number; trend: number; discountPct: number };
type Insight = { id: string; tone: "positive" | "warning" | "critical" | "neutral"; title: string; detail: string; href?: string };

type Payload = {
  generatedAt: string; timezone: string; windowLabel: string; previousLabel: string; compareEnabled: boolean;
  filters: { fromKey: string; toKey: string; days: number; granularity: string; compare: string; range: string };
  options: FilterOptions; totals: Record<string, number>; previous: Record<string, number>;
  series: Point[]; forecast: { projected: number; confidence: number; direction: string; slope: number };
  kpis: Kpi[];
  territories: Row[]; visitors: Row[]; customers: Row[]; categories: Row[]; brands: Row[]; payments: Row[];
  funnel: Array<{ key: string; label: string; value: number; rate: number; tone: string }>;
  team: TeamRow[]; products: ProductRow[];
  rhythm: { hours: Array<{ hour: number; label: string; orders: number; sales: number }>; weekdays: Array<{ key: number; label: string; orders: number; sales: number }>; matrix: number[][]; businessHours: number[] };
  insights: Insight[];
  alerts: Array<{ id: string; tone: "critical" | "warning" | "info"; title: string; detail: string; href: string }>;
  recentOrders: Array<{ id: string; code: string; total: number; status: string; customerName: string; visitorName: string; createdAt: string }>;
  activities: Array<{ id: string; message: string; createdAt: string; visitorName: string | null }>;
};

const KPI_ICONS: Record<string, typeof Banknote> = {
  sales: Banknote, orders: ShoppingCart, aov: CircleDollarSign, visits: Route, conversion: Percent, discount: BadgePercent,
};
const TONE_STYLES = {
  positive: { wrap: "border-emerald-200 bg-emerald-50/60", icon: "bg-emerald-100 text-emerald-700", Icon: TrendingUp },
  warning: { wrap: "border-amber-200 bg-amber-50/60", icon: "bg-amber-100 text-amber-700", Icon: AlertTriangle },
  critical: { wrap: "border-rose-200 bg-rose-50/60", icon: "bg-rose-100 text-rose-700", Icon: AlertTriangle },
  neutral: { wrap: "border-slate-200 bg-white", icon: "bg-slate-100 text-slate-600", Icon: Sparkles },
} as const;

const downloadCsv = (filename: string, rows: Array<Array<string | number>>) => {
  const csv = rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
};

export function ManagementDashboard({ user }: { user?: { id: string; role: string } } = {}) {
  void user;
  const { state, setState, reset } = useAnalyticsFilters();
  const toast = useToast();
  const [metric, setMetric] = useState<"sales" | "orders" | "visits" | "aov">("sales");
  const [drill, setDrill] = useState<{ dimension: string; key: string; label: string } | null>(null);
  const [teamMetric, setTeamMetric] = useState<"sales" | "conversionRate" | "completionRate">("sales");
  const [compareRows, setCompareRows] = useState<string[]>([]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(state).forEach(([key, value]) => { if (value) params.set(key, String(value)); });
    return params.toString();
  }, [state]);

  const { data, isLoading, isFetching, error, refetch } = useQuery<Payload>({
    queryKey: ["analytics-dashboard", query],
    queryFn: async () => {
      const response = await fetch(`/api/v1/analytics/dashboard?${query}`);
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error?.message ?? "بارگذاری داشبورد ناموفق بود");
      return (await response.json()).data as Payload;
    },
    staleTime: 30_000,
    placeholderData: previous => previous,
  });

  const drillRows = useMemo(() => {
    if (!data || !drill) return [];
    const map: Record<string, Row[]> = { territory: data.territories, visitor: data.visitors, customer: data.customers, category: data.categories, brand: data.brands, payment: data.payments };
    return map[drill.dimension] ?? [];
  }, [data, drill]);

  if (isLoading) return <DashboardSkeleton />;
  if (error || !data) {
    return (
      <div className="rounded-xl2 border border-rose-200 bg-rose-50 p-4 text-center">
        <p className="text-xs font-bold text-rose-800">{(error as Error)?.message ?? "داشبورد بارگذاری نشد"}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => refetch()}>تلاش دوباره</Button>
      </div>
    );
  }

  const { options, totals, previous, series, kpis, forecast } = data;
  const spark = (key: "sales" | "orders" | "visits" | "conversionRate") => series.map(point => point[key]);
  const compareCards = compareRows.map(id => data.team.find(member => member.id === id)).filter(Boolean) as TeamRow[];
  const radarData = (compareCards.length ? compareCards : data.team.slice(0, 3)).map(member => ({
    subject: member.name.split(" ")[0],
    فروش: Math.round((member.sales / Math.max(1, Math.max(...data.team.map(t => t.sales)))) * 100),
    تکمیل: member.completionRate,
    "نرخ تبدیل": member.conversionRate,
    هدف: Math.min(100, member.targetProgress),
  }));
  const rhythmCols = data.rhythm.businessHours.map(hour => `${toFaDigits(hour)}`);
  const bestRhythm = [...data.rhythm.hours].filter(h => h.orders > 0).sort((a, b) => b.orders - a.orders)[0];

  const exportOverview = () => {
    downloadCsv(`dashboard-${data.filters.fromKey}_${data.filters.toKey}.csv`, [
      ["شاخص", "مقدار", "دورهٔ قبل", "تغییر٪"],
      ...kpis.map(kpi => [kpi.label, kpi.value, kpi.previous, kpi.delta ?? ""]),
      [], ["قلمرو", "فروش", "سفارش", "ویزیت", "سهم٪"], ...data.territories.map(row => [row.label, row.sales, row.orders, row.visits, row.share]),
      [], ["ویزیتور", "فروش", "سفارش", "نرخ تبدیل٪"], ...data.visitors.map(row => [row.label, row.sales, row.orders, row.conversionRate]),
      [], ["ردهٔ کالا", "فروش", "سهم٪"], ...data.categories.map(row => [row.label, row.sales, row.share]),
      [], ["برند", "فروش", "سهم٪"], ...data.brands.map(row => [row.label, row.sales, row.share]),
    ]);
    toast("خروجی CSV داشبورد آماده شد");
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-base font-extrabold text-slate-900">
            داشبورد مدیریتی
            <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[9px] font-bold text-brand-700">تحلیلی</span>
            {isFetching && <span className="text-[9px] font-normal text-slate-400">به‌روزرسانی…</span>}
          </h1>
          <p className="text-[10.5px] text-slate-500">
            {data.windowLabel} · {toFaDigits(data.filters.days)} روز · مقایسه با {data.previousLabel}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" className="gap-1 text-[10px]" onClick={exportOverview}><Download size={12} />خروجی CSV</Button>
          <Button size="sm" variant="secondary" className="gap-1 text-[10px]" onClick={() => { void refetch(); toast("داده‌ها تازه‌سازی شد"); }}><Activity size={12} />تازه‌سازی</Button>
        </div>
      </header>

      <FilterBar state={state} setState={setState} reset={reset} options={options} windowLabel={data.windowLabel}
        compareLabel={data.compareEnabled ? `مقایسه با ${data.previousLabel}` : "بدون مقایسه"} activeCount={Object.keys(state).filter(k => !["range", "granularity", "compare", "from", "to"].includes(k) && state[k as keyof typeof state]).length} />

      {/* Alerts rail */}
      {data.alerts.length > 0 && (
        <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
          {data.alerts.map(alert => (
            <Link key={alert.id} href={alert.href}
              className={cn("flex items-start gap-2 rounded-xl border p-2 transition-transform hover:-translate-y-0.5",
                alert.tone === "critical" ? "border-rose-200 bg-rose-50/70" : "border-amber-200 bg-amber-50/70")}>
              <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-lg", alert.tone === "critical" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700")}>
                <AlertTriangle size={12} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[10.5px] font-extrabold text-slate-800">{alert.title}</span>
                <span className="block truncate text-[9px] text-slate-500">{alert.detail}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-6">
        {kpis.map(kpi => {
          const Icon = KPI_ICONS[kpi.key] ?? GaugeIcon;
          const seriesKey = kpi.key === "sales" ? "sales" : kpi.key === "orders" ? "orders" : kpi.key === "visits" ? "completedVisits" : kpi.key === "conversion" ? "conversionRate" : "sales";
          return (
            <article key={kpi.key} className="group relative overflow-hidden rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-card transition-shadow hover:shadow-pop">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[9.5px] font-bold text-slate-500"><Icon size={11} className="text-brand-600" />{kpi.label}</span>
                <DeltaBadge delta={kpi.delta} inverse={kpi.inverse} />
              </div>
              <div className="mt-1 text-[15px] font-extrabold leading-tight text-slate-900 font-num">{fmtMetric(kpi.value, kpi.format)}</div>
              <div className="mt-0.5 text-[8.5px] text-slate-400">
                دورهٔ قبل: <span className="font-num">{fmtMetric(kpi.previous, kpi.format)}</span>
              </div>
              <Sparkline data={spark(seriesKey as "sales" | "orders" | "visits" | "conversionRate")} color={kpi.inverse ? "#c97f10" : "#276e54"} height={30} />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 hidden translate-y-full bg-slate-900/90 p-1.5 text-[8.5px] leading-4 text-white group-hover:block">{kpi.hint}</span>
            </article>
          );
        })}
      </div>

      {/* Main trend + funnel */}
      <div className="grid gap-2.5 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title="روند فروش و ویزیت" subtitle={`تفکیک ${data.filters.granularity === "day" ? "روزانه" : data.filters.granularity === "week" ? "هفتگی" : "ماهانه"} · ${data.windowLabel}`}
          icon={LineChartIcon}
          action={
            <div className="flex items-center gap-1">
              <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 p-0.5">
                {(["sales", "orders", "visits", "aov"] as const).map(key => (
                  <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
                    className={cn("h-6 rounded-md px-1.5 text-[9px] font-bold", metric === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}>
                    {key === "sales" ? "فروش" : key === "orders" ? "سفارش" : key === "visits" ? "ویزیت" : "میانگین"}
                  </button>
                ))}
              </div>
            </div>
          }
          footer={
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("inline-flex items-center gap-1 font-bold", forecast.direction === "up" ? "text-emerald-700" : forecast.direction === "down" ? "text-rose-700" : "text-slate-500")}>
                <TrendingUp size={11} />روند {forecast.direction === "up" ? "صعودی" : forecast.direction === "down" ? "نزولی" : "ثابت"}
              </span>
              <span>پیش‌بینی بازهٔ بعدی: <b className="font-num">{formatToman(forecast.projected)}</b></span>
              <span className="text-slate-400">اطمینان مدل: {toFaDigits(forecast.confidence)}٪</span>
              <span className="mr-auto flex items-center gap-1"><span className="h-1.5 w-4 rounded bg-brand-600" />جاری <span className="h-1.5 w-4 rounded bg-slate-300" />قبل <span className="h-1.5 w-4 rounded bg-amber-500" />پیش‌بینی</span>
            </div>
          }>
          <TrendChart data={series} metric={metric === "visits" ? "visits" : metric} compare={data.compareEnabled ? "previous" : "none"} granularity={data.filters.granularity as "day" | "week" | "month"} height={280} />
        </ChartCard>

        <div className="grid gap-2.5">
          <ChartCard title="قیف فروش" subtitle="از برنامه‌ریزی ویزیت تا سفارش تأییدشده" icon={GaugeIcon}>
            <Funnel steps={data.funnel} />
          </ChartCard>
          <ChartCard title="اهداف تیم" subtitle="پیشرفت تحقق برنامهٔ ویزیت" icon={Target}>
            <div className="flex items-center justify-around">
              <Gauge value={totals.completionRate} label="تکمیل ویزیت" color="#1d6fb8" />
              <Gauge value={totals.conversionRate} label="نرخ تبدیل" color="#c97f10" />
              <Gauge value={forecast.confidence} label="اطمینان پیش‌بینی" color="#7c3aed" />
            </div>
          </ChartCard>
        </div>
      </div>

      {/* Insights */}
      <ChartCard title="بینش‌های خودکار" subtitle="قواعد تحلیلی روی همین فیلترها" icon={Wand2} action={<span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[9px] font-bold text-brand-700">{toFaDigits(data.insights.length)} یافته</span>}>
        <div className="grid gap-1.5 md:grid-cols-2 xl:grid-cols-3">
          {data.insights.map(insight => {
            const style = TONE_STYLES[insight.tone];
            return (
              <div key={insight.id} className={cn("flex items-start gap-2 rounded-xl border p-2", style.wrap)}>
                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-lg", style.icon)}><style.Icon size={12} /></span>
                <div className="min-w-0">
                  <p className="text-[10.5px] font-extrabold text-slate-800">{insight.title}</p>
                  <p className="text-[9px] leading-4 text-slate-500">{insight.detail}</p>
                  {insight.href && <Link href={insight.href} className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-bold text-brand-700">مشاهده <ArrowLeftRight size={9} /></Link>}
                </div>
              </div>
            );
          })}
        </div>
      </ChartCard>

      {/* Place / team / customers */}
      <div className="grid gap-2.5 lg:grid-cols-2 xl:grid-cols-4">
        <ChartCard title="عملکرد قلمرو" subtitle="فروش، ویزیت و نرخ تبدیل هر منطقه" icon={Building2}
          action={<span className="text-[9px] text-slate-400">{toFaDigits(data.territories.length)} قلمرو</span>}>
          <RankedBars rows={data.territories} onSelect={row => { setDrill({ dimension: "territory", key: row.key, label: row.label }); setState({ territory_id: row.key }); }}
            selected={state.territory_id ?? null} />
        </ChartCard>
        <ChartCard title="عملکرد ویزیتور" subtitle="رتبه‌بندی بر اساس فروش تأییدشده" icon={UserRound}>
          <RankedBars rows={data.visitors} onSelect={row => { setDrill({ dimension: "visitor", key: row.key, label: row.label }); setState({ visitor_id: row.key }); }}
            selected={state.visitor_id ?? null} color="#1d6fb8" />
        </ChartCard>
        <ChartCard title="ردهٔ کالا" subtitle="سهم فروش هر رده" icon={Boxes}>
          <RankedBars rows={data.categories} valueFormat="toman" color="#c97f10"
            onSelect={row => { setDrill({ dimension: "category", key: row.key, label: row.label }); setState({ category: row.key }); }} selected={state.category ?? null} />
        </ChartCard>
        <ChartCard title="منطقهٔ فروش برندها" subtitle="برندهای پیشرو در همین فیلترها" icon={Trophy}>
          <RankedBars rows={data.brands} color="#7c3aed"
            onSelect={row => { setDrill({ dimension: "brand", key: row.key, label: row.label }); setState({ brand: row.key }); }} selected={state.brand ?? null} />
        </ChartCard>
      </div>

      {/* Composition + rhythm */}
      <div className="grid gap-2.5 lg:grid-cols-3">
        <ChartCard title="ترکیب روش پرداخت" subtitle="سهم مبلغ هر روش از فروش" icon={PieChart}>
          <PaymentDonut data={data.payments.map(row => ({ ...row, label: row.label }))} height={168} />
        </ChartCard>
        <ChartCard title="الگوی زمانی سفارش‌ها" subtitle="تراکم سفارش بر اساس روز هفته و ساعت کاری" icon={CalendarClock}
          footer={<>بیشترین تراکم: {data.rhythm.weekdays.slice().sort((a, b) => b.orders - a.orders)[0]?.label ?? "—"} · ساعت {bestRhythm?.label ?? "—"} با {toFaDigits(bestRhythm?.orders ?? 0)} سفارش</>}>
          <Heatmap rows={data.rhythm.weekdays.map(day => day.label)} cols={rhythmCols} values={data.rhythm.matrix} color="29,111,184" />
        </ChartCard>
        <ChartCard title="مقایسهٔ اعضای تیم" subtitle="نرمال‌شده روی بهترین عملکرد (٪)" icon={RadarIcon}
          action={data.team.length > 1 ? (
            <button type="button" className="text-[9px] font-bold text-brand-700"
              onClick={() => setCompareRows(current => current.length ? [] : data.team.slice(0, 3).map(member => member.id))}>
              {compareRows.length ? "همه" : "۳ نفر برتر"}
            </button>
          ) : undefined}>
          <RadarCompare data={radarData} height={210} />
          <p className="mt-1 text-center text-[8.5px] text-slate-400">ویزیتورهای مقایسه‌شده: {(compareCards.length ? compareCards : data.team.slice(0, 3)).map(m => m.name.split(" ")[0]).join("، ") || "—"}</p>
        </ChartCard>
      </div>

      {/* Team table */}
      <ChartCard title="کارت امتیاز تیم فروش" subtitle="فروش، ویزیت، نرخ تبدیل و تحقق هدف" icon={Users}
        action={<div className="flex items-center gap-0.5 rounded-lg border border-slate-200 p-0.5">
          {([["sales", "فروش"], ["conversionRate", "تبدیل"], ["completionRate", "تکمیل"]] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={teamMetric === key} onClick={() => setTeamMetric(key)}
              className={cn("h-6 rounded-md px-1.5 text-[9px] font-bold", teamMetric === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}>{label}</button>
          ))}
        </div>}>
        {data.team.length ? (
          <DataTableMini
            rows={[...data.team].sort((a, b) => (b[teamMetric] as number) - (a[teamMetric] as number))}
            rowKey={row => row.id}
            columns={[
              {
                key: "name", label: "ویزیتور", format: row => (
                  <span className="flex items-center gap-1.5">
                    <Avatar name={row.name} initials={row.initials} color={row.avatarColor} size={20} />
                    <span className="font-bold text-slate-700">{row.name}</span>
                    {row.supervisorName && <span className="hidden text-[8px] text-slate-400 sm:inline">· {row.supervisorName}</span>}
                  </span>
                ),
              },
              { key: "sales", label: "فروش", numeric: true, format: row => formatToman(row.sales) },
              { key: "orders", label: "سفارش", numeric: true, format: row => toFaDigits(row.orders) },
              { key: "visits", label: "ویزیت", numeric: true, format: row => `${toFaDigits(row.completedVisits)}/${toFaDigits(row.visits)}` },
              { key: "conversionRate", label: "تبدیل", numeric: true, format: row => `${toFaDigits(row.conversionRate)}٪` },
              { key: "productivity", label: "فروش/ویزیت", numeric: true, format: row => formatToman(row.productivity) },
              {
                key: "targetProgress", label: "هدف", numeric: true, format: row => (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-100"><span className={cn("block h-full", row.targetProgress >= 100 ? "bg-emerald-500" : row.targetProgress >= 70 ? "bg-amber-500" : "bg-rose-400")} style={{ width: `${Math.min(100, row.targetProgress)}%` }} /></span>
                    <span className="text-[9px]">{toFaDigits(row.targetProgress)}٪</span>
                  </span>
                ),
              },
              { key: "trend", label: "روند", numeric: true, format: row => <DeltaBadge delta={row.trend} /> },
            ]}
            initialSort={{ key: "sales", dir: "desc" }}
          />
        ) : <EmptyState title="ویزیتوری در این فیلترها نیست" description="فیلتر قلمرو یا سرپرست را تغییر دهید" icon={Users} />}
      </ChartCard>

      {/* Drill-down panel */}
      {drill && (
        <ChartCard title={`تحلیل ریز «${drill.label}»`} subtitle="نمای جزئیات بُعد انتخاب‌شده" icon={PackageSearch}
          action={<Button size="sm" variant="ghost" className="h-7 text-[9px]" onClick={() => setDrill(null)}>بستن</Button>}>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {drillRows.slice(0, 8).map(row => (
              <div key={row.key} className="rounded-lg border border-slate-100 bg-slate-50/60 p-2">
                <p className="truncate text-[10px] font-extrabold text-slate-700">{row.label}</p>
                <p className="mt-0.5 font-num text-[11px] font-extrabold text-slate-900">{formatToman(row.sales)}</p>
                <div className="mt-1 grid grid-cols-3 gap-1 text-[8.5px] text-slate-500">
                  <span>سفارش <b className="font-num text-slate-700">{toFaDigits(row.orders)}</b></span>
                  <span>ویزیت <b className="font-num text-slate-700">{toFaDigits(row.visits)}</b></span>
                  <span>تبدیل <b className="font-num text-slate-700">{toFaDigits(row.conversionRate)}٪</b></span>
                </div>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.max(3, row.share)}%` }} /></span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[9px] text-slate-400">با کلیک روی هر قلمرو/ویزیتور/رده، فیلتر سراسری هم روی همان مقدار تنظیم شد؛ برای بازگشت «پاک‌سازی» کنید.</p>
        </ChartCard>
      )}

      {/* Inventory intelligence */}
      <div className="grid gap-2.5 xl:grid-cols-2">
        <ChartCard title="هوش انبار" subtitle="ریسک اتمام موجودی و کالاهای راکد" icon={Boxes}
          action={<span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">{toFaDigits(data.products.filter(p => p.lowStock).length)} کم‌موجود</span>}>
          <DataTableMini
            rows={data.products.slice(0, 10)} rowKey={row => row.id}
            columns={[
              { key: "name", label: "کالا", format: row => <span className="block max-w-[11rem] truncate font-bold text-slate-700">{row.name}</span> },
              { key: "brand", label: "برند", format: row => <span className="text-[9px] text-slate-500">{row.brand}</span> },
              { key: "soldQty", label: "فروش (تعداد)", numeric: true, format: row => toFaDigits(row.soldQty) },
              { key: "revenue", label: "درآمد", numeric: true, format: row => formatToman(row.revenue) },
              {
                key: "monthsOfStock", label: "موجودی (ماه)", numeric: true, format: row => (
                  <span className={cn("rounded px-1 py-0.5 text-[9px] font-bold", row.lowStock ? "bg-rose-50 text-rose-700" : "text-slate-600")}>
                    {row.monthsOfStock == null ? "بدون فروش" : toFaDigits(row.monthsOfStock)}
                  </span>
                ),
              },
              { key: "margin", label: "حاشیه", numeric: true, format: row => `${toFaDigits(row.margin)}٪` },
            ]}
            initialSort={{ key: "revenue", dir: "desc" }} />
        </ChartCard>

        <ChartCard title="مشتریان کلیدی" subtitle="ارزش، تازگی خرید و سلامتی رابطه" icon={Trophy}>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {data.customers.slice(0, 6).map(customer => (
              <div key={customer.key} className="rounded-lg border border-slate-100 p-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[10px] font-extrabold text-slate-700">{customer.label}</span>
                  <span className="shrink-0 rounded bg-brand-50 px-1 py-0.5 text-[8px] font-bold text-brand-700 font-num">{toFaDigits(customer.share)}٪</span>
                </div>
                <p className="mt-0.5 font-num text-[11px] font-extrabold text-slate-900">{formatToman(customer.sales)}</p>
                <div className="mt-0.5 flex items-center justify-between text-[8.5px] text-slate-500">
                  <span>{toFaDigits(customer.orders)} سفارش · {toFaDigits(customer.visits)} ویزیت</span>
                  <span className="font-num">تبدیل {toFaDigits(customer.conversionRate)}٪</span>
                </div>
              </div>
            ))}
            {!data.customers.length && <p className="col-span-full py-6 text-center text-[10px] text-slate-400">مشتری‌ای با این فیلترها فروش نداشته است</p>}
          </div>
        </ChartCard>
      </div>

      {/* Feed */}
      <div className="grid gap-2.5 xl:grid-cols-3">
        <ChartCard title="آخرین سفارش‌ها" subtitle="بر اساس فیلترهای فعال" icon={Receipt} className="xl:col-span-2">
          <DataTableMini
            rows={data.recentOrders} rowKey={row => row.id}
            columns={[
              { key: "code", label: "شماره", numeric: true, format: row => <Link href={`/orders/${row.id}`} className="font-bold text-brand-700">{toFaDigits(row.code)}</Link> },
              { key: "customerName", label: "مشتری", format: row => <span className="block max-w-[9rem] truncate">{row.customerName}</span> },
              { key: "visitorName", label: "ویزیتور", format: row => <span className="block max-w-[8rem] truncate text-slate-500">{row.visitorName}</span> },
              { key: "total", label: "مبلغ", numeric: true, format: row => formatToman(row.total) },
              { key: "status", label: "وضعیت", format: row => <span className="rounded bg-slate-100 px-1 py-0.5 text-[8.5px] font-bold text-slate-600">{row.status}</span> },
              { key: "createdAt", label: "زمان", format: row => <span className="text-[9px] text-slate-400">{timeAgoFa(row.createdAt)}</span> },
            ]} />
        </ChartCard>
        <ChartCard title="جریان فعالیت" subtitle="آخرین رخدادهای تیم" icon={Flame}>
          <ol className="space-y-1.5">
            {data.activities.map(activity => (
              <li key={activity.id} className="flex gap-1.5">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                <div className="min-w-0">
                  <p className="text-[9.5px] leading-4 text-slate-600">{activity.message}</p>
                  <p className="text-[8px] text-slate-400">{timeAgoFa(activity.createdAt)}{activity.visitorName ? ` · ${activity.visitorName}` : ""}</p>
                </div>
              </li>
            ))}
            {!data.activities.length && <li className="py-6 text-center text-[10px] text-slate-400">فعالیتی ثبت نشده است</li>}
          </ol>
        </ChartCard>
      </div>

      <details className="rounded-xl2 border border-slate-200 bg-white p-2.5 text-[10px]">
        <summary className="cursor-pointer text-[10px] font-extrabold text-slate-600">جدول عددی نمودارها (دسترسی‌پذیر)</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-right">
            <thead><tr className="border-b border-slate-100 text-[9px] text-slate-400"><th className="px-1 py-1">بازه</th><th className="px-1 py-1">فروش</th><th className="px-1 py-1">سفارش</th><th className="px-1 py-1">ویزیت</th><th className="px-1 py-1">دورهٔ قبل</th></tr></thead>
            <tbody>
              {series.map(point => (
                <tr key={point.key} className="border-b border-slate-50"><td className="px-1 py-1 font-bold text-slate-600">{point.label}</td><td className="px-1 py-1 font-num">{formatToman(point.sales)}</td><td className="px-1 py-1 font-num">{toFaDigits(point.orders)}</td><td className="px-1 py-1 font-num">{toFaDigits(point.visits)}</td><td className="px-1 py-1 font-num text-slate-400">{formatToman(point.prevSales)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="text-center text-[8.5px] text-slate-400">
        دادهٔ نمایشی · تولید {new Date(data.generatedAt).toLocaleTimeString("fa-IR")} · منطقهٔ زمانی {data.timezone} · مجموع {formatNumber(totals.orders + previous.orders)} سفارش در دو دوره
      </p>
      <span className="sr-only" aria-live="polite">{`${toFaDigits(totals.orders)} سفارش و ${formatToman(totals.sales)} فروش در ${data.windowLabel}`}</span>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-14" />
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-20" />)}</div>
      <div className="grid gap-2.5 xl:grid-cols-3"><Skeleton className="h-80 xl:col-span-2" /><Skeleton className="h-80" /></div>
      <div className="grid gap-2.5 lg:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-52" />)}</div>
    </div>
  );
}
