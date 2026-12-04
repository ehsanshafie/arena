"use client";
// ─── Analytics visual primitives ─────────────────────────────────────────────
// A small, opinionated chart kit on top of Recharts (already in the bundle) plus
// hand-built SVG/CSS visuals (sparkline, gauge, heatmap, funnel, treemap bars) so the
// dashboard and the report workspace look and behave identically.
import React, { useId, useMemo, useState } from "react";
import {
  Area, AreaChart, Bar, Brush, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceLine, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, Minus, Info, TrendingUp, type LucideIcon } from "lucide-react";
import { cn, formatToman, toFaDigits } from "@/lib/format";

export const CHART_COLORS = ["#276e54", "#1d6fb8", "#c97f10", "#7c3aed", "#be123d", "#0e7490", "#4d7c0f", "#b45309", "#0369a1", "#a21caf", "#166534", "#9f1239"];

export type MetricFormat = "toman" | "number" | "percent";
export const fmtMetric = (value: number, format: MetricFormat = "number", compact = true): string => {
  if (format === "toman") return formatToman(value, compact);
  if (format === "percent") return `${toFaDigits(Math.round(value * 10) / 10)}٪`;
  return toFaDigits(Math.round(value).toLocaleString("en-US"));
};
const axisTick = { fontSize: 10, fill: "#64748b" };
const compactAxis = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${toFaDigits(Math.round(n / 1_000_000_000))}B`;
  if (abs >= 1_000_000) return `${toFaDigits(Math.round(n / 1_000_000))}M`;
  if (abs >= 1_000) return `${toFaDigits(Math.round(n / 1_000))}K`;
  return toFaDigits(n);
};

/** Gradient fill ids must be unique per chart instance. */
const useGradient = (color: string) => {
  const id = useId().replace(/[:]/g, "");
  return { id: `grad-${id}`, color };
};

export function Sparkline({ data, color = "#276e54", area = true, height = 36, values }: { data?: number[]; values?: number[]; color?: string; area?: boolean; height?: number }) {
  const series = data ?? values ?? [];
  const grad = useGradient(color);
  if (!series.length) return <div style={{ height }} />;
  const rows = series.map((value, index) => ({ index, value }));
  return (
    <div style={{ height }} dir="ltr" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={grad.id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="value" stroke={color} strokeWidth={1.6} fill={area ? `url(#${grad.id})` : "none"} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DeltaBadge({ delta, inverse = false, suffix = "٪", neutralText = "بدون مبنا" }: { delta: number | null; inverse?: boolean; suffix?: string; neutralText?: string }) {
  if (delta == null) return <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-500"><Minus size={10} />{neutralText}</span>;
  const up = delta > 0;
  const flat = Math.abs(delta) < 0.05;
  const good = flat ? null : inverse ? !up : up;
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[9.5px] font-extrabold font-num",
      good == null ? "bg-slate-100 text-slate-500" : good ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
      {flat ? <Minus size={10} /> : up ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
      {toFaDigits(Math.abs(delta).toLocaleString("en-US"))}{suffix}
    </span>
  );
}

export function ChartCard({
  title, subtitle, icon: Icon, action, children, className, footer, badge,
}: {
  title: string; subtitle?: string; icon?: LucideIcon; action?: React.ReactNode;
  children: React.ReactNode; className?: string; footer?: React.ReactNode; badge?: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl2 border border-slate-200/80 bg-white shadow-card", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon size={14} /></span>}
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 truncate text-[12px] font-extrabold text-slate-800">{title}{badge}</h2>
            {subtitle && <p className="truncate text-[9.5px] text-slate-400">{subtitle}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </header>
      <div className="min-h-0 flex-1 p-3">{children}</div>
      {footer && <div className="border-t border-slate-100 px-3 py-2 text-[9.5px] leading-5 text-slate-500">{footer}</div>}
    </section>
  );
}

/** Compact segmented control used in many chart headers. */
export function Segmented<T extends string>({ options, value, onChange, size = "md", ariaLabel }: {
  options: Array<{ value: T; label: string; icon?: LucideIcon }>; value: T; onChange: (v: T) => void; size?: "sm" | "md"; ariaLabel?: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5">
      {options.map(option => {
        const active = option.value === value;
        return (
          <button key={option.value} type="button" aria-pressed={active} onClick={() => onChange(option.value)}
            className={cn("inline-flex items-center gap-1 rounded-md font-bold transition-colors",
              size === "sm" ? "h-6 px-1.5 text-[9px]" : "h-7 px-2 text-[10px]",
              active ? "bg-brand-700 text-white shadow-sm" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700")}>
            {option.icon && <option.icon size={10} />}{option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Sales vs previous period, with optional forecast tail and brush zoom. */
export function TrendChart({
  data, metric = "sales", compare = "previous", showForecast = true, height = 300, granularity = "day",
}: {
  data: Array<{ key: string; label: string; sales: number; orders: number; visits: number; completedVisits: number; aov: number; qty: number; conversionRate: number; prevSales: number; prevOrders: number }>;
  metric?: "sales" | "orders" | "visits" | "aov" | "qty" | "conversionRate";
  compare?: "none" | "previous" | "lastyear";
  showForecast?: boolean;
  height?: number;
  granularity?: "day" | "week" | "month";
}) {
  const grad = useGradient("#276e54");
  const rows = useMemo(() => {
    const points = data.map(point => ({ ...point, current: point[metric], previous: point.prevSales && metric === "sales" ? point.prevSales : metric === "orders" ? point.prevOrders : null }));
    if (!showForecast || points.length < 3) return points;
    // Light linear run-rate for the next 3 buckets, drawn as a dashed continuation.
    const last = points.slice(-5);
    const slope = last.length > 1 ? (last[last.length - 1].current - last[0].current) / (last.length - 1) : 0;
    const average = last.reduce((s, p) => s + p.current, 0) / Math.max(1, last.length);
    const forecast = Array.from({ length: 3 }, (_, index) => {
      const base = average + slope * (index + 1);
      return { key: `forecast-${index}`, label: "پیش‌بینی", sales: 0, orders: 0, visits: 0, completedVisits: 0, aov: 0, qty: 0, conversionRate: 0, prevSales: 0, prevOrders: 0, current: null, forecast: Math.max(0, Math.round(base)) };
    });
    const bridge = { ...points[points.length - 1], forecast: points[points.length - 1].current };
    return [...points, bridge, ...forecast];
  }, [data, metric, showForecast]);
  const isMoney = metric === "sales" || metric === "aov";
  return (
    <div dir="ltr" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={grad.id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#276e54" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#276e54" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef1ef" />
          <XAxis dataKey="label" tick={axisTick} interval="preserveStartEnd" minTickGap={12} />
          <YAxis width={48} tick={axisTick} tickFormatter={compactAxis} />
          <Tooltip
            contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 11, direction: "rtl", fontFamily: "Vazirmatn, Tahoma" }}
            formatter={(raw: unknown, name: unknown) => {
              const value = raw as number | string;
              const key = String(name);
              const numeric = Number(value);
              const labelName = key === "current" ? "دورهٔ جاری" : key === "previous" ? "دورهٔ قبل" : "پیش‌بینی";
              return [isMoney ? formatToman(numeric) : toFaDigits(Math.round(numeric)), labelName];
            }}
          />
          {compare !== "none" && <Area type="monotone" dataKey="previous" stroke="#94a3b8" strokeDasharray="4 3" fill="none" strokeWidth={1.4} name="previous" isAnimationActive={false} />}
          <Area type="monotone" dataKey="current" stroke="#276e54" strokeWidth={2.4} fill={`url(#${grad.id})`} name="current" isAnimationActive={false} connectNulls />
          {showForecast && <Line type="monotone" dataKey="forecast" stroke="#c97f10" strokeWidth={2} strokeDasharray="5 4" dot={false} name="forecast" isAnimationActive={false} connectNulls />}
          {rows.length > 12 && <Brush dataKey="label" height={18} travellerWidth={8} stroke="#276e54" fill="#f1f5f3" />}
          <ReferenceLine x={data[data.length - 1]?.label} stroke="#cbd5e1" strokeDasharray="2 2" />
        </ComposedChart>
      </ResponsiveContainer>
      <span className="sr-only">نمودار روند {granularity === "day" ? "روزانه" : granularity === "week" ? "هفتگی" : "ماهانه"} با مقایسهٔ دوره و پیش‌بینی</span>
    </div>
  );
}

/** Horizontal ranked bars with share and secondary value. */
export function RankedBars({ rows, valueFormat = "toman", max: maxProp, color = "#276e54", onSelect, selected }: {
  rows: Array<{ key: string; label: string; sales: number; orders?: number; visits?: number; share?: number; extra?: string | null; color?: string }>;
  valueFormat?: MetricFormat; max?: number; color?: string; onSelect?: (row: { key: string; label: string }) => void; selected?: string | null;
}) {
  const max = maxProp ?? Math.max(1, ...rows.map(r => r.sales));
  return (
    <ul className="space-y-2">
      {rows.map((row, index) => (
        <li key={row.key}>
          <button type="button" onClick={() => onSelect?.(row)} disabled={!onSelect}
            className={cn("w-full rounded-lg px-1 py-1 text-right transition-colors", onSelect && "hover:bg-slate-50", selected === row.key && "bg-brand-50")}>
            <span className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="grid h-4 w-4 shrink-0 place-items-center rounded bg-slate-100 text-[8px] font-extrabold text-slate-500 font-num">{toFaDigits(index + 1)}</span>
                <span className="truncate font-bold text-slate-700">{row.label}</span>
                {row.extra && <span className="hidden shrink-0 text-[8.5px] text-slate-400 sm:inline">{row.extra}</span>}
              </span>
              <span className="shrink-0 font-num text-[10px] font-extrabold text-slate-800">{fmtMetric(row.sales, valueFormat)}</span>
            </span>
            <span className="mt-1 flex items-center gap-1.5">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                <span className="block h-full rounded-full transition-all" style={{ width: `${Math.max(2, (row.sales / max) * 100)}%`, backgroundColor: row.color ?? color }} />
              </span>
              {row.share != null && <span className="w-9 shrink-0 text-left text-[8.5px] font-bold text-slate-400 font-num">{toFaDigits(row.share)}٪</span>}
            </span>
          </button>
        </li>
      ))}
      {!rows.length && <li className="py-6 text-center text-[10.5px] text-slate-400">داده‌ای برای این محدوده وجود ندارد</li>}
    </ul>
  );
}

/** Donut with a centered total; used for payment mix / status distribution. */
export function PaymentDonut({ data, height = 200, centerLabel, centerValue, format = "toman" }: {
  data: Array<{ key: string; label: string; sales: number; orders?: number }>; height?: number; centerLabel?: string; centerValue?: string; format?: MetricFormat;
}) {
  const rows = data.filter(d => d.sales > 0);
  const total = rows.reduce((s, d) => s + d.sales, 0);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative shrink-0" style={{ width: height, height }} dir="ltr">
        <PieImpl rows={rows} />
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[8.5px] text-slate-400">{centerLabel ?? "مجموع فروش"}</div>
            <div className="text-[12px] font-extrabold text-slate-800 font-num">{centerValue ?? fmtMetric(total, format)}</div>
          </div>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1">
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-center justify-between gap-2 text-[10px]">
            <span className="flex min-w-0 items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} /><span className="truncate text-slate-600">{row.label}</span></span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="font-num font-bold text-slate-700">{fmtMetric(row.sales, format)}</span>
              <span className="w-8 text-left text-[8.5px] text-slate-400 font-num">{toFaDigits(total ? Math.round((row.sales / total) * 100) : 0)}٪</span>
            </span>
          </li>
        ))}
        {!rows.length && <li className="py-4 text-center text-[10px] text-slate-400">داده‌ای وجود ندارد</li>}
      </ul>
    </div>
  );
}

function PieImpl({ rows }: { rows: Array<{ key: string; label: string; sales: number }> }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={rows} dataKey="sales" nameKey="label" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none" isAnimationActive={false}>
          {rows.map((row, index) => <Cell key={row.key} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}
        </Pie>
        <Tooltip formatter={(raw: unknown) => formatToman(Number(raw))} contentStyle={{ borderRadius: 10, fontSize: 11, direction: "rtl" }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

/** Weekly/hour heatmap built with CSS grid (no chart dependency, prints well). */
export function Heatmap({ rows, cols, values, format = "number", color = "39,110,84" }: {
  rows: string[]; cols: string[]; values: number[][]; format?: MetricFormat; color?: string;
}) {
  const max = Math.max(1, ...values.flat());
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-[2px] text-[8.5px]">
        <thead>
          <tr>
            <th className="w-14" />
            {cols.map(col => <th key={col} className="pb-1 font-bold text-slate-400">{col}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={row}>
              <th className="pl-1 text-left font-bold text-slate-500">{row}</th>
              {cols.map((col, c) => {
                const value = values[r]?.[c] ?? 0;
                const intensity = value / max;
                return (
                  <td key={col} title={`${row} · ${col}: ${fmtMetric(value, format)}`}
                    className="h-6 rounded-[3px] text-center align-middle font-num text-[8px] font-bold transition-transform hover:scale-105"
                    style={{ background: `rgba(${color},${(value === 0 ? 0.04 : 0.1 + intensity * 0.75).toFixed(3)})`, color: intensity > 0.55 ? "#fff" : "#475569" }}>
                    {value ? toFaDigits(value >= 1000 ? Math.round(value / 1000) + "K" : value) : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Funnel with conversion steps (visits → completed → ordered → confirmed). */
export function Funnel({ steps }: { steps: Array<{ key: string; label: string; value: number; rate: number; tone: string }> }) {
  return (
    <ol className="space-y-2">
      {steps.map((step, index) => (
        <li key={step.key}>
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="flex items-center gap-1.5 font-bold text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: step.tone }} />{step.label}</span>
            <span className="font-num font-extrabold text-slate-800">{toFaDigits(step.value)} <span className="text-[8.5px] font-bold text-slate-400">({toFaDigits(step.rate)}٪)</span></span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(2, step.rate)}%`, background: step.tone }} />
          </div>
          {index < steps.length - 1 && (
            <div className="mt-0.5 text-center text-[8px] text-slate-400">
              ریزش {toFaDigits(Math.max(0, step.value - steps[index + 1].value))} مورد
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Radar comparing several territories/visitors across normalized KPIs. */
export function RadarCompare({ data, height = 240 }: { data: Array<{ subject: string; [key: string]: string | number }>; height?: number }) {
  const keys = Object.keys(data[0] ?? {}).filter(key => key !== "subject");
  return (
    <div style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="#e2e8f0" />
          <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9, fill: "#475569" }} />
          <PolarRadiusAxis tick={{ fontSize: 8, fill: "#94a3b8" }} angle={90} domain={[0, 100]} />
          {keys.map((key, index) => (
            <Radar key={key} name={key} dataKey={key} stroke={CHART_COLORS[index % CHART_COLORS.length]} fill={CHART_COLORS[index % CHART_COLORS.length]} fillOpacity={0.18} strokeWidth={1.6} />
          ))}
          <Legend wrapperStyle={{ fontSize: 9 }} />
          <Tooltip contentStyle={{ borderRadius: 10, fontSize: 10, direction: "rtl" }} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Scatter plot for two-axes correlation (e.g. visits vs sales, recency vs value). */
export function ScatterPlot({ data, xLabel, yLabel, height = 260, formatY = "toman", formatX = "number", onSelect }: {
  data: Array<{ id: string; name: string; x: number; y: number; size?: number; color?: string }>;
  xLabel: string; yLabel: string; height?: number; formatY?: MetricFormat; formatX?: MetricFormat; onSelect?: (id: string) => void;
}) {
  return (
    <div style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 14, bottom: 18, left: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef1ef" />
          <XAxis type="number" dataKey="x" name={xLabel} tick={axisTick} tickFormatter={compactAxis} label={{ value: xLabel, position: "insideBottom", offset: -10, fontSize: 9, fill: "#94a3b8" }} />
          <YAxis type="number" dataKey="y" name={yLabel} tick={axisTick} tickFormatter={compactAxis} width={46} label={{ value: yLabel, angle: -90, position: "insideLeft", fontSize: 9, fill: "#94a3b8" }} />
          <ZAxis type="number" dataKey="size" range={[40, 320]} />
          <Tooltip cursor={{ strokeDasharray: "3 3" }}
            contentStyle={{ borderRadius: 10, fontSize: 10, direction: "rtl" }}
            formatter={(raw: unknown, name: unknown) => [String(name) === xLabel ? fmtMetric(Number(raw), formatX) : fmtMetric(Number(raw), formatY), String(name)]}
            labelFormatter={() => ""} />
          <Scatter data={data} isAnimationActive={false} onClick={(point) => onSelect?.((point as unknown as { id?: string }).id ?? "")}>
            {data.map(row => <Cell key={row.id} fill={row.color ?? "#276e54"} fillOpacity={0.75} />)}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Pareto bar+line: the few products that make most of the revenue. */
export function ParetoChart({ rows, height = 260 }: { rows: Array<{ label: string; revenue: number }>; height?: number }) {
  const total = rows.reduce((s, r) => s + r.revenue, 0) || 1;
  const visible = rows.slice(0, 18);
  const data = visible.map((row, index) => {
    const cumulative = visible.slice(0, index + 1).reduce((s, item) => s + item.revenue, 0);
    return { label: row.label.length > 14 ? `${row.label.slice(0, 14)}…` : row.label, revenue: row.revenue, cumulative: Math.round((cumulative / total) * 100) };
  });
  return (
    <div style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 28 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef1ef" />
          <XAxis dataKey="label" tick={{ fontSize: 8, fill: "#64748b" }} angle={-25} textAnchor="end" height={48} interval={0} />
          <YAxis yAxisId="left" tick={axisTick} tickFormatter={compactAxis} width={46} />
          <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={axisTick} width={32} tickFormatter={(v: number) => `${v}%`} />
          <Tooltip contentStyle={{ borderRadius: 10, fontSize: 10, direction: "rtl" }} formatter={(raw: unknown, name: unknown) => String(name) === "cumulative" ? [`${toFaDigits(Number(raw))}٪`, "تجمعی"] : [formatToman(Number(raw)), "فروش"]} />
          <Bar yAxisId="left" dataKey="revenue" fill="#276e54" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Line yAxisId="right" type="monotone" dataKey="cumulative" stroke="#c97f10" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
          <ReferenceLine yAxisId="right" y={80} stroke="#be123d" strokeDasharray="4 3" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Treemap-style proportional cards for categories / brands. */
export function TreemapBars({ rows, format = "toman", onSelect }: { rows: Array<{ key: string; label: string; sales: number }>; format?: MetricFormat; onSelect?: (key: string) => void }) {
  const total = rows.reduce((s, r) => s + r.sales, 0) || 1;
  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {rows.slice(0, 9).map((row, index) => {
        const share = (row.sales / total) * 100;
        return (
          <button key={row.key} type="button" onClick={() => onSelect?.(row.key)}
            className="group relative overflow-hidden rounded-lg p-2 text-right transition-transform hover:scale-[1.02]"
            style={{ background: `${CHART_COLORS[index % CHART_COLORS.length]}12`, borderRight: `3px solid ${CHART_COLORS[index % CHART_COLORS.length]}` }}>
            <span className="block truncate text-[9.5px] font-extrabold text-slate-700">{row.label}</span>
            <span className="mt-0.5 block font-num text-[10px] font-extrabold text-slate-800">{fmtMetric(row.sales, format)}</span>
            <span className="block text-[8px] text-slate-400 font-num">{toFaDigits(Math.round(share))}٪ سهم</span>
          </button>
        );
      })}
      {!rows.length && <p className="col-span-full py-6 text-center text-[10px] text-slate-400">داده‌ای وجود ندارد</p>}
    </div>
  );
}

/** Radial gauge for target progress. */
export function Gauge({ value, max = 100, label, size = 92, color = "#276e54" }: { value: number; max?: number; label?: string; size?: number; color?: string }) {
  const ratio = Math.max(0, Math.min(1.35, value / Math.max(1, max)));
  const radius = size / 2 - 7;
  const circumference = Math.PI * radius;
  const stroke = Math.min(1, ratio) * circumference;
  return (
    <div className="flex flex-col items-center" style={{ width: size }}>
      <svg width={size} height={size / 2 + 12} viewBox={`0 0 ${size} ${size / 2 + 12}`} aria-hidden="true">
        <path d={`M 7 ${size / 2} A ${radius} ${radius} 0 0 1 ${size - 7} ${size / 2}`} fill="none" stroke="#eef1ef" strokeWidth={7} strokeLinecap="round" />
        <path d={`M 7 ${size / 2} A ${radius} ${radius} 0 0 1 ${size - 7} ${size / 2}`} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round"
          strokeDasharray={`${stroke} ${circumference}`} />
      </svg>
      <div className="-mt-3 text-center">
        <div className="text-[12px] font-extrabold text-slate-800 font-num">{toFaDigits(Math.round(value))}٪</div>
        {label && <div className="text-[8px] text-slate-400">{label}</div>}
      </div>
    </div>
  );
}

/** Small "what am I looking at" note; keeps the advanced screens explainable. */
export function ChartNote({ children }: { children: React.ReactNode }) {
  return <p className="flex items-start gap-1 text-[9px] leading-5 text-slate-400"><Info size={10} className="mt-1 shrink-0" />{children}</p>;
}

/** Sortable, printable data table shared by report tabs. */
export function DataTableMini<T extends Record<string, unknown>>({
  rows, columns, initialSort, emptyText = "داده‌ای برای این فیلترها وجود ندارد", rowKey,
}: {
  rows: T[];
  columns: Array<{ key: keyof T & string; label: string; align?: "left" | "right"; format?: (row: T) => React.ReactNode; sortable?: boolean; numeric?: boolean }>;
  initialSort?: { key: keyof T & string; dir: "asc" | "desc" };
  emptyText?: string;
  rowKey: (row: T) => string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av ?? "").localeCompare(String(bv ?? ""), "fa");
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [rows, sort]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-right text-[10px]">
        <thead>
          <tr className="border-b border-slate-100 text-[9px] text-slate-400">
            {columns.map(col => (
              <th key={col.key} className={cn("whitespace-nowrap px-2 py-2 font-bold", col.align === "left" && "text-left")}>
                {col.sortable === false ? col.label : (
                  <button type="button" onClick={() => setSort(current => current?.key === col.key ? { key: col.key, dir: current.dir === "desc" ? "asc" : "desc" } : { key: col.key, dir: "desc" })}
                    className="inline-flex items-center gap-0.5 hover:text-brand-700">
                    {col.label}
                    {sort?.key === col.key ? (sort.dir === "desc" ? "↓" : "↑") : ""}
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(row => (
            <tr key={rowKey(row)} className="border-b border-slate-50 transition-colors hover:bg-slate-50/70">
              {columns.map(col => (
                <td key={col.key} className={cn("px-2 py-1.5", col.numeric && "font-num", col.align === "left" && "text-left")}>
                  {col.format ? col.format(row) : String(row[col.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
          {!sorted.length && <tr><td colSpan={columns.length} className="py-8 text-center text-[10.5px] text-slate-400">{emptyText}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export { TrendingUp };
