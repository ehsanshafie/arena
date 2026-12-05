"use client";
// ─── «پورسانت، تارگت و طرح فروش» ───
// Four tabs, one mental model:
//   داشبورد من   → progress of the focused visitor: target, commission, shops, plan
//   تارگت و طرح  → assign month targets for visitors and shops (admin)
//   گریدبندی     → the commission rules per product / brand / category (admin)
//   جدول تیم     → who earns what, chart + list
// Visitors only ever see their own numbers (server enforces it); managers see everyone.
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgePercent, Users } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Card, Select, Spinner, Tabs } from "@/components/ui";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { currentPeriodKey, periodLabel, shiftPeriod, COMMISSION_SCOPE_LABELS } from "@/lib/commissions";
import { toFaDigits, formatToman } from "@/lib/format";
import type { CommissionGrade, Customer } from "@/lib/types";
import { CommissionGradeManager, type CompensationRow, type PolicyOptions } from "@/components/commissions/CommissionGradeManager";
import { TargetsManager, type CustomerOption, type TargetsPayload } from "@/components/commissions/TargetsManager";
import { CommissionBoard } from "@/components/commissions/CommissionBoard";
import { CommissionDashboard, type DashboardPayload } from "@/components/commissions/CommissionDashboard";
import { TargetRing } from "@/components/commissions/CommissionCharts";

type TabKey = "dashboard" | "targets" | "grades" | "board";

export default function CommissionsPage() {
  const access = useAccess();
  const canEdit = access.canEdit("commissions");
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [period, setPeriod] = useState(() => currentPeriodKey());
  const [visit, setVisit] = useState<string>("");

  const dashboardQuery = useQuery({
    queryKey: ["commission-dashboard", period, visit],
    queryFn: () => api.get<DashboardPayload>("/commissions/dashboard", { period, visitorId: visit || undefined }).then(response => response.data),
  });
  const policyQuery = useQuery({
    queryKey: ["commission-policy"],
    queryFn: () => api.get<{ grades: CommissionGrade[]; compensation: CompensationRow[]; options: PolicyOptions; maxRatePct: number }>("/commissions/policy").then(response => response.data),
    enabled: tab === "grades",
  });
  const targetsQuery = useQuery({
    queryKey: ["commission-targets", period],
    queryFn: () => api.get<TargetsPayload>("/commissions/targets", { period }).then(response => response.data),
    enabled: tab === "targets",
  });
  const customersQuery = useQuery({
    queryKey: ["customers", "commission-options"],
    queryFn: () => api.get<Customer[]>("/customers", { per_page: 400 }).then(response => response.data),
    enabled: tab === "targets",
    staleTime: 120_000,
  });

  const dashboard = dashboardQuery.data;
  const focusId = dashboard?.focusVisitorId ?? "";
  const isVisitor = dashboard?.role === "visitor";

  const customers: CustomerOption[] = useMemo(() =>
    (customersQuery.data ?? []).map(customer => ({ id: customer.id, name: customer.name, assignedVisitorId: customer.assignedVisitorId ?? null })),
  [customersQuery.data]);

  const targetLabelOf = (grade: CommissionGrade) => {
    if (grade.scope === "product") return policyQuery.data?.options.products.find(product => product.id === grade.target)?.name ?? grade.target;
    return grade.target;
  };

  // Shortcut months, always including the selected one (an editor may jump further back).
  const periodOptions = useMemo(() => {
    const recent = [0, -1, -2, -3].map(offset => {
      const key = shiftPeriod(currentPeriodKey(), offset);
      return { key, label: periodLabel(key) };
    });
    return recent.some(option => option.key === period) ? recent : [{ key: period, label: periodLabel(period) }, ...recent];
  }, [period]);

  const gradeSummary = useMemo(() => {
    const grades = policyQuery.data?.grades ?? [];
    return {
      total: grades.length,
      zero: grades.filter(grade => grade.ratePct === 0).length,
      byScope: (["product", "brand", "category"] as const).map(scope => ({ scope, count: grades.filter(grade => grade.scope === scope).length })),
    };
  }, [policyQuery.data]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-800"><BadgePercent size={16} className="text-brand-700" /> پورسانت، تارگت و طرح فروش</h1>
          <p className="mt-0.5 text-[10px] leading-5 text-slate-500">
            گریدبندی کالاها، تارگت ماهانهٔ ویزیتور و مغازه، و پیشرفت واقعی فروش — همه در یک صفحه.
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <Select value={periodOptions.some(option => option.key === period) ? period : "custom"} onChange={event => {
            if (event.target.value !== "custom") { setPeriod(event.target.value); setVisit(""); }
          }} className="min-w-0 flex-1 basis-[7.5rem] sm:w-32 sm:flex-none" aria-label="ماه">
            {!periodOptions.some(option => option.key === period) && <option value="custom">{periodLabel(period)}</option>}
            {periodOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
          </Select>
          {dashboard && dashboard.visitors.length > 1 && (
            <Select value={focusId} onChange={event => setVisit(event.target.value)} className="min-w-0 flex-1 basis-[9rem] sm:w-40 sm:flex-none" aria-label="ویزیتور">
              {dashboard.visitors.map(visitor => <option key={visitor.id} value={visitor.id}>{visitor.name}</option>)}
            </Select>
          )}
        </div>
      </div>

      <ReadOnlyNotice feature="commissions" />

      <Tabs
        active={tab} onChange={key => setTab(key as TabKey)}
        tabs={[
          { key: "dashboard", label: "داشبورد و پیشرفت" },
          { key: "targets", label: "تارگت و طرح" },
          ...(canEdit ? [{ key: "grades", label: "گریدبندی و نرخ‌ها" }] : []),
          ...(isVisitor ? [] : [{ key: "board", label: "جدول تیم" }]),
        ]}
      />

      {tab === "dashboard" && (dashboardQuery.isLoading || !dashboard ? <Loading /> : <CommissionDashboard data={dashboard} />)}

      {tab === "targets" && (targetsQuery.isLoading || !targetsQuery.data
        ? <Loading />
        : <TargetsManager data={targetsQuery.data} customers={customers} canEdit={canEdit} period={period} onPeriodChange={setPeriod} />)}

      {tab === "grades" && (policyQuery.isLoading || !policyQuery.data
        ? <Loading />
        : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              <Card className="flex items-center gap-2 py-2.5">
                <TargetRing achievedPct={null} size={54} />
                <div>
                  <div className="text-[9px] text-slate-400">تعداد گریدها</div>
                  <div className="font-num text-[13px] font-extrabold text-slate-800">{toFaDigits(gradeSummary.total)}</div>
                </div>
              </Card>
              <Card className="py-2.5">
                <div className="text-[9px] text-slate-400">گریدهای با پورسانت صفر</div>
                <div className="font-num text-[13px] font-extrabold text-rose-600">{toFaDigits(gradeSummary.zero)}</div>
                <p className="text-[8.5px] text-slate-400">در تارگت حساب می‌شوند، پورسانت ندارند</p>
              </Card>
              {gradeSummary.byScope.map(row => (
                <Card key={row.scope} className="py-2.5">
                  <div className="text-[9px] text-slate-400">گریدهای {COMMISSION_SCOPE_LABELS[row.scope]}</div>
                  <div className="font-num text-[13px] font-extrabold text-slate-800">{toFaDigits(row.count)}</div>
                </Card>
              ))}
            </div>
            {/* The rules themselves live on their own page so they can be linked and found. */}
            <Card className="flex flex-wrap items-center justify-between gap-2 p-3">
              <p className="text-[10.5px] leading-5 text-slate-600">
                تعیین و ویرایش نرخ‌ها در صفحهٔ اختصاصی <b>«گرید کالا»</b> انجام می‌شود؛ همان‌جا هم می‌توانید گرید یک کالا، برند یا دستهٔ مشخص را بسازید.
              </p>
              <Link href="/commission-grades" className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand-700 px-3 text-[10.5px] font-bold text-white hover:bg-brand-800">
                رفتن به گرید کالا
              </Link>
            </Card>
            <CommissionGradeManager
              grades={policyQuery.data.grades} options={policyQuery.data.options}
              compensation={policyQuery.data.compensation} canEdit={canEdit} targetLabelOf={targetLabelOf}
            />
          </div>
        ))}

      {tab === "board" && (dashboardQuery.isLoading || !dashboard ? <Loading /> : (
        <div className="space-y-3">
          <Card className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="flex items-center gap-2 text-[10px] text-slate-500">
              <Users size={13} className="text-brand-700" />
              <span>جمع پورسانت تیم در {dashboard.periodLabel}:
                <b className="mr-1 font-num text-emerald-700">{formatToman(dashboard.board.totals?.commission ?? 0)}</b>
              </span>
            </div>
            <span className="text-[9px] text-slate-400">
              {toFaDigits(dashboard.meta.visitorsWithTarget)} از {toFaDigits(dashboard.meta.visitorsTotal)} ویزیتور تارگت دارند
            </span>
          </Card>
          <CommissionBoard board={dashboard.board} canSeeAll onFocus={id => { setVisit(id); setTab("dashboard"); }} />
        </div>
      ))}
    </div>
  );
}

const Loading = () => <div className="grid place-content-center rounded-2xl border border-slate-200 bg-white py-16"><Spinner label="در حال محاسبهٔ پورسانت…" /></div>;
