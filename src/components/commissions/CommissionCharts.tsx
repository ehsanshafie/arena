"use client";
// ─── Chart kit for commission & target screens ───
// Recharts for the month trend, hand-built SVG/CSS for the rest (progress ring, target
// bars, grade legend) so the compensation screens stay fast and readable on mobile.
import { useMemo } from "react";
import {
  Area, AreaChart, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { cn, formatToman, toFaDigits } from "@/lib/format";

const axisTick = { fontSize: 9, fill: "#64748b" };
const money = (value: number) => formatToman(value, true);

/**
 * Axis label money: «۴۵۰ م» / «۱٫۲ م» / «۲٫۵ میلیارد» instead of «۴۵۰ میلیون تومان».
 * The long form is ~18 glyphs wide and on a 320px phone it eats half the plot area.
 */
const axisMoney = (value: number): string => {
  const abs = Math.abs(value);
  const fa = (n: number, digits: number) => toFaDigits(n.toFixed(digits).replace(".", "٫"));
  if (abs >= 1e9) return `${fa(abs / 1e9, 1)} میلیارد`;
  if (abs >= 1e6) return `${fa(abs / 1e6, abs >= 1e8 ? 0 : 1)} م`;
  if (abs >= 1e3) return `${fa(abs / 1e3, 0)} هـ`;
  return toFaDigits(Math.round(abs));
};

/** Large ring used for «تحقق تارگت ماه». Values above 100% are capped visually but shown numerically. */
export function TargetRing({ achievedPct, size = 132, label, sublabel, compact = false }: {
  achievedPct: number | null; size?: number; label?: string; sublabel?: string;
  /** 96px on phones instead of 132px, so the money column next to it keeps room */
  compact?: boolean;
}) {
  const ratio = Math.max(0, Math.min(1, (achievedPct ?? 0) / 100));
  // The box must follow `size`; before, a small ring (size 54 in the grade summary) still
  // reserved 132px and pushed the number next to it out of the card.
  const maxWidth = Math.min(size, compact ? 96 : 132);
  const thickness = Math.max(6, Math.round(maxWidth / 12));
  const color = achievedPct == null ? "#94a3b8" : achievedPct >= 100 ? "#059669" : achievedPct >= 70 ? "#c97f10" : "#e11d48";
  // One responsive <svg> instead of two renders: the px size is only a max-width hint, the
  // viewBox scales the ring down inside narrow flex rows without overflowing the card.
  return (
    <div className="flex w-full shrink-0 flex-col items-center" style={{ maxWidth }}>
      <div className="relative aspect-square w-full">
        <svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%" role="img" aria-label={`تحقق تارگت ${achievedPct ?? 0} درصد`}>
          <circle cx={size / 2} cy={size / 2} r={size / 2 - thickness} fill="none" stroke="#eef1ef" strokeWidth={thickness} />
          <circle cx={size / 2} cy={size / 2} r={size / 2 - thickness} fill="none" stroke={color} strokeWidth={thickness} strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * (size / 2 - thickness) * ratio} ${2 * Math.PI * (size / 2 - thickness)}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <span className="font-num text-lg font-extrabold leading-6 text-slate-800 sm:text-xl">{achievedPct == null ? "—" : `${toFaDigits(Math.round(achievedPct))}٪`}</span>
          {label && <span className="mt-0.5 text-[8.5px] font-bold text-slate-400 sm:text-[9px]">{label}</span>}
        </div>
      </div>
      {sublabel && <span className="mt-1 text-center text-[9px] leading-4 text-slate-400">{sublabel}</span>}
    </div>
  );
}

/** Horizontal target bar: sales vs. target with a tick at 100%. */
export function TargetBar({ sales, target, compact = false }: { sales: number; target: number | null; compact?: boolean }) {
  const pct = target && target > 0 ? Math.min(100, (sales / target) * 100) : 0;
  const tone = !target ? "bg-slate-300" : pct >= 100 ? "bg-emerald-500" : pct >= 70 ? "bg-amber-500" : "bg-rose-400";
  return (
    <div className="w-full">
      <div className={cn("relative w-full overflow-hidden rounded-full bg-slate-100", compact ? "h-1.5" : "h-2.5")}>
        <span className={cn("block h-full rounded-full transition-all", tone)} style={{ width: `${Math.max(target ? 2 : 0, pct)}%` }} />
        {target != null && <span className="absolute inset-y-0 right-0 w-px bg-white/70" />}
      </div>
      {!compact && (
        <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400 font-num">
          <span>{money(sales)}</span>
          <span>{target == null ? "تارگت تعیین نشده" : `از ${money(target)}`}</span>
        </div>
      )}
    </div>
  );
}

export interface CommissionTrendPoint { periodKey: string; label: string; sales: number; commission: number }

/** Monthly sales vs. commission — two scales, one timeline. */
export function CommissionTrend({ data, height = 210 }: { data: CommissionTrendPoint[]; height?: number }) {
  const rows = useMemo(() => data.map(point => ({
    ...point,
    ratePct: point.sales > 0 ? Number(((point.commission / point.sales) * 100).toFixed(2)) : 0,
  })), [data]);
  // Six month labels + two axes do not fit a 320px card: show every other month there.
  const dense = rows.length > 4;
  return (
    <div dir="ltr" className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="commission-trend-sales" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#276e54" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#276e54" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef1ef" />
          <XAxis dataKey="label" tick={axisTick} tickMargin={4} minTickGap={10} interval={dense ? "preserveStartEnd" : 0} />
          <YAxis yAxisId="sales" width={38} tick={axisTick} tickMargin={2} tickFormatter={value => axisMoney(Number(value))} />
          <YAxis yAxisId="commission" orientation="right" width={34} tick={axisTick} tickMargin={2} tickFormatter={value => axisMoney(Number(value))} />
          <Tooltip
            contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 10, direction: "rtl", fontFamily: "Vazirmatn, Tahoma" }}
            formatter={(value: unknown, name: unknown) => {
              const numeric = Number(value);
              const key = String(name);
              if (key === "commission") return [money(numeric), "پورسانت"];
              if (key === "ratePct") return [`${toFaDigits(numeric)}٪`, "نرخ مؤثر"];
              return [money(numeric), "فروش"];
            }}
          />
          <Area yAxisId="sales" type="monotone" dataKey="sales" stroke="#276e54" strokeWidth={2.2} fill="url(#commission-trend-sales)" name="sales" isAnimationActive={false} />
          <Bar yAxisId="commission" dataKey="commission" name="commission" radius={[4, 4, 0, 0]} fill="#c97f10" barSize={16} isAnimationActive={false} />
          <Line yAxisId="commission" type="monotone" dataKey="ratePct" stroke="#1d6fb8" strokeWidth={1.6} dot={false} name="ratePct" isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Daily cumulative sales against a straight-line "on pace" reference. */
export function MonthPace({ daily, target, height = 180 }: {
  daily: Array<{ date: string; sales: number; cumulative: number; commission: number }>;
  target: number | null; height?: number;
}) {
  const rows = useMemo(() => {
    const total = daily.length || 1;
    return daily.map((row, index) => ({
      label: toFaDigits(index + 1),
      cumulative: row.cumulative,
      pace: target ? Math.round((target / total) * (index + 1)) : null,
      commission: row.commission,
    }));
  }, [daily, target]);
  return (
    <div dir="ltr" className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="month-pace" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1d6fb8" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#1d6fb8" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef1ef" />
          <XAxis dataKey="label" tick={axisTick} interval="preserveStartEnd" tickMargin={4} minTickGap={10} />
          <YAxis width={38} tick={axisTick} tickMargin={2} tickFormatter={value => axisMoney(Number(value))} />
          <Tooltip
            contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 10, direction: "rtl", fontFamily: "Vazirmatn, Tahoma" }}
            formatter={(value: unknown, name: unknown) => [money(Number(value)), String(name) === "pace" ? "مسیر رسیدن به تارگت" : "فروش تجمعی"]}
            labelFormatter={label => `روز ${label} ماه`}
          />
          <Area type="monotone" dataKey="cumulative" stroke="#1d6fb8" strokeWidth={2.2} fill="url(#month-pace)" name="cumulative" isAnimationActive={false} />
          {target != null && <Line type="linear" dataKey="pace" stroke="#94a3b8" strokeDasharray="5 4" strokeWidth={1.6} dot={false} name="pace" isAnimationActive={false} />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Grade mix: which grade paid what share of the commission. */
export function GradeMix({ rows, height = 26 }: { rows: Array<{ key: string; label: string; commission: number; ratePct: number }>; height?: number }) {
  const total = rows.reduce((sum, row) => sum + row.commission, 0);
  const palette = ["#276e54", "#c97f10", "#1d6fb8", "#7c3aed", "#be123d", "#0e7490", "#4d7c0f"];
  if (!rows.length) return <p className="py-4 text-center text-[10px] text-slate-400">در این ماه فروشی با پورسانت ثبت نشده است.</p>;
  return (
    <div className="min-w-0">
      <div className="flex w-full overflow-hidden rounded-full" style={{ height }} role="img" aria-label="سهم گریدها از پورسانت">
        {rows.map((row, index) => (
          <span key={row.key} className="block h-full" title={`${row.label}: ${money(row.commission)}`}
            style={{ width: `${total > 0 ? (row.commission / total) * 100 : 1 / rows.length * 100}%`, backgroundColor: palette[index % palette.length] }} />
        ))}
      </div>
      <ul className="mt-2 divide-y divide-slate-50">
        {rows.map((row, index) => (
          /* name on the right, money on the left, rate badge next to the name — one row per
             grade with no wrap, so the amount never jumps under the label. */
          <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-1 text-[10px]">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: palette[index % palette.length] }} />
              <span className="min-w-0 truncate text-slate-600" title={row.label}>{row.label}</span>
              <span className="shrink-0 rounded bg-slate-100 px-1 text-[8.5px] font-bold text-slate-500 font-num">{toFaDigits(row.ratePct)}٪</span>
            </span>
            <span className="shrink-0 whitespace-nowrap font-num font-extrabold text-slate-700">{money(row.commission)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Simple bar list for shops/products (kept local so the page has one import surface). */
export function MiniBars({ rows, format = "toman" }: { rows: Array<{ key: string; label: string; value: number; secondary?: string; tone?: string }>; format?: "toman" | "number" }) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return (
    <ul className="space-y-1.5">
      {rows.map(row => (
        <li key={row.key} className="min-w-0">
          <div className="flex items-baseline justify-between gap-2 text-[10px]">
            <span className="min-w-0 flex-1 truncate font-bold text-slate-700" title={row.label}>{row.label}</span>
            <span className="shrink-0 whitespace-nowrap font-num text-[10px] font-extrabold text-slate-800">{format === "toman" ? money(row.value) : toFaDigits(row.value)}</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
              <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (row.value / max) * 100)}%`, backgroundColor: row.tone ?? "#276e54" }} />
            </span>
            {row.secondary && <span className="w-9 shrink-0 text-left text-[8.5px] text-slate-400 font-num">{row.secondary}</span>}
          </div>
        </li>
      ))}
      {!rows.length && <li className="py-4 text-center text-[10px] text-slate-400">داده‌ای نیست</li>}
    </ul>
  );
}
