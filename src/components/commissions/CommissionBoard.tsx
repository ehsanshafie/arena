"use client";
// ─── Team commission board («جدول پورسانت تیم») ───
// Chart view and list view of the same numbers, side by side with a detail panel: the
// manager sees who earns what and why, the visitor sees only their own row (server-enforced).
import { useMemo, useState } from "react";
import { Award, BadgePercent, Wallet } from "lucide-react";
import { Card, CardHeader, Badge } from "@/components/ui";
import { cn, formatToman, toFaDigits } from "@/lib/format";
import { MiniBars, TargetBar } from "@/components/commissions/CommissionCharts";
import type { CommissionBoardRow } from "@/lib/commissions";

export type BoardRow = CommissionBoardRow & { supervisorName?: string | null };

export function CommissionBoard({ board, canSeeAll, onFocus }: {
  board: {
    rows: BoardRow[];
    totals?: { sales: number; commission: number; bonus: number; visitors: number; withTarget: number };
    ratePct?: number;
  };
  canSeeAll: boolean;
  onFocus?: (visitorId: string) => void;
}) {
  const [sort, setSort] = useState<"commission" | "sales" | "achieved">("commission");
  const rows = useMemo(() => [...board.rows].sort((a, b) => {
    if (sort === "sales") return b.sales - a.sales;
    if (sort === "achieved") return (b.targetAchievedPct ?? -1) - (a.targetAchievedPct ?? -1);
    return b.commission - a.commission;
  }), [board.rows, sort]);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Card>
        <CardHeader title="مقایسهٔ پورسانت" icon={BadgePercent} subtitle={canSeeAll ? "پورسانت هر ویزیتور در ماه انتخاب‌شده" : "جایگاه شما در تیم"} />
        <MiniBars rows={rows.slice(0, 12).map(row => ({
          key: row.visitorId, label: row.name, value: row.commission,
          secondary: `${toFaDigits(row.ratePct)}٪`, tone: row.bonus > 0 ? "#c97f10" : "#276e54",
        }))} />
      </Card>
      <Card>
        <CardHeader title="نرخ مؤثر و تحقق تارگت" icon={Award} subtitle="نسبت پورسانت به فروش، در کنار درصد رسیدن به تارگت" />
        <ul className="divide-y divide-slate-50 px-3 py-1">
          {rows.slice(0, 10).map(row => (
            <li key={row.visitorId} className="py-2">
              <button type="button" className="flex w-full items-baseline justify-between gap-2 text-right text-[10.5px] font-bold text-slate-700 hover:text-brand-700"
                onClick={() => onFocus?.(row.visitorId)}>
                <span className="min-w-0 truncate">{row.name}</span>
                <span className="shrink-0 whitespace-nowrap font-num text-[9.5px] font-normal text-slate-500">
                  نرخ {toFaDigits(row.ratePct)}٪
                </span>
              </button>
              <div className="mt-1.5"><TargetBar sales={row.sales} target={row.targetAmount} compact /></div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[9px] text-slate-500">
                <span className="font-num">{formatToman(row.sales, true)}</span>
                <span className="shrink-0 font-num">تحقق تارگت: <b className="text-slate-700">{row.targetAchievedPct == null ? "—" : `${toFaDigits(Math.round(row.targetAchievedPct))}٪`}</b></span>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="جدول پورسانت" icon={Wallet}
          subtitle="همهٔ مبالغ از فروش تأییدشدهٔ همین ماه محاسبه شده‌اند"
          action={<div className="flex flex-wrap gap-1 text-[9px]">
            {([["commission", "پورسانت"], ["sales", "فروش"], ["achieved", "تحقق"]] as const).map(([key, label]) => (
              <button key={key} type="button" onClick={() => setSort(key)}
                className={cn("rounded-full border px-2 py-0.5 font-bold", sort === key ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-500")}>{label}</button>
            ))}
          </div>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-right text-[10px]">
            <thead>
              <tr className="border-b border-slate-100 text-[9px] text-slate-400">
                <th className="px-2 py-2 font-bold">ویزیتور</th>
                <th className="px-2 py-2 font-bold">فروش</th>
                <th className="px-2 py-2 font-bold">پورسانت</th>
                <th className="px-2 py-2 font-bold">نرخ مؤثر</th>
                <th className="px-2 py-2 font-bold">تارگت</th>
                <th className="px-2 py-2 font-bold">بدون پورسانت</th>
                <th className="px-2 py-2 font-bold">پاداش</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.visitorId} className={cn("border-b border-slate-50 last:border-0", onFocus && "cursor-pointer hover:bg-slate-50/70")} onClick={() => onFocus?.(row.visitorId)}>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="grid h-6 w-6 shrink-0 place-content-center rounded-full text-[8.5px] font-extrabold text-white" style={{ backgroundColor: row.avatarColor }}>{row.initials}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-bold text-slate-700">{row.name}</span>
                        {canSeeAll && <span className="block text-[8.5px] text-slate-400">{row.supervisorName ?? "—"}</span>}
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-2 font-num text-slate-700">{formatToman(row.sales, true)}</td>
                  <td className="px-2 py-2 font-num font-extrabold text-emerald-700">{formatToman(row.commission, true)}</td>
                  <td className="px-2 py-2 font-num text-slate-600">{toFaDigits(row.ratePct)}٪</td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1">
                      <span className="font-num text-slate-700">{row.targetAchievedPct == null ? "—" : `${toFaDigits(Math.round(row.targetAchievedPct))}٪`}</span>
                      {row.targetSource === "none" && <Badge tone="amber">بدون تارگت</Badge>}
                      {row.targetSource === "default" && <Badge tone="slate">پیش‌فرض</Badge>}
                    </div>
                  </td>
                  <td className="px-2 py-2 font-num text-rose-500">{row.zeroRatedSales > 0 ? formatToman(row.zeroRatedSales, true) : "—"}</td>
                  <td className="px-2 py-2 font-num text-amber-700">{row.bonus > 0 ? formatToman(row.bonus, true) : "—"}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-[10px] text-slate-400">در این ماه فروش تأییدشده‌ای ثبت نشده است.</td></tr>}
            </tbody>
            {board.totals && (
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/70 text-[10px] font-extrabold">
                  <td className="px-2 py-2 text-slate-700">جمع تیم ({toFaDigits(rows.length)})</td>
                  <td className="px-2 py-2 font-num text-slate-800">{formatToman(board.totals.sales, true)}</td>
                  <td className="px-2 py-2 font-num text-emerald-700">{formatToman(board.totals.commission, true)}</td>
                  <td className="px-2 py-2 font-num text-slate-600">{toFaDigits(board.ratePct ?? 0)}٪</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>
    </div>
  );
}
