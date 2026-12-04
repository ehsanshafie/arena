"use client";
// ─── گزارش‌ها و تحلیل ─────────────────────────────────────────────────────────
// A report workspace with pivots, cohort/retention, product + customer intelligence,
// Pareto concentration and exports — all sharing the dashboard's filter object.
import { Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeftRight, BarChart3, Boxes, CalendarClock, Copy, FileSpreadsheet, Flame, Layers,
  LineChart as LineChartIcon, PackageSearch, Percent, PieChart, Printer, Radar as RadarIcon,
  Table2, Target, Trophy, Users, Wallet, Wand2,
} from "lucide-react";
import { cn, formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { Avatar, Button, EmptyState, Skeleton, useToast } from "@/components/ui";
import {
  ChartCard, DataTableMini, DeltaBadge, Funnel, Heatmap, ParetoChart, PaymentDonut, RadarCompare,
  RankedBars, ScatterPlot, TreemapBars, TrendChart, fmtMetric, type MetricFormat,
} from "@/components/analytics/charts";
import { FilterBar, useAnalyticsFilters, ORDER_STATUS_LABELS, PAYMENT_LABELS, PRICE_TIER_LABELS, type FilterOptions } from "@/components/analytics/FilterBar";
import { REPORT_DIMENSIONS } from "@/lib/analytics-service";

type Row = { key: string; label: string; sales: number; orders: number; qty: number; aov: number; visits: number; completedVisits: number; conversionRate: number; share: number; extra?: string | null };
type Point = { key: string; label: string; sales: number; orders: number; visits: number; completedVisits: number; aov: number; qty: number; conversionRate: number; prevSales: number; prevOrders: number };
type TeamRow = { id: string; name: string; initials: string; avatarColor: string; sales: number; orders: number; aov: number; visits: number; completedVisits: number; missedVisits: number; completionRate: number; conversionRate: number; productivity: number; targetProgress: number; trend: number; daysActive: number; newCustomers: number };
type CustomerRow = { id: string; name: string; category: string; territoryName: string; status: string; priceTier: string; orders: number; sales: number; aov: number; daysSinceOrder: number | null; visits: number; outstandingBalance: number; creditUsagePct: number; health: "excellent" | "good" | "at_risk" | "dormant"; trend: number; tags: string[] };
type ProductRow = { id: string; name: string; sku: string; category: string; brand: string; price: number; stock: number; soldQty: number; revenue: number; orders: number; margin: number; monthsOfStock: number | null; lowStock: boolean; dead: boolean; stockValue: number; trend: number; discountPct: number };
type Insight = { id: string; tone: string; title: string; detail: string };
type MatrixRow = { key: string; label: string; total: number; cells: Record<string, number>; mean: number };

type Payload = {
  generatedAt: string; windowLabel: string; previousLabel: string;
  filters: { fromKey: string; toKey: string; days: number; granularity: string };
  options: FilterOptions;
  totals: Record<string, number>; previous: Record<string, number>;
  series: Point[]; forecast: { projected: number; confidence: number; direction: string };
  breakdown: Row[]; matrix: { rows: Array<{ key: string; label: string; total: number; cells: Record<string, number> }>; columns: Array<{ key: string; label: string }> };
  team: TeamRow[]; customers: CustomerRow[]; products: ProductRow[];
  territories: Row[]; categories: Row[]; brands: Row[]; purposes: Row[]; payments: Row[];
  rhythm: { hours: Array<{ label: string; orders: number; sales: number }>; weekdays: Array<{ label: string; orders: number; sales: number }>; matrix: number[][]; businessHours: number[] };
  insights: Insight[];
  retention: { newCustomers: number; returningCustomers: number; newSales: number; returningSales: number; repeatRate: number };
  pareto: { products: number; revenueShare: number };
  weekdayBest: { label: string; sales: number } | null;
  hourBest: { label: string; orders: number } | null;
};

type TabKey = "overview" | "pivot" | "team" | "customers" | "products" | "matrix";
const TABS: Array<{ key: TabKey; label: string; icon: typeof BarChart3 }> = [
  { key: "overview", label: "مرور کل", icon: BarChart3 },
  { key: "pivot", label: "جدول محوری", icon: Table2 },
  { key: "team", label: "عملکرد تیم", icon: Users },
  { key: "customers", label: "هوش مشتری", icon: Trophy },
  { key: "products", label: "هوش کالا", icon: PackageSearch },
  { key: "matrix", label: "ماتریس دوبعدی", icon: Layers },
];

const HEALTH_LABELS: Record<CustomerRow["health"], { label: string; tone: string }> = {
  excellent: { label: "رو به رشد", tone: "bg-emerald-50 text-emerald-700" },
  good: { label: "پایدار", tone: "bg-sky-50 text-sky-700" },
  at_risk: { label: "در خطر", tone: "bg-amber-50 text-amber-700" },
  dormant: { label: "راکد", tone: "bg-rose-50 text-rose-700" },
};

const downloadCsv = (filename: string, rows: Array<Array<string | number>>) => {
  const csv = rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
};

export default function ReportsPage() {
  return <Suspense fallback={<div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-72" /></div>}><ReportsWorkspace /></Suspense>;
}

function ReportsWorkspace() {
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") as TabKey | null;
  const [tab, setTab] = useState<TabKey>(requestedTab && TABS.some(t => t.key === requestedTab) ? requestedTab : "overview");
  const [dimension, setDimensionState] = useState<string>(() => new URLSearchParams(window.location.search).get("dimension") ?? "visitor");
  const [columnDimension, setColumnDimension] = useState<string>(() => new URLSearchParams(window.location.search).get("column_dimension") ?? "orderStatus");
  const [metricKey, setMetricKey] = useState<"sales" | "orders" | "visits" | "aov" | "qty">("sales");
  const { state, setState: setFilters, reset } = useAnalyticsFilters();
  const toast = useToast();
  const setState = (patch: Parameters<typeof setFilters>[0]) => setFilters(patch);
  const setDimension = (next: string) => {
    setDimensionState(next);
    const params = new URLSearchParams(window.location.search);
    params.set("dimension", next);
    params.set("tab", "pivot");
    window.history.replaceState(null, "", `?${params.toString()}`);
  };

  const query = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(state).forEach(([key, value]) => { if (value) params.set(key, String(value)); });
    params.set("dimension", dimension);
    params.set("column_dimension", columnDimension);
    return params.toString();
  }, [state, dimension, columnDimension]);

  const { data, isLoading, isFetching, error, refetch } = useQuery<Payload>({
    queryKey: ["analytics-reports", query],
    queryFn: async () => {
      const response = await fetch(`/api/v1/analytics/reports?${query}`);
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error?.message ?? "بارگذاری گزارش ناموفق بود");
      return (await response.json()).data as Payload;
    },
    staleTime: 30_000,
    placeholderData: previous => previous,
  });

  if (isLoading) {
    return <div className="space-y-3"><Skeleton className="h-16" /><div className="grid gap-2.5 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-64" />)}</div></div>;
  }
  if (error || !data) {
    return (
      <div className="rounded-xl2 border border-rose-200 bg-rose-50 p-4 text-center">
        <p className="text-xs font-bold text-rose-800">{(error as Error)?.message ?? "گزارش بارگذاری نشد"}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => refetch()}>تلاش دوباره</Button>
      </div>
    );
  }

  const { totals, previous, series, breakdown, options } = data;
  const salesDelta = previous.sales ? Math.round(((totals.sales - previous.sales) / previous.sales) * 1000) / 10 : null;
  const dimensionLabel = REPORT_DIMENSIONS.find(d => d.key === dimension)?.label ?? "بُعد";
  const pivotValue = (row: Row) => metricKey === "sales" ? row.sales : metricKey === "orders" ? row.orders : metricKey === "visits" ? row.visits : metricKey === "aov" ? row.aov : row.qty;
  const pivotFormat: MetricFormat = metricKey === "sales" || metricKey === "aov" ? "toman" : "number";

  const matrixRows: MatrixRow[] = data.matrix.rows.map(row => ({
    ...row,
    mean: Math.round(row.total / Math.max(1, data.matrix.columns.filter(col => (row.cells[col.key] ?? 0) > 0).length)),
  }));

  const exportPivot = () => {
    downloadCsv(`report-${dimension}-${data.filters.fromKey}_${data.filters.toKey}.csv`, [
      ["بازه", data.windowLabel], ["بُعد", dimensionLabel], [],
      [dimensionLabel, "فروش", "سفارش", "تعداد", "میانگین سفارش", "ویزیت", "تکمیل‌شده", "نرخ تبدیل", "سهم"],
      ...breakdown.map(row => [row.label, row.sales, row.orders, row.qty, row.aov, row.visits, row.completedVisits, row.conversionRate, row.share]),
    ]);
    toast("خروجی CSV گزارش آماده شد");
  };

  const summaryCards = [
    { key: "sales", label: "فروش خالص", value: totals.sales, format: "toman" as MetricFormat, delta: salesDelta, hint: "دورهٔ قبل: " + formatToman(previous.sales) },
    { key: "orders", label: "سفارش تأییدشده", value: totals.orders, format: "number" as MetricFormat, delta: previous.orders ? Math.round(((totals.orders - previous.orders) / previous.orders) * 1000) / 10 : null, hint: `AOV ${formatToman(totals.aov)}` },
    { key: "visits", label: "ویزیت تکمیل‌شده", value: totals.completedVisits, format: "number" as MetricFormat, delta: previous.completedVisits ? Math.round(((totals.completedVisits - previous.completedVisits) / previous.completedVisits) * 1000) / 10 : null, hint: `${toFaDigits(totals.completionRate)}٪ تکمیل` },
    { key: "conversion", label: "نرخ تبدیل", value: totals.conversionRate, format: "percent" as MetricFormat, delta: null, hint: `${toFaDigits(totals.activeCustomers)} مشتری خریدار` },
    { key: "customers", label: "مشتری فعال", value: totals.activeCustomers, format: "number" as MetricFormat, delta: null, hint: `${toFaDigits(data.retention.newCustomers)} مشتری جدید` },
    { key: "discount", label: "تخفیف", value: totals.discountPct, format: "percent" as MetricFormat, delta: null, hint: formatToman(totals.discount) },
  ];

  return (
    <div className="space-y-3 pb-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-base font-extrabold text-slate-900">
            گزارش‌ها و تحلیل
            {isFetching && <span className="text-[9px] font-normal text-slate-400">به‌روزرسانی…</span>}
          </h1>
          <p className="text-[10.5px] text-slate-500">{data.windowLabel} · {toFaDigits(data.filters.days)} روز · مقایسه با {data.previousLabel}</p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" className="gap-1 text-[10px]" onClick={exportPivot}><FileSpreadsheet size={12} />CSV</Button>
          <Button size="sm" variant="secondary" className="gap-1 text-[10px]" onClick={() => window.print()}><Printer size={12} />چاپ</Button>
        </div>
      </header>

      <FilterBar state={state} setState={setState} reset={reset} options={options} windowLabel={data.windowLabel} activeCount={breakdown.length} />

      {/* Tabs */}
      <div role="tablist" aria-label="بخش‌های گزارش" className="no-print flex items-center gap-1 overflow-x-auto rounded-xl2 border border-slate-200 bg-white p-1 shadow-card">
        {TABS.map(item => (
          <button key={item.key} role="tab" aria-selected={tab === item.key} type="button" onClick={() => setTab(item.key)}
            className={cn("inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10.5px] font-bold transition-colors",
              tab === item.key ? "bg-brand-700 text-white shadow-sm" : "text-slate-500 hover:bg-slate-100")}>
            <item.icon size={12} />{item.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={TABS.find(item => item.key === tab)?.label}>
      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-6">
            {summaryCards.map(card => (
              <div key={card.key} className="rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-card">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9.5px] font-bold text-slate-500">{card.label}</span>
                  <DeltaBadge delta={card.delta} inverse={card.key === "discount"} />
                </div>
                <div className="mt-1 text-[15px] font-extrabold text-slate-900 font-num">{fmtMetric(card.value, card.format)}</div>
                <div className="text-[8.5px] text-slate-400">{card.hint}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-2.5 xl:grid-cols-3">
            <ChartCard className="xl:col-span-2" title="روند و پیش‌بینی" subtitle="مقایسه با دورهٔ قبل + پیش‌بینی کوتاه‌مدت" icon={LineChartIcon}
              action={
                <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 p-0.5">
                  {(["sales", "orders", "visits", "aov"] as const).map(key => (
                    <button key={key} type="button" aria-pressed={metricKey === key} onClick={() => setMetricKey(key)}
                      className={cn("h-6 rounded-md px-1.5 text-[9px] font-bold", metricKey === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}>
                      {key === "sales" ? "فروش" : key === "orders" ? "سفارش" : key === "visits" ? "ویزیت" : "میانگین"}
                    </button>
                  ))}
                </div>
              }
              footer={<span className="text-[9px] text-slate-500">پیش‌بینی بازهٔ بعد: <b className="font-num">{formatToman(data.forecast.projected)}</b> · اطمینان {toFaDigits(data.forecast.confidence)}٪</span>}>
              <TrendChart data={series} metric={metricKey === "visits" ? "visits" : metricKey === "qty" ? "qty" : metricKey} granularity={data.filters.granularity as "day" | "week" | "month"} height={276} />
            </ChartCard>

            <div className="grid gap-2.5">
              <ChartCard title="نرخ نگهداشت و تکرار خرید" subtitle="تفکیک مشتری جدید و بازگشتی" icon={Percent}>
                <div className="space-y-2">
                  {[
                    { label: "مشتریان جدید", value: data.retention.newCustomers, sales: data.retention.newSales, color: "#276e54" },
                    { label: "مشتریان بازگشتی", value: data.retention.returningCustomers, sales: data.retention.returningSales, color: "#1d6fb8" },
                  ].map(item => {
                    const total = data.retention.newSales + data.retention.returningSales || 1;
                    return (
                      <div key={item.label}>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-bold text-slate-600">{item.label}</span>
                          <span className="font-num text-slate-700">{toFaDigits(item.value)} · {formatToman(item.sales)}</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full" style={{ width: `${Math.max(2, (item.sales / total) * 100)}%`, background: item.color }} />
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1.5 text-[9.5px]">
                    <span className="font-bold text-slate-600">نرخ خرید تکراری</span>
                    <span className="font-num font-extrabold text-slate-800">{toFaDigits(data.retention.repeatRate)}٪</span>
                  </div>
                </div>
              </ChartCard>
              <ChartCard title="قیف تبدیل" subtitle="ویزیت → سفارش" icon={Target}>
                <Funnel steps={[
                  { key: "visits", label: "ویزیت برنامه‌ریزی‌شده", value: totals.visits, rate: 100, tone: "#94a3b8" },
                  { key: "completed", label: "ویزیت تکمیل‌شده", value: totals.completedVisits, rate: totals.visits ? Math.round((totals.completedVisits / totals.visits) * 100) : 0, tone: "#1d6fb8" },
                  { key: "orders", label: "سفارش تأییدشده", value: totals.orders, rate: totals.visits ? Math.round((totals.orders / totals.visits) * 100) : 0, tone: "#276e54" },
                ]} />
              </ChartCard>
            </div>
          </div>

          <div className="grid gap-2.5 lg:grid-cols-2 xl:grid-cols-4">
            <ChartCard title="قلمرو" subtitle="فروش هر منطقه" icon={BarChart3}>
              <RankedBars rows={data.territories.slice(0, 8)} onSelect={row => setState({ territory_id: row.key })} selected={state.territory_id ?? null} />
            </ChartCard>
            <ChartCard title="ردهٔ کالا" subtitle="ترکیب سبد فروش" icon={Boxes}
              action={<button type="button" className="text-[9px] font-bold text-brand-700" onClick={() => setState({ category: undefined })}>همه</button>}>
              <TreemapBars rows={data.categories} onSelect={key => setState({ category: key })} />
            </ChartCard>
            <ChartCard title="برند" subtitle="سهم فروش برندها" icon={Trophy}>
              <RankedBars rows={data.brands.slice(0, 8)} color="#7c3aed" onSelect={row => setState({ brand: row.key })} selected={state.brand ?? null} />
            </ChartCard>
            <ChartCard title="روش پرداخت" subtitle="ترکیب وصول" icon={Wallet}>
              <PaymentDonut data={data.payments} height={150}
                centerLabel="کل فروش" centerValue={formatToman(totals.sales)} />
              <div className="mt-1 flex flex-wrap gap-1">
                {Object.entries(PAYMENT_LABELS).slice(0, 4).map(([key, label]) => (
                  <button key={key} type="button" onClick={() => setState({ payment_method: key })}
                    className={cn("rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold", state.payment_method === key ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500")}>
                    {label}
                  </button>
                ))}
              </div>
            </ChartCard>
          </div>

          <div className="grid gap-2.5 xl:grid-cols-3">
            <ChartCard title="غارتو: تمرکز درآمد" subtitle={`${toFaDigits(data.pareto.products)} کالا = ۸۰٪ فروش`} icon={Flame} className="xl:col-span-2">
              <ParetoChart rows={data.products.filter(p => p.revenue > 0).map(p => ({ label: p.name, revenue: p.revenue }))} height={250} />
            </ChartCard>
            <ChartCard title="بینش‌های تحلیلی" subtitle="قواعد آماری روی دادهٔ همین بازه" icon={Wand2}>
              <ul className="space-y-1.5">
                {data.insights.map(insight => (
                  <li key={insight.id} className="rounded-lg border border-slate-100 bg-slate-50/60 px-2 py-1.5">
                    <p className="text-[10px] font-extrabold text-slate-700">{insight.title}</p>
                    <p className="text-[8.5px] leading-4 text-slate-500">{insight.detail}</p>
                  </li>
                ))}
              </ul>
            </ChartCard>
          </div>

          <div className="grid gap-2.5 lg:grid-cols-2">
            <ChartCard title="الگوی زمانی" subtitle="سفارش‌ها بر اساس روز و ساعت" icon={CalendarClock}
              footer={<>بهترین روز: {data.weekdayBest?.label ?? "—"} · بهترین ساعت: {data.hourBest?.label ?? "—"}</>}>
              <Heatmap rows={data.rhythm.weekdays.map(day => day.label)} cols={data.rhythm.businessHours.map(hour => toFaDigits(hour))} values={data.rhythm.matrix} color="201,127,16" />
            </ChartCard>
            <ChartCard title="مقایسهٔ چندبعدی تیم" subtitle="نرمال‌شده (٪) روی بهترین عضو" icon={RadarIcon}>
              <RadarCompare height={230} data={data.team.slice(0, 3).map(member => ({
                subject: member.name.split(" ")[0],
                فروش: Math.round((member.sales / Math.max(1, ...data.team.map(t => t.sales))) * 100),
                "نرخ تبدیل": member.conversionRate,
                تکمیل: member.completionRate,
                هدف: Math.min(100, member.targetProgress),
              }))} />
            </ChartCard>
          </div>
        </>
      )}

      {tab === "pivot" && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl2 border border-slate-200 bg-white p-2 shadow-card">
            <span className="text-[9.5px] font-bold text-slate-500">بُعد:</span>
            <div className="flex flex-wrap gap-0.5">
              {REPORT_DIMENSIONS.map(item => (
                <button key={item.key} type="button" aria-pressed={dimension === item.key} onClick={() => setDimension(item.key)}
                  className={cn("rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold", dimension === item.key ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
                  {item.label}
                </button>
              ))}
            </div>
            <span className="mx-1 h-4 w-px bg-slate-200" />
            <span className="text-[9.5px] font-bold text-slate-500">شاخص:</span>
            {(["sales", "orders", "visits", "aov", "qty"] as const).map(key => (
              <button key={key} type="button" aria-pressed={metricKey === key} onClick={() => setMetricKey(key)}
                className={cn("rounded-md px-1.5 py-0.5 text-[9.5px] font-bold", metricKey === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}>
                {key === "sales" ? "فروش" : key === "orders" ? "سفارش" : key === "visits" ? "ویزیت" : key === "aov" ? "میانگین" : "تعداد"}
              </button>
            ))}
            <Button size="sm" variant="ghost" className="mr-auto h-7 gap-1 text-[9px]" onClick={() => { void navigator.clipboard?.writeText(JSON.stringify(breakdown)); toast("دادهٔ جدول در کلیپ‌بورد کپی شد"); }}>
              <Copy size={11} />کپی داده
            </Button>
          </div>

          <div className="grid gap-2.5 xl:grid-cols-3">
            <ChartCard className="xl:col-span-2" title={`تحلیل بر اساس ${dimensionLabel}`} subtitle={`شاخص: ${metricKey === "sales" ? "فروش" : metricKey === "orders" ? "سفارش" : metricKey === "visits" ? "ویزیت" : metricKey === "aov" ? "میانگین سفارش" : "تعداد کالا"}`} icon={Table2}
              action={<span className="text-[9px] text-slate-400">{toFaDigits(breakdown.length)} ردیف</span>}>
              <div className="space-y-1.5">
                {breakdown.slice(0, 15).map((row, index) => {
                  const max = Math.max(1, ...breakdown.map(pivotValue));
                  return (
                    <button key={row.key} type="button"
                      onClick={() => {
                        if (dimension === "territory") setState({ territory_id: row.key });
                        else if (dimension === "visitor") setState({ visitor_id: row.key });
                        else if (dimension === "brand") setState({ brand: row.key });
                        else if (dimension === "productCategory") setState({ category: row.key });
                        else if (dimension === "customer") setState({ customer_id: row.key });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-right hover:bg-slate-50">
                      <span className="w-4 shrink-0 text-[8px] font-extrabold text-slate-400 font-num">{toFaDigits(index + 1)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="truncate font-bold text-slate-700">{row.label}</span>
                          <span className="shrink-0 font-num font-extrabold text-slate-800">{fmtMetric(pivotValue(row), pivotFormat)}</span>
                        </span>
                        <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.max(2, (pivotValue(row) / max) * 100)}%` }} />
                        </span>
                      </span>
                      <span className="hidden w-24 shrink-0 text-left text-[8.5px] text-slate-400 sm:block">
                        سفارش {toFaDigits(row.orders)} · ویزیت {toFaDigits(row.visits)}
                      </span>
                      <span className="w-9 shrink-0 text-left text-[8.5px] font-bold text-slate-500 font-num">{toFaDigits(row.share)}٪</span>
                    </button>
                  );
                })}
                {!breakdown.length && <p className="py-10 text-center text-[10.5px] text-slate-400">ردیفی برای این ترکیب فیلتر و بُعد وجود ندارد</p>}
              </div>
            </ChartCard>

            <div className="grid gap-2.5">
              <ChartCard title={`تمرکز ${dimensionLabel}`} subtitle="سهم تجمعی ۵ ردیف اول" icon={PieChart}>
                <div className="space-y-1.5">
                  {breakdown.slice(0, 5).map(row => (
                    <div key={row.key} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="truncate text-slate-600">{row.label}</span>
                      <span className="flex shrink-0 items-center gap-1"><DeltaBadge delta={row.conversionRate ? row.conversionRate : null} suffix="٪" /><span className="font-num font-bold text-slate-700">{toFaDigits(row.share)}٪</span></span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between rounded-lg bg-brand-50 px-2 py-1 text-[9.5px] font-extrabold text-brand-800">
                    <span>سهم ۵ ردیف اول</span>
                    <span className="font-num">{toFaDigits(Math.round(breakdown.slice(0, 5).reduce((s, row) => s + row.share, 0)))}٪</span>
                  </div>
                </div>
              </ChartCard>
              <ChartCard title="پراکندگی ویزیت / فروش" subtitle="هر حباب یک ردیف؛ اندازه = فروش" icon={Target}>
                <ScatterPlot height={210} xLabel="ویزیت" yLabel="فروش"
                  data={breakdown.filter(row => row.visits > 0).slice(0, 24).map((row, index) => ({ id: row.key, name: row.label, x: row.visits, y: row.sales, size: Math.max(1, row.orders), color: ["#276e54", "#1d6fb8", "#c97f10", "#7c3aed"][index % 4] }))} />
              </ChartCard>
            </div>
          </div>

          <ChartCard title={`جدول کامل ${dimensionLabel}`} subtitle="قابل مرتب‌سازی · قابل خروجی" icon={Table2}>
            <DataTableMini
              rows={breakdown} rowKey={row => row.key}
              columns={[
                { key: "label", label: dimensionLabel, format: row => <span className="font-bold text-slate-700">{row.label}{row.extra ? <span className="ms-1 text-[8px] text-slate-400">{row.extra}</span> : null}</span> },
                { key: "sales", label: "فروش", numeric: true, format: row => formatToman(row.sales) },
                { key: "orders", label: "سفارش", numeric: true, format: row => toFaDigits(row.orders) },
                { key: "aov", label: "میانگین", numeric: true, format: row => formatToman(row.aov) },
                { key: "qty", label: "تعداد", numeric: true, format: row => toFaDigits(row.qty) },
                { key: "visits", label: "ویزیت", numeric: true, format: row => toFaDigits(row.visits) },
                { key: "conversionRate", label: "تبدیل", numeric: true, format: row => `${toFaDigits(row.conversionRate)}٪` },
                { key: "share", label: "سهم", numeric: true, format: row => `${toFaDigits(row.share)}٪` },
              ]}
              initialSort={{ key: "sales", dir: "desc" }} />
          </ChartCard>
        </>
      )}

      {tab === "team" && (
        <>
          <div className="grid gap-2.5 lg:grid-cols-2 xl:grid-cols-3">
            {data.team.map(member => (
              <article key={member.id} className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-card">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Avatar name={member.name} initials={member.initials} color={member.avatarColor} size={26} />
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-extrabold text-slate-800">{member.name}</p>
                      <p className="text-[8.5px] text-slate-400">{toFaDigits(member.daysActive)} روز فعال · {toFaDigits(member.newCustomers)} مشتری جدید</p>
                    </div>
                  </div>
                  <DeltaBadge delta={member.trend} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1 text-center">
                  {[
                    { label: "فروش", value: formatToman(member.sales) },
                    { label: "سفارش", value: toFaDigits(member.orders) },
                    { label: "میانگین", value: formatToman(member.aov) },
                  ].map(item => (
                    <div key={item.label} className="rounded-lg bg-slate-50 py-1">
                      <div className="text-[8px] text-slate-400">{item.label}</div>
                      <div className="text-[10px] font-extrabold text-slate-800 font-num">{item.value}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1 text-[8.5px]">
                  <span className="rounded bg-sky-50 px-1 py-0.5 font-bold text-sky-700">تبدیل {toFaDigits(member.conversionRate)}٪</span>
                  <span className="rounded bg-emerald-50 px-1 py-0.5 font-bold text-emerald-700">تکمیل {toFaDigits(member.completionRate)}٪</span>
                  <span className="rounded bg-amber-50 px-1 py-0.5 font-bold text-amber-700">فروش/ویزیت {formatToman(member.productivity)}</span>
                  {member.missedVisits > 0 && <span className="rounded bg-rose-50 px-1 py-0.5 font-bold text-rose-700">{toFaDigits(member.missedVisits)} ازدست‌رفته</span>}
                </div>
                <div className="mt-1.5">
                  <div className="flex items-center justify-between text-[8.5px] text-slate-500"><span>تحقق هدف ({toFaDigits(member.completedVisits)} از {toFaDigits(Math.round(member.visits ? member.visits : 0))} برنامه)</span><span className="font-num font-bold">{toFaDigits(member.targetProgress)}٪</span></div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={cn("h-full rounded-full", member.targetProgress >= 100 ? "bg-emerald-500" : member.targetProgress >= 70 ? "bg-amber-500" : "bg-rose-400")} style={{ width: `${Math.min(100, member.targetProgress)}%` }} />
                  </div>
                </div>
                <button type="button" onClick={() => setState({ visitor_id: member.id })} className="mt-1.5 inline-flex items-center gap-0.5 text-[9px] font-bold text-brand-700">
                  ریز گزارش این ویزیتور <ArrowLeftRight size={9} />
                </button>
              </article>
            ))}
          </div>

          <ChartCard title="مقایسهٔ شاخص‌های تیم" subtitle="فروش، تبدیل، تکمیل و تحقق هدف" icon={Users}>
            <DataTableMini
              rows={data.team} rowKey={row => row.id}
              columns={[
                { key: "name", label: "ویزیتور", format: row => <span className="font-bold text-slate-700">{row.name}</span> },
                { key: "sales", label: "فروش", numeric: true, format: row => formatToman(row.sales) },
                { key: "orders", label: "سفارش", numeric: true, format: row => toFaDigits(row.orders) },
                { key: "visits", label: "ویزیت (تکمیل/کل)", numeric: true, format: row => `${toFaDigits(row.completedVisits)}/${toFaDigits(row.visits)}` },
                { key: "completionRate", label: "تکمیل", numeric: true, format: row => `${toFaDigits(row.completionRate)}٪` },
                { key: "conversionRate", label: "تبدیل", numeric: true, format: row => `${toFaDigits(row.conversionRate)}٪` },
                { key: "productivity", label: "فروش/ویزیت", numeric: true, format: row => formatToman(row.productivity) },
                { key: "trend", label: "روند", numeric: true, format: row => <DeltaBadge delta={row.trend} /> },
              ]}
              initialSort={{ key: "sales", dir: "desc" }} />
          </ChartCard>
        </>
      )}

      {tab === "customers" && (
        <>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {([
              ["excellent", data.customers.filter(c => c.health === "excellent").length],
              ["good", data.customers.filter(c => c.health === "good").length],
              ["at_risk", data.customers.filter(c => c.health === "at_risk").length],
              ["dormant", data.customers.filter(c => c.health === "dormant").length],
            ] as Array<[CustomerRow["health"], number]>).map(([health, count]) => (
              <div key={health} className={cn("rounded-xl border p-2", HEALTH_LABELS[health].tone.replace("text-", "border-slate-200 text-"))}>
                <div className="text-[9px] font-bold opacity-70">{HEALTH_LABELS[health].label}</div>
                <div className="text-[16px] font-extrabold font-num">{toFaDigits(count)}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-2.5 xl:grid-cols-3">
            <ChartCard className="xl:col-span-2" title="ارزش در برابر تازگی خرید" subtitle="RFM ساده: فروش دوره در مقابل روز از آخرین خرید" icon={Target}
              footer="حباب‌های پایین-راست: مشتری پرارزش که مدت‌ها خرید نکرده — اولویت پیگیری">
              <ScatterPlot height={280} xLabel="روز از آخرین خرید" yLabel="فروش دوره" formatX="number" formatY="toman"
                data={data.customers.filter(c => c.sales > 0).slice(0, 40).map(customer => ({
                  id: customer.id, name: customer.name, x: customer.daysSinceOrder ?? 999, y: customer.sales, size: customer.orders,
                  color: customer.health === "excellent" ? "#276e54" : customer.health === "good" ? "#1d6fb8" : customer.health === "at_risk" ? "#c97f10" : "#be123d",
                }))}
                onSelect={id => id && setState({ customer_id: id })} />
            </ChartCard>
            <ChartCard title="مشتریان پرخطر" subtitle="نزدیک سقف اعتبار یا در حال ریزش" icon={Flame}>
              <ul className="space-y-1.5">
                {[...data.customers].sort((a, b) => b.creditUsagePct - a.creditUsagePct).slice(0, 8).map(customer => (
                  <li key={customer.id} className="rounded-lg border border-slate-100 px-2 py-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <button type="button" onClick={() => setState({ customer_id: customer.id })} className="truncate text-[10px] font-bold text-slate-700">{customer.name}</button>
                      <span className={cn("shrink-0 rounded px-1 py-0.5 text-[8px] font-bold", HEALTH_LABELS[customer.health].tone)}>{HEALTH_LABELS[customer.health].label}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[8.5px] text-slate-500">
                      <span>اعتبار مصرف‌شده <b className="font-num">{toFaDigits(customer.creditUsagePct)}٪</b></span>
                      <span className="font-num">{customer.daysSinceOrder == null ? "بدون خرید" : `${toFaDigits(customer.daysSinceOrder)} روز`}</span>
                    </div>
                    <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-100">
                      <div className={cn("h-full rounded-full", customer.creditUsagePct > 80 ? "bg-rose-500" : customer.creditUsagePct > 50 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, customer.creditUsagePct)}%` }} />
                    </div>
                  </li>
                ))}
                {!data.customers.length && <EmptyState title="مشتری‌ای یافت نشد" description="فیلترها را تغییر دهید" icon={Users} />}
              </ul>
            </ChartCard>
          </div>

          <ChartCard title="جدول هوش مشتری" subtitle="ارزش، ریسک اعتباری، تازگی و سلامتی رابطه" icon={Trophy}>
            <DataTableMini
              rows={data.customers} rowKey={row => row.id}
              columns={[
                { key: "name", label: "مشتری", format: row => (
                  <button type="button" onClick={() => setState({ customer_id: row.id })} className="block max-w-[11rem] truncate font-bold text-brand-700">{row.name}</button>
                ) },
                { key: "territoryName", label: "قلمرو", format: row => <span className="text-[9px] text-slate-500">{row.territoryName}</span> },
                { key: "priceTier", label: "گروه", format: row => <span className="text-[9px]">{PRICE_TIER_LABELS[row.priceTier] ?? row.priceTier}</span> },
                { key: "sales", label: "فروش", numeric: true, format: row => formatToman(row.sales) },
                { key: "orders", label: "سفارش", numeric: true, format: row => toFaDigits(row.orders) },
                { key: "visits", label: "ویزیت", numeric: true, format: row => toFaDigits(row.visits) },
                { key: "daysSinceOrder", label: "آخرین خرید", numeric: true, format: row => row.daysSinceOrder == null ? "—" : `${toFaDigits(row.daysSinceOrder)} روز` },
                { key: "creditUsagePct", label: "اعتبار", numeric: true, format: row => `${toFaDigits(row.creditUsagePct)}٪` },
                { key: "trend", label: "روند", numeric: true, format: row => <DeltaBadge delta={row.trend} /> },
                { key: "health", label: "سلامتی", format: row => <span className={cn("rounded px-1 py-0.5 text-[8px] font-bold", HEALTH_LABELS[row.health].tone)}>{HEALTH_LABELS[row.health].label}</span> },
              ]}
              initialSort={{ key: "sales", dir: "desc" }} />
          </ChartCard>
        </>
      )}

      {tab === "products" && (
        <>
          <div className="grid gap-2.5 xl:grid-cols-3">
            <ChartCard className="xl:col-span-2" title="پارتو فروش کالا" subtitle="۸۰٪ درآمد از چند کالا" icon={Flame}>
              <ParetoChart rows={data.products.filter(p => p.revenue > 0).map(p => ({ label: p.name, revenue: p.revenue }))} height={280} />
            </ChartCard>
            <div className="grid gap-2.5">
              <ChartCard title="ریسک موجودی" subtitle="کالاهایی با موجودی کمتر از یک ماه" icon={Boxes}>
                <ul className="space-y-1">
                  {data.products.filter(p => p.lowStock).slice(0, 6).map(product => (
                    <li key={product.id} className="flex items-center justify-between gap-1 rounded-lg bg-rose-50/60 px-2 py-1">
                      <span className="min-w-0 truncate text-[9.5px] font-bold text-slate-700">{product.name}</span>
                      <span className="shrink-0 font-num text-[9px] font-extrabold text-rose-700">{product.monthsOfStock == null ? "—" : toFaDigits(product.monthsOfStock)} ماه</span>
                    </li>
                  ))}
                  {!data.products.some(p => p.lowStock) && <p className="py-4 text-center text-[10px] text-slate-400">موجودی همهٔ کالاها کافی است</p>}
                </ul>
              </ChartCard>
              <ChartCard title="ارزش موجودی" subtitle="به تفکیک رده" icon={Wallet}>
                <TreemapBars format="toman" rows={data.categories.map(row => ({ ...row, sales: data.products.filter(p => p.category === row.label).reduce((s, p) => s + p.stockValue, 0) || row.sales }))} />
              </ChartCard>
            </div>
          </div>

          <ChartCard title="جدول هوش کالا" subtitle="فروش، حاشیه، گردش و ریسک" icon={PackageSearch}>
            <DataTableMini
              rows={data.products} rowKey={row => row.id}
              columns={[
                { key: "name", label: "کالا", format: row => <span className="block max-w-[13rem] truncate font-bold text-slate-700">{row.name}</span> },
                { key: "brand", label: "برند", format: row => <span className="text-[9px] text-slate-500">{row.brand}</span> },
                { key: "soldQty", label: "تعداد فروش", numeric: true, format: row => toFaDigits(row.soldQty) },
                { key: "revenue", label: "درآمد", numeric: true, format: row => formatToman(row.revenue) },
                { key: "margin", label: "حاشیه", numeric: true, format: row => `${toFaDigits(row.margin)}٪` },
                { key: "discountPct", label: "تخفیف", numeric: true, format: row => `${toFaDigits(row.discountPct)}٪` },
                { key: "stock", label: "موجودی", numeric: true, format: row => toFaDigits(row.stock) },
                { key: "monthsOfStock", label: "پوشش", numeric: true, format: row => <span className={cn(row.lowStock && "rounded bg-rose-50 px-1 font-bold text-rose-700")}>{row.monthsOfStock == null ? "—" : `${toFaDigits(row.monthsOfStock)} ماه`}</span> },
                { key: "trend", label: "روند", numeric: true, format: row => <DeltaBadge delta={row.trend} /> },
              ]}
              initialSort={{ key: "revenue", dir: "desc" }} />
          </ChartCard>
        </>
      )}

      {tab === "matrix" && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl2 border border-slate-200 bg-white p-2 shadow-card">
            <span className="text-[9.5px] font-bold text-slate-500">سطر:</span>
            {REPORT_DIMENSIONS.slice(0, 7).map(item => (
              <button key={item.key} type="button" aria-pressed={dimension === item.key} onClick={() => setDimension(item.key)}
                className={cn("rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold", dimension === item.key ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
                {item.label}
              </button>
            ))}
            <span className="mx-1 h-4 w-px bg-slate-200" />
            <span className="text-[9.5px] font-bold text-slate-500">ستون:</span>
            {([["orderStatus", "وضعیت سفارش"], ["paymentMethod", "روش پرداخت"], ["priceTier", "لیست قیمت"]] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={columnDimension === key} onClick={() => setColumnDimension(key)}
                className={cn("rounded-md px-1.5 py-0.5 text-[9.5px] font-bold", columnDimension === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}>
                {label}
              </button>
            ))}
          </div>

          <ChartCard title="ماتریس دوبعدی فروش" subtitle={`${dimensionLabel} × ${columnDimension === "orderStatus" ? "وضعیت سفارش" : columnDimension === "paymentMethod" ? "روش پرداخت" : "لیست قیمت"}`} icon={Layers}
            footer="رنگ سلول‌ها نسبت به بیشترین مقدار همان سطر محاسبه می‌شود">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] border-separate border-spacing-[2px] text-[9.5px]">
                <thead>
                  <tr>
                    <th className="text-right text-[9px] font-bold text-slate-400">{dimensionLabel}</th>
                    {data.matrix.columns.map(col => (
                      <th key={col.key} className="px-1 text-center text-[9px] font-bold text-slate-500">
                        {ORDER_STATUS_LABELS[col.key] ?? PAYMENT_LABELS[col.key] ?? PRICE_TIER_LABELS[col.key] ?? col.key}
                      </th>
                    ))}
                    <th className="px-1 text-center text-[9px] font-bold text-slate-500">جمع</th>
                  </tr>
                </thead>
                <tbody>
                  {data.matrix.rows.map(row => {
                    const rowMax = Math.max(1, ...Object.values(row.cells));
                    return (
                      <tr key={row.key}>
                        <td className="max-w-[10rem] truncate pe-1 font-bold text-slate-600">{row.label}</td>
                        {data.matrix.columns.map(col => {
                          const value = row.cells[col.key] ?? 0;
                          const ratio = value / rowMax;
                          return (
                            <td key={col.key} className="rounded px-1 py-1 text-center font-num" title={`${row.label} · ${col.label}: ${formatToman(value)}`}
                              style={{ background: value ? `rgba(39,110,84,${(0.08 + ratio * 0.72).toFixed(3)})` : "#f8fafc", color: ratio > 0.55 ? "#fff" : "#475569" }}>
                              {value ? formatToman(value) : "—"}
                            </td>
                          );
                        })}
                        <td className="rounded bg-slate-50 px-1 py-1 text-center font-num font-extrabold text-slate-700">{formatToman(row.total)}</td>
                      </tr>
                    );
                  })}
                  {!data.matrix.rows.length && <tr><td colSpan={data.matrix.columns.length + 2} className="py-8 text-center text-[10px] text-slate-400">داده‌ای برای این ترکیب وجود ندارد</td></tr>}
                </tbody>
              </table>
            </div>
          </ChartCard>

          <div className="grid gap-2.5 lg:grid-cols-2">
            <ChartCard title="سهم هر ستون" subtitle="ترکیب کل فروش بر اساس بُعد ستون" icon={PieChart}>
              <PaymentDonut format="toman" height={170} centerLabel="مجموع ماتریس"
                data={data.matrix.columns.map(col => ({
                  key: col.key,
                  label: ORDER_STATUS_LABELS[col.key] ?? PAYMENT_LABELS[col.key] ?? PRICE_TIER_LABELS[col.key] ?? col.key,
                  sales: data.matrix.rows.reduce((sum, row) => sum + (row.cells[col.key] ?? 0), 0),
                }))} />
            </ChartCard>
            <ChartCard title="جدول تجمیع سطرها" subtitle="مرتب‌سازی و خروجی" icon={Table2}>
              <DataTableMini<MatrixRow> rows={matrixRows} rowKey={row => row.key}
                columns={[
                  { key: "label", label: dimensionLabel, format: row => <span className="font-bold text-slate-700">{row.label}</span> },
                  { key: "total", label: "جمع فروش", numeric: true, format: row => formatToman(row.total) },
                  { key: "mean", label: "میانگین ستون", numeric: true, format: row => formatToman(row.mean) },
                ]}
                initialSort={{ key: "total", dir: "desc" }} />
            </ChartCard>
          </div>
        </>
      )}

      </div>

      <details className="no-print rounded-xl2 border border-slate-200 bg-white p-2.5">
        <summary className="cursor-pointer text-[10px] font-extrabold text-slate-600">داده پشتیبان (جدول دسترسی‌پذیر)</summary>
        <div className="mt-2">
          <DataTableMini rows={series} rowKey={row => row.key}
            columns={[
              { key: "label", label: "بازه", format: row => <span className="font-bold text-slate-600">{row.label} <span className="text-[8px] text-slate-400">{formatJalali(row.key)}</span></span> },
              { key: "sales", label: "فروش", numeric: true, format: row => formatToman(row.sales) },
              { key: "prevSales", label: "دورهٔ قبل", numeric: true, format: row => formatToman(row.prevSales) },
              { key: "orders", label: "سفارش", numeric: true, format: row => toFaDigits(row.orders) },
              { key: "visits", label: "ویزیت", numeric: true, format: row => toFaDigits(row.visits) },
              { key: "conversionRate", label: "تبدیل", numeric: true, format: row => `${toFaDigits(row.conversionRate)}٪` },
            ]} />
        </div>
      </details>

      <p className="text-center text-[8.5px] text-slate-400">دادهٔ نمایشی · {data.windowLabel} · {toFaDigits(data.breakdown.length)} ردیف در بُعد {dimensionLabel} · {formatJalali(data.generatedAt)}</p>
    </div>
  );
}
