"use client";
// ─── «سبد برند و کالا» — unlimited, one-tap entry ─────────────────────────────
// The visitor records what the shop actually sells: brand → goods → how much per month.
// Design rules that keep it fast and never confusing:
//  • one row = one brand + one good; adding a row is a single tap, no page reload
//  • a "quick add" row stays open at the top, so 5 brands = 5 short interactions
//  • brand and product are comboboxes that suggest first and create second (no duplicates)
//  • rows are grouped by brand when read, flat when edited (less cognitive load)
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { BarChart3, Layers, Loader2, Pencil, Plus, Save, Store, Trash2, X } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, useToast } from "@/components/ui";
import { CatalogCombobox } from "@/components/customers/CatalogCombobox";
import { cn, formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { groupMarketLines, normalizeName } from "@/lib/catalog";
import type { CatalogEntity, CustomerMarketLine } from "@/lib/types";

interface DraftLine {
  key: string;
  brandId: string | null;
  brandName: string;
  productId: string | null;
  productName: string;
  variant: string;
  monthlyQty: string;
  price: string;
  presence: number;
  note: string;
}

const toDraft = (line: CustomerMarketLine): DraftLine => ({
  key: line.id,
  brandId: line.brandId,
  brandName: line.brandName,
  productId: line.productId,
  productName: line.productName,
  variant: line.variant ?? "",
  monthlyQty: line.monthlyQty != null ? String(line.monthlyQty) : "",
  price: line.price != null ? String(line.price) : "",
  presence: line.presence ?? 0,
  note: line.note ?? "",
});

const emptyDraft = (brand?: CatalogEntity | null): DraftLine => ({
  key: `draft-${Math.random().toString(36).slice(2, 9)}`,
  brandId: brand?.id ?? null,
  brandName: brand?.name ?? "",
  productId: null, productName: "", variant: "", monthlyQty: "", price: "", presence: 0, note: "",
});

const PRESENCE_LABELS = ["—", "کم", "متوسط", "خوب", "پر", "خیلی پر"];

export function MarketBasketCard({
  customerId, lines, updatedAt, updatedBy, canEdit, compact = false,
}: {
  customerId: string;
  lines: CustomerMarketLine[];
  updatedAt?: string | null;
  updatedBy?: string | null;
  canEdit: boolean;
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<DraftLine[]>([]);
  const [quickBrand, setQuickBrand] = useState<CatalogEntity | null>(null);
  const [quickProduct, setQuickProduct] = useState<CatalogEntity | null>(null);
  const [quickQty, setQuickQty] = useState("");

  const groups = useMemo(() => groupMarketLines(lines), [lines]);
  const totals = useMemo(() => ({
    brands: new Set(lines.map(line => line.brandId ?? normalizeName(line.brandName))).size,
    products: lines.filter(line => line.productId || line.productName).length,
    monthly: lines.reduce((sum, line) => sum + (line.monthlyQty ?? 0), 0),
  }), [lines]);

  const save = useMutation({
    mutationFn: (payload: { lines: Array<Record<string, unknown>> }) => api.patch(`/customers/${customerId}/market`, payload),
    onSuccess: () => {
      toast("سبد برند و کالای فروشگاه ذخیره شد", "success");
      setEditing(false);
      setDrafts([]);
      qc.invalidateQueries({ queryKey: ["customer", customerId] });
      qc.invalidateQueries({ queryKey: ["market-report"] });
      router.refresh();
    },
    onError: error => toast(error instanceof Error ? error.message : "ذخیره سبد ناموفق بود", "error"),
  });

  const quickAdd = useMutation({
    mutationFn: () => api.patch(`/customers/${customerId}/market`, {
      addLine: {
        brandId: quickBrand?.id ?? null,
        brandName: quickBrand?.name ?? "",
        productId: quickProduct?.id ?? null,
        productName: quickProduct?.name ?? "",
        monthlyQty: quickQty.trim() === "" ? null : Number(quickQty),
      },
    }),
    onSuccess: () => {
      toast("ردیف به سبد اضافه شد", "success");
      setQuickProduct(null); setQuickQty("");
      qc.invalidateQueries({ queryKey: ["customer", customerId] });
      qc.invalidateQueries({ queryKey: ["market-report"] });
      router.refresh();
    },
    onError: error => toast(error instanceof Error ? error.message : "افزودن ردیف ناموفق بود", "error"),
  });

  const startEditing = () => { setDrafts(lines.map(toDraft)); setEditing(true); };
  const patchDraft = (key: string, patch: Partial<DraftLine>) =>
    setDrafts(current => current.map(draft => draft.key === key ? { ...draft, ...patch } : draft));
  const removeDraft = (key: string) => setDrafts(current => current.filter(draft => draft.key !== key));
  const duplicate = (draft: DraftLine) => setDrafts(current => {
    const index = current.findIndex(row => row.key === draft.key);
    const copy = { ...draft, key: `draft-${Math.random().toString(36).slice(2, 9)}`, productId: null, productName: "", variant: "", monthlyQty: "" };
    return [...current.slice(0, index + 1), copy, ...current.slice(index + 1)];
  });

  const payload = () => drafts
    .filter(draft => (draft.brandId || draft.brandName.trim()) && draft.productName.trim().length >= 0)
    .map(draft => ({
      id: draft.key.startsWith("draft-") ? undefined : draft.key,
      brandId: draft.brandId,
      brandName: draft.brandName.trim(),
      productId: draft.productId,
      productName: draft.productName.trim(),
      variant: draft.variant.trim() || null,
      monthlyQty: draft.monthlyQty.trim() === "" ? null : Number(draft.monthlyQty),
      price: draft.price.trim() === "" ? null : Number(draft.price),
      presence: draft.presence || null,
      note: draft.note.trim(),
    }));

  if (!lines.length && !editing) {
    return (
      <Card className="p-4">
        <div className="flex items-center gap-2"><Store size={15} className="text-brand-700" /><h3 className="text-[12px] font-extrabold text-slate-700">سبد برند و کالای فروشگاه</h3></div>
        <p className="mt-1 text-[10.5px] leading-6 text-slate-500">
          هنوز برندی برای این فروشگاه ثبت نشده است. با ثبت برندها و کالاهایی که این فروشگاه می‌فروشد — حتی برندهایی که ما نداریم — دید بازار کامل می‌شود.
        </p>
        {canEdit && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={startEditing}><Plus size={13} />ثبت برندها و کالاها</Button>
            <span className="self-center text-[9px] text-slate-400">نام برند را بنویسید؛ مشابه‌ها فوراً پیشنهاد می‌شوند.</span>
          </div>
        )}
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Store size={15} className="text-brand-700" />
          <h3 className="text-[12px] font-extrabold text-slate-700">سبد برند و کالای فروشگاه</h3>
          <Badge tone="slate">{toFaDigits(totals.brands)} برند</Badge>
          <Badge tone="slate">{toFaDigits(totals.products)} کالا</Badge>
          {totals.monthly > 0 && <Badge tone="sky">{toFaDigits(totals.monthly)} عدد/ماه</Badge>}
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => router.push("/reports?tab=market")}><BarChart3 size={12} />گزارش بازار</Button>
          {canEdit && !editing && <Button size="sm" variant="secondary" onClick={startEditing}><Pencil size={12} />ویرایش سبد</Button>}
        </div>
      </div>

      {/* Quick add — the daily path: brand → good → qty, three taps */}
      {canEdit && !editing && (
        <div className="mt-2 rounded-xl border border-brand-100 bg-brand-50/40 p-2">
          <div className="grid gap-1.5 sm:grid-cols-[1.1fr_1.3fr_auto_auto]">
            <CatalogCombobox kind="brand" label="برند" value={quickBrand?.id ?? null} valueLabel={quickBrand?.name}
              onChange={entity => { setQuickBrand(entity); setQuickProduct(null); }} allowCreate />
            <CatalogCombobox kind="product" label="کالا (اختیاری)" value={quickProduct?.id ?? null} valueLabel={quickProduct?.name}
              defaults={{ brand: quickBrand?.name ?? null, category: null }}
              onChange={setQuickProduct} allowCreate
              hint={quickBrand ? undefined : undefined} />
            <div>
              <label htmlFor={`qty-${customerId}`} className="mb-1 block text-xs font-bold text-slate-700">مقدار/ماه</label>
              <input id={`qty-${customerId}`} inputMode="numeric" dir="ltr" value={quickQty}
                onChange={event => setQuickQty(event.target.value.replace(/[^\d]/g, "").slice(0, 7))}
                placeholder="۰"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-center text-xs font-bold font-num text-slate-700 outline-none focus:border-brand-400 sm:h-9" />
            </div>
            <div className="flex items-end">
              <Button size="sm" className="w-full" disabled={(!quickBrand && !quickProduct) || quickAdd.isPending} onClick={() => quickAdd.mutate()}>
                {quickAdd.isPending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}افزودن
              </Button>
            </div>
          </div>
        </div>
      )}

      {editing ? (
        <div className="mt-2 space-y-1.5">
          {drafts.map(draft => (
            <div key={draft.key} className="rounded-xl border border-slate-100 p-2">
              <div className="grid gap-1.5 sm:grid-cols-[1fr_1.2fr_5rem]">
                <CatalogCombobox kind="brand" placeholder="برند" value={draft.brandId} valueLabel={draft.brandName}
                  onChange={entity => patchDraft(draft.key, { brandId: entity?.id ?? null, brandName: entity?.name ?? "", productId: null, productName: "" })} />
                <CatalogCombobox kind="product" placeholder="کالا / سایز (مثلاً لامپ ۱۰ وات)" value={draft.productId} valueLabel={draft.productName}
                  defaults={{ brand: draft.brandName || null }}
                  onChange={entity => patchDraft(draft.key, { productId: entity?.id ?? null, productName: entity?.name ?? "" })} />
                <input inputMode="numeric" dir="ltr" value={draft.monthlyQty} aria-label="مقدار ماهانه"
                  onChange={event => patchDraft(draft.key, { monthlyQty: event.target.value.replace(/[^\d]/g, "").slice(0, 7) })}
                  placeholder="مقدار/ماه"
                  className="h-11 rounded-lg border border-slate-200 px-2 text-center text-xs font-bold font-num outline-none focus:border-brand-400 sm:h-9" />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <input value={draft.variant} onChange={event => patchDraft(draft.key, { variant: event.target.value })}
                  placeholder="سایز/تیپ (اختیاری)" aria-label="سایز یا تیپ"
                  className="h-8 w-32 rounded-lg border border-slate-200 px-2 text-[10.5px] outline-none focus:border-brand-400" />
                <div className="flex items-center gap-0.5" role="group" aria-label="قدرت حضور در قفسه">
                  {[1, 2, 3, 4, 5].map(level => (
                    <button key={level} type="button" aria-pressed={draft.presence === level} title={`حضور در قفسه: ${PRESENCE_LABELS[level]}`}
                      onClick={() => patchDraft(draft.key, { presence: draft.presence === level ? 0 : level })}
                      className={cn("h-6 w-6 rounded text-[9px] font-bold", level <= draft.presence ? "bg-amber-400 text-white" : "bg-slate-100 text-slate-400")}>
                      {toFaDigits(level)}
                    </button>
                  ))}
                </div>
                <input value={draft.note} onChange={event => patchDraft(draft.key, { note: event.target.value })}
                  placeholder="یادداشت (اختیاری)" aria-label="یادداشت ردیف"
                  className="h-8 min-w-24 flex-1 rounded-lg border border-slate-200 px-2 text-[10.5px] outline-none focus:border-brand-400" />
                <button type="button" onClick={() => duplicate(draft)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" title="تکرار ردیف (کالای دیگر همین برند)"><Layers size={13} /></button>
                <button type="button" onClick={() => removeDraft(draft.key)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="حذف ردیف"><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setDrafts(current => [...current, emptyDraft()])}
            className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 py-2 text-[10.5px] font-bold text-brand-700 hover:bg-brand-50">
            <Plus size={13} />افزودن ردیف (نامحدود)
          </button>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setDrafts([]); }}><X size={12} />انصراف</Button>
            <Button size="sm" disabled={save.isPending} onClick={() => save.mutate({ lines: payload() })}>
              {save.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}ذخیرهٔ سبد
            </Button>
          </div>
        </div>
      ) : compact ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {groups.map(group => (
            <span key={group.key} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              {group.brandName}<span className="mr-1 text-[8.5px] font-normal text-slate-400">({toFaDigits(group.lines.length)})</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="mt-2 space-y-1.5">
          {groups.map(group => (
            <div key={group.key} className="rounded-xl border border-slate-100">
              <div className="flex items-center justify-between gap-2 border-b border-slate-50 px-2.5 py-1.5">
                <span className="text-[11px] font-extrabold text-slate-700">{group.brandName}</span>
                <span className="text-[8.5px] text-slate-400">{toFaDigits(group.lines.length)} کالا</span>
              </div>
              <ul className="divide-y divide-slate-50">
                {group.lines.map(line => (
                  <li key={line.id} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 text-[10.5px] text-slate-600">
                      {line.productName || <span className="text-slate-400">فقط برند — بدون کالای مشخص</span>}
                      {line.variant && <span className="mr-1 rounded bg-slate-100 px-1 text-[8.5px] text-slate-500">{line.variant}</span>}
                      {line.note && <span className="mr-1 text-[8.5px] text-slate-400">· {line.note}</span>}
                    </span>
                    {line.presence ? (
                      <span className="flex gap-0.5" title={`حضور در قفسه: ${PRESENCE_LABELS[line.presence]}`}>
                        {Array.from({ length: 5 }).map((_, index) => (
                          <span key={index} className={cn("h-1.5 w-1.5 rounded-full", index < (line.presence ?? 0) ? "bg-amber-400" : "bg-slate-200")} />
                        ))}
                      </span>
                    ) : null}
                    {line.monthlyQty != null && <span className="text-[9.5px] font-bold font-num text-slate-500">{toFaDigits(line.monthlyQty)}/ماه</span>}
                    {line.price != null && <span className="hidden text-[9px] font-num text-slate-400 sm:inline">{formatToman(line.price, true)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <p className="mt-2 text-[8.5px] text-slate-400">
        {updatedAt ? `آخرین به‌روزرسانی سبد: ${formatJalali(updatedAt, true)}${updatedBy ? ` — ${updatedBy}` : ""}` : "هنوز به‌روزرسانی نشده است."}
        {" · "}برندهای ثبت‌شده در کاتالوگ مشترک بازار ذخیره می‌شوند و در گزارش بازار همه فروشگاه‌ها تجمیع می‌شوند.
      </p>
    </Card>
  );
}
