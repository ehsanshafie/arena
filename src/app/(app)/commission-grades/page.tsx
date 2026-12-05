"use client";
// ─── «گرید کالا» — صفحهٔ اختصاصی تعیین نرخ پورسانت ───
// The grade editor used to live only inside a tab of /commissions, so a manager looking for
// «گرید کالا» had to already know that. It now has its own address and its own sidebar entry.
//
// This page answers the three questions directly, each with a one-click scope:
//   «نرخ این کالا؟»  → گرید کالا (scope=product)
//   «نرخ این دسته؟»   → گرید دسته‌بندی (scope=category)
//   «نرخ این برند؟»   → گرید برند (scope=brand)
// Deep links into a scope editor use the same page: /commission-grades#گرید-برند, and the
// /commissions tab links here so there is exactly one place that owns the rules.
import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgePercent, Boxes, Layers, Tags, Target } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Card, Skeleton, useToast } from "@/components/ui";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { CommissionGradeManager, type CompensationRow, type PolicyOptions } from "@/components/commissions/CommissionGradeManager";
import { COMMISSION_SCOPE_LABELS } from "@/lib/commissions";
import { toFaDigits } from "@/lib/format";
import type { CommissionGrade } from "@/lib/types";

type PolicyPayload = { grades: CommissionGrade[]; compensation: CompensationRow[]; options: PolicyOptions; maxRatePct: number };

const GLOSSARY = [
  {
    icon: Boxes, title: "گرید کالا", text: "تک‌ترین سطح: نرخ یک کالای مشخص، حتی اگر دسته یا برندش نرخ دیگری داشته باشد. همیشه برنده است.",
  },
  {
    icon: Tags, title: "گرید برند", text: "همهٔ کالاهای یک برند در همهٔ دسته‌ها؛ مگر برای کالایی که گرید اختصاصیِ خودش را داشته باشد.",
  },
  {
    icon: Layers, title: "گرید دسته‌بندی", text: "کل یک دسته (مثلاً آسانسور یا سیم و کابل). پایین‌ترین سطح از سه سطح تعیین نرخ.",
  },
  {
    icon: Target, title: "نرخ پایه", text: "اگر هیچ گرید فعالی برای کالا نبود، این درصد به ویزیتور پرداخت می‌شود.",
  },
];

export function CommissionGradesPage() {
  const access = useAccess();
  const toast = useToast();
  const canEdit = access.canEdit("commissions");

  const policyQuery = useQuery({
    queryKey: ["commission-policy"],
    queryFn: () => api.get<PolicyPayload>("/commissions/policy").then(response => response.data),
  });

  const summary = useMemo(() => {
    const grades = policyQuery.data?.grades ?? [];
    return {
      total: grades.length,
      active: grades.filter(grade => grade.active).length,
      zero: grades.filter(grade => grade.ratePct === 0).length,
      byScope: (["product", "brand", "category"] as const).map(scope => ({
        scope, count: grades.filter(grade => grade.scope === scope).length,
      })),
    };
  }, [policyQuery.data]);

  if (policyQuery.isLoading) return <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>;
  if (policyQuery.error || !policyQuery.data) {
    return (
      <Card className="p-4 text-center text-[11px] text-rose-700">
        گریدهای پورسانت بارگذاری نشد.
        <button type="button" onClick={() => { policyQuery.refetch(); toast("در حال تلاش دوباره…"); }} className="mr-2 font-bold underline">تلاش دوباره</button>
      </Card>
    );
  }

  const { grades, options, compensation } = policyQuery.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-base font-extrabold text-slate-800">
            <BadgePercent size={18} className="text-brand-700" />گرید کالا
          </h1>
          <p className="mt-0.5 text-[10.5px] leading-5 text-slate-500">
            نرخ پورسانت را برای <b>یک کالا</b>، <b>یک برند</b> یا <b>یک دسته‌بندی</b> تعیین کنید. برای هر کالا، دقیق‌ترین گرید فعال اعمال می‌شود: کالا ← برند ← دسته‌بندی ← نرخ پایه.
          </p>
        </div>
        <Link href="/commissions" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50">
          داشبورد تارگت و پورسانت<ArrowRight size={12} className="rotate-180" />
        </Link>
      </div>

      <ReadOnlyNotice feature="commissions" />

      {/* ── the three scopes, at a glance ── */}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {GLOSSARY.map(item => (
          <Card key={item.title} className="p-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-800"><item.icon size={13} className="text-brand-700" />{item.title}</p>
            <p className="mt-1 text-[9.5px] leading-4 text-slate-500">{item.text}</p>
            {item.title !== "نرخ پایه" && (
              <p className="mt-1 font-num text-[9.5px] font-bold text-slate-400">
                {toFaDigits(summary.byScope.find(entry => COMMISSION_SCOPE_LABELS[entry.scope] === item.title)?.count ?? 0)} گرید ثبت‌شده
              </p>
            )}
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
        <Badge tone="sky">{toFaDigits(summary.total)} گرید</Badge>
        <Badge tone="green">{toFaDigits(summary.active)} فعال</Badge>
        {summary.zero > 0 && <Badge tone="rose">{toFaDigits(summary.zero)} با نرخ صفر</Badge>}
        <span className="text-slate-400">نرخ پایهٔ ویزیتورها از پایین همین صفحه قابل تنظیم است.</span>
      </div>

      <CommissionGradeManager
        grades={grades}
        options={options}
        compensation={compensation}
        canEdit={canEdit}
        targetLabelOf={grade => grade.scope === "product"
          ? options.products.find(product => product.id === grade.target)?.name ?? grade.target
          : grade.target}
      />
    </div>
  );
}

/** Suspense keeps the route ready for query-param deep links added later. */
export default function Page() {
  return (
    <Suspense fallback={<div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>}>
      <CommissionGradesPage />
    </Suspense>
  );
}
