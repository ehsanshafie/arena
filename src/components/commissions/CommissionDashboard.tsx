"use client";
// ─── «داشبورد پورسانت و پیشرفت» ───
// One screen that answers, for the focused visitor: how much did I sell, how much
// commission did I earn (and why), how far am I from the target, and how are my shops
// doing against their plans. Every block is shown twice: graphically and as a list.
import { Award, BadgePercent, CircleSlash, Coins, Flame, ListChecks, Store, Target, TrendingUp } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { cn, formatNumber, formatToman, toFaDigits } from "@/lib/format";
import { CommissionTrend, GradeMix, MiniBars, MonthPace, TargetBar, TargetRing } from "@/components/commissions/CommissionCharts";
import type { CommissionBoardRow, CommissionSummary } from "@/lib/commissions";
import type { CommissionLine } from "@/lib/types";

export interface ShopTargetRow {
  target: { ownerId: string; amount: number; visitTarget?: number | null; note?: string };
  customerName: string; assignedVisitorId: string | null;
  sales: number; achievedPct: number | null; remaining: number; orders: number;
}
export interface DashboardPayload {
  period: string; periodLabel: string; previousPeriod: string; previousPeriodLabel: string;
  role: string; visitors: Array<{ id: string; name: string; initials: string; avatarColor: string; supervisorName: string | null }>;
  focusVisitorId: string | null; focusVisitorName: string | null;
  summary: CommissionSummary | null;
  targets: {
    amount: number | null; achievedPct: number | null; remaining: number; achieved: number; assigned: boolean;
    bonusEarned: number; bonusLabel: string | null;
    bonusTiers: Array<{ minAchievedPct: number; bonusAmount: number; label: string }>;
  } | null;
  lines: CommissionLine[];
  shopTargets: ShopTargetRow[];
  daily: Array<{ date: string; sales: number; orders: number; commission: number; cumulative: number }>;
  board: { rows: CommissionBoardRow[]; totals?: { sales: number; commission: number; bonus: number; visitors: number; withTarget: number } };
  meta: { visitorsWithTarget: number; visitorsTotal: number; currency: string; note: string };
}

export function CommissionDashboard({ data }: { data: DashboardPayload }) {
  const summary = data.summary;
  const targets = data.targets;
  if (!summary || !targets) {
    return <EmptyState icon={BadgePercent} title="دادهٔ پورسانتی برای این ماه نیست" description="برای شروع، از بخش «تارگت و طرح» یک تارگت تعیین کنید و در «گریدبندی و نرخ‌ها» درصد پورسانت کالاها را مشخص کنید." />;
  }

  const nextTier = targets.bonusTiers
    .filter(tier => (targets.achievedPct ?? 0) < tier.minAchievedPct)
    .sort((a, b) => a.minAchievedPct - b.minAchievedPct)[0] ?? null;
  const shopSales = data.shopTargets.reduce((sum, row) => sum + row.sales, 0);
  const shopTarget = data.shopTargets.reduce((sum, row) => sum + row.target.amount, 0);
  const onTrackShops = data.shopTargets.filter(row => (row.achievedPct ?? 0) >= 100).length;

  return (
    <div className="space-y-3">
      {/* ── top: target ring + the three money numbers ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <Card className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 p-3">
          <TargetRing achievedPct={targets.achievedPct} size={104} label="تحقق" />
          {/* three labelled rows, each label above its number: no more stacked lines that read
              as one run of text on a phone */}
          <div className="min-w-0 space-y-1.5">
            <div>
              <div className="text-[9px] text-slate-400">فروش تأییدشده · {data.periodLabel}</div>
              <div className="font-num text-[14px] font-extrabold leading-5 text-slate-800">{formatToman(targets.achieved)}</div>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <div>
                <div className="text-[9px] text-slate-400">تارگت ماه</div>
                <div className="font-num text-[11.5px] font-bold text-slate-700">{targets.amount ? formatToman(targets.amount) : "تعیین نشده"}</div>
              </div>
              {targets.amount ? (
                <div>
                  <div className="text-[9px] text-slate-400">مانده تا تارگت</div>
                  <div className="font-num text-[11.5px] font-extrabold text-amber-700">{formatToman(targets.remaining)}</div>
                </div>
              ) : (
                <Badge tone="amber">تارگت تعیین نشده</Badge>
              )}
            </div>
            {!targets.assigned && targets.amount && <p className="text-[8.5px] leading-4 text-slate-400">تارگت پیش‌فرض ویزیتور اعمال شده است.</p>}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          <Stat icon={Coins} tone="emerald" label="پورسانت این ماه" value={formatToman(summary.commission, true)} hint={`${toFaDigits(summary.lines)} ردیف فروش`} />
          <Stat icon={TrendingUp} tone="sky" label="نرخ مؤثر پورسانت" value={`${toFaDigits(summary.sales > 0 ? Number(((summary.commission / summary.sales) * 100).toFixed(2)) : 0)}٪`} hint={`نرخ پایه: ${toFaDigits(summary.baseRatePct)}٪`} />
          <Stat icon={CircleSlash} tone="rose" label="فروش بدون پورسانت" value={formatToman(summary.zeroRatedSales, true)} hint="در تارگت حساب شده" />
          <Stat icon={Award} tone="amber" label="پاداش تارگت" value={targets.bonusEarned > 0 ? formatToman(targets.bonusEarned, true) : "—"}
            hint={targets.bonusEarned > 0 ? (targets.bonusLabel ?? "") : nextTier ? `${toFaDigits(nextTier.minAchievedPct)}٪ تارگت ⇒ ${formatToman(nextTier.bonusAmount, true)}` : ""} />
        </div>
      </div>

      {/* ── charts: month trend + daily pace ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="روند فروش و پورسانت" icon={TrendingUp} subtitle="شش ماه اخیر — ستون نارنجی پورسانت، نوار خطی نرخ مؤثر" />
          <div className="px-2 pb-3 pt-2 sm:px-3"><CommissionTrend data={summary.trend} /></div>
        </Card>
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="مسیر ماه" icon={Flame} subtitle="فروش تجمعی روز به روز در مقابل خط رسیدن به تارگت" />
          <div className="px-2 pb-3 pt-2 sm:px-3">
            {data.daily.length ? <MonthPace daily={data.daily} target={targets.amount} /> : <p className="py-6 text-center text-[10px] text-slate-400">داده‌ای برای این ماه نیست.</p>}
          </div>
        </Card>
      </div>

      {/* ── why: grade mix + podium ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader title="سهم گریدها از پورسانت" icon={BadgePercent} subtitle="هر رنگ یک گرید است؛ کنار هر ردیف، نرخ همان گرید" />
          <div className="p-3">
            <GradeMix rows={summary.bySource.map(source => ({ key: source.key, label: source.label, commission: source.commission, ratePct: source.ratePct }))} />
          </div>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="پرفروش‌ترین کالاها" icon={ListChecks} subtitle="پورسانت هر کالا در این ماه" />
          <div className="p-3">
            <MiniBars rows={summary.byProduct.slice(0, 6).map(product => ({
              key: product.productId, label: product.label, value: product.commission,
              secondary: `${toFaDigits(product.ratePct)}٪`, tone: product.ratePct === 0 ? "#e11d48" : "#276e54",
            }))} />
          </div>
        </Card>
      </div>

      {/* ── shops: plans and progress ── */}
      <Card>
        <CardHeader title="طرح فروش و پیشرفت مغازه‌ها" icon={Store}
          subtitle={`${toFaDigits(data.shopTargets.length)} مغازه با تارگت · ${toFaDigits(onTrackShops)} مغازه به هدف رسیده`}
          action={<div className="text-left"><div className="text-[9px] text-slate-400">جمع فروش طرح‌دار</div><div className="font-num text-[10px] font-extrabold leading-5 text-slate-700 sm:text-[11px]">{formatToman(shopSales, true)}<span className="mx-0.5 text-slate-400">/</span>{shopTarget > 0 ? formatToman(shopTarget, true) : "—"}</div></div>} />
        {data.shopTargets.length === 0 ? (
          <div className="p-3"><p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-[10px] text-slate-400">برای مغازه‌های این ویزیتور در این ماه طرح فروشی ثبت نشده است.</p></div>
        ) : (
          <>
            <ul className="mb-3 grid grid-cols-1 gap-2 px-3 pt-3 sm:grid-cols-2 xl:grid-cols-3">
              {data.shopTargets.map(row => (
                <li key={row.target.ownerId} className="min-w-0 rounded-xl border border-slate-200 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-[10.5px] font-extrabold text-slate-800">{row.customerName}</span>
                    <span className={cn("shrink-0 rounded-full px-1.5 text-[9px] font-extrabold font-num",
                      (row.achievedPct ?? 0) >= 100 ? "bg-emerald-50 text-emerald-700" : (row.achievedPct ?? 0) >= 70 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-600")}>
                      {row.achievedPct == null ? "—" : `${toFaDigits(Math.round(row.achievedPct))}٪`}
                    </span>
                  </div>
                  <div className="mt-1"><TargetBar sales={row.sales} target={row.target.amount} compact /></div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[8.5px] text-slate-400 font-num">
                    <span>{formatToman(row.sales, true)}</span>
                    <span>{formatToman(row.target.amount, true)}</span>
                  </div>
                  {(row.target.visitTarget != null || row.target.note) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-[8.5px] text-slate-500">
                      {row.target.visitTarget != null && <span className="rounded bg-slate-100 px-1">هدف {toFaDigits(row.target.visitTarget)} ویزیت</span>}
                      {row.target.note && <span className="truncate">{row.target.note}</span>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="overflow-x-auto px-2 pb-3">
              <table className="w-full min-w-[24rem] text-right text-[10px] sm:min-w-[30rem]">
                <thead>
                  <tr className="border-b border-slate-100 text-[9px] text-slate-400">
                    <th className="px-2 py-1.5 font-bold">مغازه</th>
                    <th className="px-2 py-1.5 font-bold">فروش</th>
                    <th className="px-2 py-1.5 font-bold">تارگت</th>
                    <th className="hidden px-2 py-1.5 font-bold sm:table-cell">مانده</th>
                    <th className="px-2 py-1.5 font-bold">سفارش</th>
                    <th className="px-2 py-1.5 font-bold">پیشرفت</th>
                  </tr>
                </thead>
                <tbody>
                  {data.shopTargets.map(row => (
                    <tr key={`t-${row.target.ownerId}`} className="border-b border-slate-50 last:border-0">
                      <td className="px-2 py-1.5 font-bold text-slate-700">{row.customerName}</td>
                      <td className="px-2 py-1.5 font-num text-slate-700">{formatToman(row.sales, true)}</td>
                      <td className="px-2 py-1.5 font-num text-slate-700">{formatToman(row.target.amount, true)}</td>
                      <td className="hidden px-2 py-1.5 font-num text-amber-700 sm:table-cell">{row.remaining > 0 ? formatToman(row.remaining, true) : "—"}</td>
                      <td className="px-2 py-1.5 font-num text-slate-600">{toFaDigits(row.orders)}</td>
                      <td className="px-2 py-1.5 font-num text-slate-600">{row.achievedPct == null ? "—" : `${toFaDigits(Math.round(row.achievedPct))}٪`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* ── the audit trail: every paid line, and every product that is graded 0 ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader title="ردیف‌های محاسبهٔ پورسانت" icon={ListChecks} subtitle="هر ردیف یک کالای فروخته‌شده، گرید اعمال‌شده و پورسانت آن" />
          <div className="max-h-[22rem] w-full overflow-auto">
            <table className="w-full min-w-[26rem] px-1 text-right text-[10px] sm:min-w-[32rem]">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-100 text-[9px] text-slate-400">
                  <th className="px-2 py-1.5 font-bold">کالا</th>
                  <th className="hidden px-2 py-1.5 font-bold sm:table-cell">مشتری</th>
                  <th className="px-2 py-1.5 font-bold">خالص</th>
                  <th className="px-2 py-1.5 font-bold">گرید</th>
                  <th className="px-2 py-1.5 font-bold">پورسانت</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map(line => (
                  <tr key={`${line.orderId}-${line.productId}`} className="border-b border-slate-50 last:border-0">
                    <td className="max-w-[11rem] px-2 py-1.5">
                      <span className="block truncate font-bold text-slate-700">{line.productName}</span>
                      <span className="block text-[8.5px] text-slate-400 font-num">{toFaDigits(line.qty)} عدد · {line.orderCode}</span>
                    </td>
                    <td className="hidden max-w-[8rem] px-2 py-1.5 sm:table-cell"><span className="block truncate text-slate-600">{line.customerName}</span></td>
                    <td className="px-2 py-1.5 font-num text-slate-700">{formatToman(line.net, true)}</td>
                    <td className="max-w-[9rem] px-2 py-1.5">
                      <span className={cn("inline-flex items-center gap-1 rounded px-1 text-[8.5px] font-bold font-num",
                        line.ratePct === 0 ? "bg-rose-50 text-rose-600" : line.gradeId ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
                        {toFaDigits(line.ratePct)}٪
                      </span>
                      <span className="mt-0.5 block truncate text-[8px] text-slate-400">{line.source}</span>
                    </td>
                    <td className="px-2 py-1.5 font-num font-extrabold text-emerald-700">{line.commission > 0 ? formatToman(line.commission, true) : "—"}</td>
                  </tr>
                ))}
                {data.lines.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-[10px] text-slate-400">در این ماه فروش تأییدشده‌ای ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="min-w-0 space-y-3">
          <Card className="min-w-0">
            <CardHeader title="پوشش گریدبندی" icon={Target} subtitle="کالاهای فروخته‌شده در این ماه بر اساس نوع گرید" />
            <ul className="space-y-1.5 p-3 text-[10px]">
              {[
                { label: "دارای گرید (کالا/برند/دسته)", rows: summary.bySource.filter(source => source.level > 0 && source.ratePct > 0), tone: "text-emerald-700" },
                { label: "گرید صفر (بدون پورسانت)", rows: summary.bySource.filter(source => source.level > 0 && source.ratePct === 0), tone: "text-rose-600" },
                { label: "نرخ پایه (بدون گرید)", rows: summary.bySource.filter(source => source.level === 0), tone: "text-slate-600" },
              ].map(group => {
                const sales = group.rows.reduce((sum, row) => sum + row.sales, 0);
                const commission = group.rows.reduce((sum, row) => sum + row.commission, 0);
                return (
                  <li key={group.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg border border-slate-100 px-2.5 py-2">
                    <span className="min-w-0 truncate text-slate-600" title={group.label}>{group.label}</span>
                    <span className={cn("shrink-0 whitespace-nowrap font-num font-extrabold", group.tone)}>{formatToman(sales, true)}</span>
                    <span className="col-span-2 mt-0.5 flex items-center justify-between text-[8.5px] text-slate-400">
                      <span>پورسانت پرداختی</span>
                      <span className="font-num">{formatNumber(commission)} تومان</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card className="min-w-0">
            <CardHeader title="دسته‌بندی‌های پورسانت‌دار" icon={BadgePercent} subtitle="سهم هر دسته از فروش و نرخ میانگین" />
            <div className="p-3"><MiniBars rows={summary.byCategory.slice(0, 5).map(category => ({
              key: category.key, label: category.label, value: category.sales,
              secondary: `${toFaDigits(category.ratePct)}٪`, tone: "#1d6fb8",
            }))} /></div>
          </Card>
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[9px] leading-5 text-amber-900">{data.meta.note}</p>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint, tone }: {
  icon: typeof Coins; label: string; value: string; hint?: string; tone: "emerald" | "sky" | "rose" | "amber";
}) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-700", sky: "bg-sky-50 text-sky-700",
    rose: "bg-rose-50 text-rose-600", amber: "bg-amber-50 text-amber-700",
  } as const;
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="flex items-center gap-1.5">
        <span className={cn("grid h-6 w-6 shrink-0 place-content-center rounded-lg", tones[tone])}><Icon size={12} /></span>
        <span className="min-w-0 truncate text-[9.5px] font-bold text-slate-500">{label}</span>
      </div>
      <div className="mt-1 font-num text-[13px] font-extrabold leading-6 text-slate-800 sm:text-[14px]">{value}</div>
      {hint && <div className="mt-0.5 truncate text-[8.5px] text-slate-400">{hint}</div>}
    </div>
  );
}
