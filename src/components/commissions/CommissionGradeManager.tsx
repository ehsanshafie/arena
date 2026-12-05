"use client";
// ─── Commission grade manager («گریدبندی کالا») ───
// Everything a manager needs in one screen: the ordered rule list, the visitor base rates,
// and a form that explains the effect of every field before saving. The list is grouped by
// specificity so the resolution order (کالا → برند → دسته) is visible, not just documented.
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, CircleSlash, Info, Pencil, Plus, Trash2, Users } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, CardHeader, Input, Label, Modal, Select, Spinner, Textarea, useToast } from "@/components/ui";
import { cn, formatToman, toFaDigits } from "@/lib/format";
import { COMMISSION_SCOPE_LABELS, MAX_RATE_PCT } from "@/lib/commissions";
import type { CommissionGrade, CommissionScope } from "@/lib/types";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";

export interface PolicyOptions {
  products: Array<{ id: string; name: string; category: string; brand: string; sku: string }>;
  categories: string[];
  brands: string[];
  visitors: Array<{ id: string; name: string; initials: string; avatarColor: string }>;
}
export interface CompensationRow {
  visitorId: string; visitorName: string; initials: string; avatarColor: string;
  baseRatePct: number; monthlyTargetAmount: number | null;
  bonusTiers: Array<{ minAchievedPct: number; bonusAmount: number; label: string }>;
  active: boolean; note: string;
}

const SCOPE_ORDER: CommissionScope[] = ["product", "brand", "category"];
const SCOPE_HINT: Record<CommissionScope, string> = {
  product: "دقیق‌ترین سطح — فقط همان کالا",
  brand: "همهٔ کالاهای یک برند، در هر دسته‌ای",
  category: "کل یک دسته‌بندی کالا",
};
const NUM = "font-num";

interface GradeDraft {
  id?: string; scope: CommissionScope; target: string; ratePct: string; priority: string;
  visitorIds: string[]; startsAt: string; endsAt: string; active: boolean; note: string;
}
const emptyDraft: GradeDraft = {
  scope: "category", target: "", ratePct: "5", priority: "10", visitorIds: [],
  startsAt: "", endsAt: "", active: true, note: "",
};

const toDateInput = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "");

export function CommissionGradeManager({
  grades, options, compensation, canEdit, targetLabelOf,
}: {
  grades: CommissionGrade[]; options: PolicyOptions; compensation: CompensationRow[]; canEdit: boolean;
  targetLabelOf: (grade: CommissionGrade) => string;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<GradeDraft>(emptyDraft);
  const [filter, setFilter] = useState<"all" | CommissionScope>("all");
  const [confirmDelete, setConfirmDelete] = useState<CommissionGrade | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["commission-policy"] });
    qc.invalidateQueries({ queryKey: ["commission-dashboard"] });
    qc.invalidateQueries({ queryKey: ["commission-targets"] });
    qc.invalidateQueries({ queryKey: ["visitor-dashboard"] });
  };

  const saveGrade = useMutation({
    mutationFn: (payload: GradeDraft) => api.post("/commissions/policy", {
      action: "saveGrade",
      grade: {
        id: payload.id,
        scope: payload.scope,
        target: payload.target,
        ratePct: Number(payload.ratePct),
        priority: Number(payload.priority),
        visitorIds: payload.visitorIds,
        startsAt: payload.startsAt ? payload.startsAt : null,
        endsAt: payload.endsAt ? payload.endsAt : null,
        active: payload.active,
        note: payload.note,
      },
    }),
    onSuccess: () => { toast("گرید ذخیره شد و از همین لحظه روی محاسبهٔ پورسانت اثر می‌گذارد", "success"); setOpen(false); invalidate(); },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const deleteGrade = useMutation({
    mutationFn: (id: string) => api.post("/commissions/policy", { action: "deleteGrade", id }),
    onSuccess: () => { toast("گرید حذف شد", "success"); setConfirmDelete(null); invalidate(); },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const saveComp = useMutation({
    mutationFn: (row: { visitorId: string; baseRatePct: number }) =>
      api.post("/commissions/policy", { action: "saveCompensation", compensation: { visitorId: row.visitorId, baseRatePct: row.baseRatePct } }),
    onSuccess: () => { toast("نرخ پایهٔ ویزیتور ذخیره شد", "success"); invalidate(); },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const grouped = useMemo(() => SCOPE_ORDER.map(scope => ({
    scope,
    rows: grades
      .filter(grade => grade.scope === scope)
      .filter(() => filter === "all" || filter === scope)
      .sort((a, b) => Number(b.active) - Number(a.active) || b.priority - a.priority || b.ratePct - a.ratePct),
  })).filter(group => group.rows.length > 0), [grades, filter]);

  const openNew = (scope: CommissionScope = "category") => { setDraft({ ...emptyDraft, scope }); setOpen(true); };
  const openEdit = (grade: CommissionGrade) => {
    setDraft({
      id: grade.id, scope: grade.scope, target: grade.target, ratePct: String(grade.ratePct), priority: String(grade.priority),
      visitorIds: grade.visitorIds ?? [], startsAt: toDateInput(grade.startsAt), endsAt: toDateInput(grade.endsAt),
      active: grade.active, note: grade.note ?? "",
    });
    setOpen(true);
  };

  const targetChoices = draft.scope === "product"
    ? options.products.map(product => ({ value: product.id, label: `${product.name} — ${product.category} / ${product.brand}` }))
    : draft.scope === "brand"
      ? options.brands.map(brand => ({ value: brand, label: brand }))
      : options.categories.map(category => ({ value: category, label: category }));

  const draftValid = draft.target !== "" && Number(draft.ratePct) >= 0 && Number(draft.ratePct) <= MAX_RATE_PCT;
  const rateNumber = Number(draft.ratePct);

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="گریدبندی پورسانت کالاها" icon={BadgePercent}
          subtitle="پورسانت هر کالا بر اساس دقیق‌ترین گرید فعال محاسبه می‌شود: کالا ← برند ← دسته‌بندی. اگر هیچ گریدی نبود، نرخ پایهٔ ویزیتور اعمال می‌شود."
          action={canEdit ? <Button size="sm" onClick={() => openNew("category")}><Plus size={13} /> گرید جدید</Button> : undefined}
        />
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {([["all", "همه"], ...SCOPE_ORDER.map(scope => [scope, COMMISSION_SCOPE_LABELS[scope]] as const)] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key as "all" | CommissionScope)}
              className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold transition",
                filter === key ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300")}>
              {label}
              <span className={cn("mr-1 text-[9px] text-slate-400", NUM)}>
                {toFaDigits(key === "all" ? grades.length : grades.filter(grade => grade.scope === key).length)}
              </span>
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {grouped.map(group => (
            <section key={group.scope}>
              <div className="mb-1.5 flex items-center gap-2">
                <span className="text-[10px] font-extrabold text-slate-600">{COMMISSION_SCOPE_LABELS[group.scope]}</span>
                <span className="text-[9px] text-slate-400">{SCOPE_HINT[group.scope]}</span>
                {canEdit && (
                  <button type="button" onClick={() => openNew(group.scope)} className="mr-auto flex items-center gap-0.5 text-[9px] font-bold text-brand-700 hover:underline">
                    <Plus size={10} /> افزودن
                  </button>
                )}
              </div>
              <ul className="space-y-1.5">
                {group.rows.map(grade => (
                  <li key={grade.id} className={cn("rounded-xl border p-2.5", grade.active ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50/60")}>
                    <div className="flex items-start gap-2">
                      <span className={cn("grid h-8 w-12 shrink-0 place-content-center rounded-lg text-[11px] font-extrabold", NUM,
                        grade.ratePct === 0 ? "bg-rose-50 text-rose-600" : grade.ratePct >= 7 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
                        {toFaDigits(grade.ratePct)}٪
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[11px] font-extrabold text-slate-800">{targetLabelOf(grade)}</span>
                          {grade.ratePct === 0 && <Badge tone="rose"><CircleSlash size={9} className="ml-1 inline" />بدون پورسانت</Badge>}
                          {!grade.active && <Badge tone="slate">غیرفعال</Badge>}
                          {grade.visitorIds?.length > 0 && (
                            <Badge tone="violet" title={grade.visitorIds.map(id => options.visitors.find(visitor => visitor.id === id)?.name ?? id).join("، ")}>
                              <Users size={9} className="ml-1 inline" />{toFaDigits(grade.visitorIds.length)} ویزیتور
                            </Badge>
                          )}
                          {grade.priority >= 50 && <Badge tone="amber">اولویت {toFaDigits(grade.priority)}</Badge>}
                        </div>
                        {grade.note && <p className="mt-1 text-[9.5px] leading-5 text-slate-500">{grade.note}</p>}
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[8.5px] text-slate-400">
                          <span>اولویت {toFaDigits(grade.priority)}</span>
                          {(grade.startsAt || grade.endsAt) && (
                            <span>بازهٔ اعتبار: {grade.startsAt ? toFaDigits(grade.startsAt.slice(0, 10)) : "…"} تا {grade.endsAt ? toFaDigits(grade.endsAt.slice(0, 10)) : "…"}</span>
                          )}
                        </div>
                      </div>
                      {canEdit && (
                        <div className="flex shrink-0 gap-1">
                          <button type="button" aria-label="ویرایش گرید" onClick={() => openEdit(grade)} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"><Pencil size={12} /></button>
                          <button type="button" aria-label="حذف گرید" onClick={() => setConfirmDelete(grade)} className="rounded-lg border border-rose-200 p-1.5 text-rose-500 hover:bg-rose-50"><Trash2 size={12} /></button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {grouped.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-[10px] text-slate-400">گریدی با این فیلتر ثبت نشده است.</p>}
        </div>
        <p className="mt-3 flex items-start gap-1 text-[9px] leading-5 text-slate-400">
          <Info size={10} className="mt-1 shrink-0" />
          گرید با نرخ صفر یعنی «فروش این کالا در تارگت ماه حساب می‌شود، ولی پورسانتی به ویزیتور تعلق نمی‌گیرد». برای محدود کردن یک گرید به چند ویزیتور خاص، آن‌ها را در فرم انتخاب کنید.
        </p>
      </Card>

      <Card>
        <CardHeader title="نرخ پایهٔ ویزیتورها" icon={Users} subtitle="اگر کالایی هیچ گرید فعالی نداشته باشد، این درصد پرداخت می‌شود. تارگت پیش‌فرض هم وقتی استفاده می‌شود که برای آن ماه تارگت مشخصی تعیین نشده باشد." />
        <div className="space-y-1.5">
          {compensation.map(row => (
            <CompensationRowEditor key={row.visitorId} row={row} canEdit={canEdit} saving={saveComp.isPending && saveComp.variables?.visitorId === row.visitorId} onSave={row2 => saveComp.mutate(row2)} />
          ))}
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={draft.id ? "ویرایش گرید پورسانت" : "گرید پورسانت جدید"}
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>انصراف</Button>
          <Button disabled={!canEdit || !draftValid || saveGrade.isPending} onClick={() => saveGrade.mutate(draft)}>
            {saveGrade.isPending ? "در حال ذخیره…" : "ذخیرهٔ گرید"}
          </Button>
        </>}>
        <div className="space-y-3">
          <div>
            <span className="mb-1 block text-[11px] font-bold text-slate-700">محدودهٔ گرید</span>
            {/* A radio group, not three anonymous buttons: keyboard users and screen readers
                must be able to tell which scope is active (this form sets payroll rates). */}
            <div role="radiogroup" aria-label="محدودهٔ گرید" className="mt-1 grid grid-cols-3 gap-1.5">
              {SCOPE_ORDER.map(scope => (
                <button key={scope} type="button" role="radio" aria-checked={draft.scope === scope}
                  onClick={() => setDraft(current => ({ ...current, scope, target: "" }))}
                  className={cn("rounded-xl border px-2 py-2 text-[10px] font-bold transition", draft.scope === scope ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-500 hover:border-slate-300")}>
                  {COMMISSION_SCOPE_LABELS[scope]}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[9px] text-slate-400">{SCOPE_HINT[draft.scope]}</p>
          </div>
          <div>
            <label htmlFor="grade-target" className="mb-1 block text-[11px] font-bold text-slate-700">
              {draft.scope === "product" ? "کالا" : draft.scope === "brand" ? "برند" : "دسته‌بندی"}
            </label>
            <Select id="grade-target" value={draft.target} onChange={event => setDraft(current => ({ ...current, target: event.target.value }))}>
              <option value="">— انتخاب کنید —</option>
              {targetChoices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="grade-rate" className="mb-1 block text-[11px] font-bold text-slate-700">درصد پورسانت</label>
              <Input id="grade-rate" type="number" min={0} max={MAX_RATE_PCT} step={0.5} value={draft.ratePct}
                onChange={event => setDraft(current => ({ ...current, ratePct: event.target.value }))} />
            </div>
            <div>
              <label htmlFor="grade-priority" className="mb-1 block text-[11px] font-bold text-slate-700">اولویت (۰ تا ۱۰۰)</label>
              <Input id="grade-priority" type="number" min={0} max={100} value={draft.priority}
                onChange={event => setDraft(current => ({ ...current, priority: event.target.value }))} />
            </div>
          </div>
          <div className={cn("rounded-xl px-2.5 py-2 text-[10px] leading-5", rateNumber === 0 ? "bg-rose-50 text-rose-700" : "bg-brand-50 text-brand-800")}>
            {rateNumber === 0
              ? "با نرخ صفر، فروش این محدوده در تارگت ویزیتور شمرده می‌شود ولی هیچ پورسانتی پرداخت نمی‌شود."
              : `ویتیتور برای هر فروش این محدوده ${toFaDigits(rateNumber)}٪ از مبلغ خالص (پس از تخفیف) را به‌عنوان پورسانت می‌گیرد.`}
          </div>
          <div>
            <Label>محدود به ویزیتورهای خاص (اختیاری)</Label>
            <div className="mt-1 flex flex-wrap gap-1">
              {options.visitors.map(visitor => {
                const selected = draft.visitorIds.includes(visitor.id);
                return (
                  <button key={visitor.id} type="button"
                    onClick={() => setDraft(current => ({ ...current, visitorIds: selected ? current.visitorIds.filter(id => id !== visitor.id) : [...current.visitorIds, visitor.id] }))}
                    className={cn("rounded-full border px-2 py-0.5 text-[9.5px] font-bold", selected ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-500")}>
                    {visitor.name}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[9px] text-slate-400">اگر هیچ ویزیتوری انتخاب نشود، گرید برای همه اعمال می‌شود.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <JalaliDatePicker label="شروع اعتبار (اختیاری)" value={draft.startsAt} onChange={startsAt => setDraft(current => ({ ...current, startsAt }))} />
            <JalaliDatePicker label="پایان اعتبار (اختیاری)" value={draft.endsAt} onChange={endsAt => setDraft(current => ({ ...current, endsAt }))} />
          </div>
          <div>
            <label htmlFor="grade-note" className="mb-1 block text-[11px] font-bold text-slate-700">توضیح برای تیم فروش</label>
            <Textarea id="grade-note" rows={2} value={draft.note} onChange={event => setDraft(current => ({ ...current, note: event.target.value }))}
              placeholder="مثلاً: کمپین رشد این برند تا پایان فصل…" />
          </div>
          <label className="flex items-center gap-2 text-[10px] font-bold text-slate-600">
            <input type="checkbox" checked={draft.active} onChange={event => setDraft(current => ({ ...current, active: event.target.checked }))} />
            گرید فعال باشد
          </label>
          {!draftValid && <p className="text-[9px] font-bold text-rose-600">یک مورد را انتخاب کنید و درصد را بین ۰ تا {toFaDigits(MAX_RATE_PCT)} بگذارید.</p>}
        </div>
      </Modal>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="حذف گرید پورسانت"
        footer={<>
          <Button variant="ghost" onClick={() => setConfirmDelete(null)}>انصراف</Button>
          <Button variant="danger" disabled={deleteGrade.isPending} onClick={() => confirmDelete && deleteGrade.mutate(confirmDelete.id)}>حذف</Button>
        </>}>
        <p className="text-[11px] leading-6 text-slate-600">
          گرید «{confirmDelete ? targetLabelOf(confirmDelete) : ""}» حذف شود؟ محاسبهٔ ماه‌های بعد از همان سطح بالاتر (یا نرخ پایه) استفاده می‌کند.
        </p>
      </Modal>
    </div>
  );
}

function CompensationRowEditor({ row, canEdit, saving, onSave }: {
  row: CompensationRow; canEdit: boolean; saving: boolean; onSave: (payload: { visitorId: string; baseRatePct: number }) => void;
}) {
  const [value, setValue] = useState(String(row.baseRatePct));
  const dirty = Number(value) !== row.baseRatePct && value !== "";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-2">
      <span className="grid h-7 w-7 shrink-0 place-content-center rounded-full text-[9px] font-extrabold text-white" style={{ backgroundColor: row.avatarColor }}>{row.initials}</span>
      <span className="min-w-0 flex-1 truncate text-[10.5px] font-bold text-slate-700">{row.visitorName}</span>
      <span className="hidden text-[9px] text-slate-400 sm:inline">
        پاداش: {row.bonusTiers.map(tier => `${toFaDigits(tier.minAchievedPct)}٪→${formatToman(tier.bonusAmount, true)}`).join(" · ")}
      </span>
      <span className="text-[9px] text-slate-400">نرخ پایه</span>
      <Input type="number" min={0} max={MAX_RATE_PCT} step={0.5} value={value} disabled={!canEdit}
        onChange={event => setValue(event.target.value)} className="w-16 text-center" aria-label={`نرخ پایه ${row.visitorName}`} />
      <span className="text-[10px] font-bold text-slate-500">٪</span>
      <Button size="sm" variant={dirty ? "primary" : "ghost"} disabled={!canEdit || !dirty || saving}
        onClick={() => onSave({ visitorId: row.visitorId, baseRatePct: Number(value) })}>
        {saving ? <Spinner /> : "ذخیره"}
      </Button>
    </div>
  );
}
