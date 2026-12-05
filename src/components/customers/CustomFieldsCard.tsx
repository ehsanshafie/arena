"use client";
// Renders + edits admin-defined custom fields on the customer profile.
// Progressive disclosure: collapsed groups show filled-count badges.
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ClipboardList, Pencil, X, Loader2 } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Card, Badge, Button, Input, Textarea, Select, Label, useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";
import { validateCustomValues, filledFieldCount, isFieldVisible, effectiveRequired } from "@/lib/field-defs";
import { type CustomFieldDefinition, type CustomFieldGroup, type CustomFieldValue } from "@/lib/types";
import { CatalogMultiPicker } from "@/components/customers/CatalogMultiPicker";

interface FieldsResponse { groups: CustomFieldGroup[]; fields: CustomFieldDefinition[] }

export function CustomFieldsCard({ customerId, initialValues, history }: { customerId: string; initialValues: Record<string, CustomFieldValue>; history?: Array<{ at: string; by: string; values: Record<string, CustomFieldValue> }> }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<string, CustomFieldValue>>(initialValues ?? {});
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const { data, isLoading } = useQuery({
    queryKey: ["custom-fields"],
    queryFn: () => api.get<FieldsResponse>("/custom-fields").then(r => r.data),
    staleTime: 30_000,
  });
  const groups = useMemo(() => [...(data?.groups ?? [])].sort((a, b) => a.displayOrder - b.displayOrder), [data]);
  const activeFields = useMemo(() => (data?.fields ?? []).filter(f => f.active), [data]);
  const visibleFields = useMemo(() => activeFields.filter(f => isFieldVisible(f, values)), [activeFields, values]);
  const fieldsOf = (gid: string) => visibleFields.filter(f => f.groupId === gid).sort((a, b) => a.displayOrder - b.displayOrder);
  const totalFilled = filledFieldCount(activeFields, editing ? values : initialValues);

  // First group expanded by default — derived, so no extra render/mount effect.
  const effectiveOpenGroups = useMemo(() => {
    if (Object.keys(openGroups).length) return openGroups;
    const first = groups[0];
    return first ? { [first.id]: true } : openGroups;
  }, [groups, openGroups]);

  const save = useMutation({
    mutationFn: () => api.patch(`/customers/${customerId}`, { customValues: values }),
    onSuccess: () => {
      toast("اطلاعات تخصصی فروشگاه ذخیره شد", "success");
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["customer", customerId] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ذخیره", "error"),
  });

  const setValue = (key: string, v: CustomFieldValue) => setValues(prev => ({ ...prev, [key]: v }));
  const toggleMulti = (def: CustomFieldDefinition, option: string) => {
    const cur = Array.isArray(values[def.key]) ? (values[def.key] as string[]) : [];
    setValue(def.key, cur.includes(option) ? cur.filter(o => o !== option) : [...cur, option]);
  };
  const clientValidate = () => validateCustomValues(activeFields, values);

  const renderInput = (def: CustomFieldDefinition) => {
    const v = values[def.key];
    const disabled = !editing;
    const common = "mt-1 w-full text-[11px]";
    switch (def.type) {
      case "textarea":
        return <Textarea rows={2} disabled={disabled} value={(v as string) ?? ""} onChange={e => setValue(def.key, e.target.value)} placeholder={def.placeholder} className={common} />;
      case "number": case "decimal": case "currency": case "percent":
        return <Input disabled={disabled} type="number" dir="ltr" inputMode="decimal" className={cn(common, "text-left font-num")} value={v == null ? "" : String(v)} onChange={e => setValue(def.key, e.target.value === "" ? null : Number(e.target.value))} placeholder={def.placeholder} />;
      case "rating": {
        const cur = typeof v === "number" ? v : 0;
        return (
          <div className="mt-1 flex items-center gap-1" dir="ltr">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" disabled={disabled} onClick={() => setValue(def.key, n)} aria-label={`امتیاز ${n}`} className={cn("text-lg leading-none transition-transform", n <= cur ? "text-amber-400" : "text-slate-200", !disabled && "hover:scale-125")}>★</button>
            ))}
            {cur > 0 && <span className="mr-1 text-[9px] font-num text-slate-400">{toFaDigits(cur)}/۵</span>}
          </div>
        );
      }
      case "boolean":
        return (
          <button type="button" disabled={disabled} onClick={() => setValue(def.key, v !== true)} aria-pressed={v === true}
            className={cn("mt-1 flex h-7 w-12 items-center rounded-full px-1 transition-colors", v === true ? "bg-brand-600" : "bg-slate-200", disabled && "cursor-default")}>
            <span className={cn("h-5 w-5 rounded-full bg-white shadow transition-transform", v === true ? "translate-x-5" : "translate-x-0")} />
          </button>
        );
      case "brand":
        // The brand vocabulary is the shared market catalog (unlimited, deduplicated) —
        // values stay plain strings so existing data and CSV exports are unaffected.
        return (
          <CatalogMultiPicker kind="brand" multiple={false} disabled={disabled}
            value={typeof v === "string" ? [v] : Array.isArray(v) ? (v as string[]) : []}
            options={def.options}
            onChange={next => setValue(def.key, next[0] ?? null)} className={common} />
        );
      case "product":
        return (
          <CatalogMultiPicker kind="product" multiple={false} disabled={disabled}
            value={typeof v === "string" ? [v] : Array.isArray(v) ? (v as string[]) : []}
            options={def.options}
            onChange={next => setValue(def.key, next[0] ?? null)} className={common} />
        );
      case "select": case "productCategory":
        return (
          <Select disabled={disabled} value={(v as string) ?? ""} onChange={e => setValue(def.key, e.target.value || null)} className={common}>
            <option value="">— انتخاب نشده —</option>
            {def.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        );
      case "multiSelect": {
        const cur = Array.isArray(v) ? (v as string[]) : [];
        // A brand vocabulary field is a multi-select over the live catalog
        if (def.key === "brandsHandled" || def.key === "keyBrands") {
          return <CatalogMultiPicker kind="brand" multiple disabled={disabled} value={cur} options={def.options}
            onChange={next => setValue(def.key, next)} className={common} />;
        }
        return (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {def.options.map(o => {
              const on = cur.includes(o.value);
              return (
                <button key={o.value} type="button" disabled={disabled} onClick={() => toggleMulti(def, o.value)}
                  aria-pressed={on}
                  className={cn("rounded-full border px-2.5 py-1 text-[9.5px] font-bold transition-colors", on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-slate-50 text-slate-500 hover:border-brand-300", disabled && "cursor-default")}>
                  {o.label}
                </button>
              );
            })}
            {cur.length === 0 && !editing && <span className="text-[10px] text-slate-400">—</span>}
          </div>
        );
      }
      case "table": {
        const cols = def.options;
        const rows = Array.isArray(v) ? (v as Array<Record<string, string | number | boolean | null>>) : [];
        const cap = def.maxRows ?? 40;
        const setRows = (next: Array<Record<string, string | number | boolean | null>>) => setValue(def.key, next);
        const updateCell = (ri: number, col: string, cell: string) => setRows(rows.map((r, i) => i === ri ? { ...r, [col]: cell === "" ? null : cell } : r));
        return (
          <div className="mt-1 overflow-x-auto rounded-lg border border-slate-100">
            <table className="w-full min-w-[420px] text-right text-[9.5px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  {cols.map(c => <th key={c.value} className="px-2 py-1 font-bold">{c.label}</th>)}
                  {editing && <th className="w-8" />}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri} className="border-t border-slate-100">
                    {cols.map(c => (
                      <td key={c.value} className="p-1">
                        <input disabled={!editing} value={row[c.value] == null ? "" : String(row[c.value])} onChange={e => updateCell(ri, c.value, e.target.value)} className="w-full rounded-md border border-slate-100 bg-white px-1.5 py-1 text-[9.5px] outline-none focus:border-brand-300" />
                      </td>
                    ))}
                    {editing && <td className="p-1 text-center"><button type="button" onClick={() => setRows(rows.filter((_, i) => i !== ri))} className="rounded p-1 text-slate-300 hover:text-rose-500" aria-label="حذف ردیف"><X size={12} /></button></td>}
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={cols.length + (editing ? 1 : 0)} className="px-2 py-2 text-center text-[9px] text-slate-400">ردیفی ثبت نشده است</td></tr>}
              </tbody>
            </table>
            {editing && rows.length < cap && (
              <button type="button" onClick={() => setRows([...rows, {}])} className="flex w-full items-center justify-center gap-1 border-t border-slate-100 py-1.5 text-[9.5px] font-bold text-brand-700 hover:bg-brand-50">+ افزودن ردیف</button>
            )}
          </div>
        );
      }
      case "date":
      case "datetime":
        // Jalali everywhere: no native Gregorian date input leaks into the UI.
        return (
          <JalaliDatePicker
            value={(v as string) ?? ""}
            onChange={next => setValue(def.key, next || null)}
            withTime={def.type === "datetime"}
            disabled={disabled}
            placeholder={def.placeholder || "انتخاب تاریخ"}
            presets={false}
          />
        );
      case "phone":
        return <Input disabled={disabled} dir="ltr" inputMode="tel" className={cn(common, "text-left font-num")} value={(v as string) ?? ""} onChange={e => setValue(def.key, e.target.value)} placeholder="09…" />;
      default:
        return <Input disabled={disabled} value={(v as string) ?? ""} onChange={e => setValue(def.key, e.target.value)} placeholder={def.placeholder} className={common} />;
    }
  };

  if (isLoading) return null;
  if (!data || activeFields.length === 0) return null;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList size={15} className="text-brand-700" />
          <h3 className="text-[12px] font-extrabold text-slate-700">اطلاعات تخصصی فروشگاه (فیلدهای سفارشی)</h3>
          <Badge tone="sky">{toFaDigits(totalFilled)} از {toFaDigits(activeFields.length)} تکمیل</Badge>
        </div>
        {editing
          ? <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => { setValues(initialValues ?? {}); setEditing(false); }}><X size={13} />انصراف</Button>
              <Button size="sm" disabled={save.isPending} onClick={() => { const errs = clientValidate(); if (errs.length) { toast(errs[0].message, "error"); return; } save.mutate(); }}>
                {save.isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}ذخیره
              </Button>
            </div>
          : <Button size="sm" variant="secondary" onClick={() => { setValues(initialValues ?? {}); setEditing(true); }}><Pencil size={12} />تکمیل اطلاعات</Button>}
      </div>

      <div className="mt-2 space-y-1.5">
        {groups.map(g => {
          const list = fieldsOf(g.id);
          if (!list.length) return null;
          const filled = filledFieldCount(list, editing ? values : initialValues);
          const open = !!effectiveOpenGroups[g.id];
          return (
            <div key={g.id} className="overflow-hidden rounded-xl border border-slate-100">
              <button type="button" onClick={() => setOpenGroups(o => ({ ...o, [g.id]: !o[g.id] }))} aria-expanded={open}
                className="flex w-full items-center justify-between gap-2 bg-slate-50/60 px-3 py-2 text-right transition-colors hover:bg-slate-50">
                <span className="flex items-center gap-2 text-[10.5px] font-extrabold text-slate-600"><ChevronDown size={13} className={cn("transition-transform", !open && "-rotate-90")} />{g.name}</span>
                <span className="text-[8.5px] font-num text-slate-400">{toFaDigits(filled)}/{toFaDigits(list.length)}</span>
              </button>
              {open && (
                <div className="grid gap-3 border-t border-slate-100 p-3 sm:grid-cols-2">
                  {list.map(def => {
                    const empty = (editing ? values : initialValues)?.[def.key] == null || ((editing ? values : initialValues)?.[def.key] as unknown) === "" || (Array.isArray((editing ? values : initialValues)?.[def.key]) && ((editing ? values : initialValues)?.[def.key] as string[]).length === 0);
                    if (!editing && empty) return null; // در حالت نمایش، فیلدهای خالی دیده نمی‌شوند
                    return (
                      <div key={def.id} className="min-w-0">
                        <Label>{def.label}{effectiveRequired(def, values) && <span className="text-rose-500"> *</span>}</Label>
                        {renderInput(def)}
                        {editing && def.description && <p className="mt-0.5 text-[8px] text-slate-400">{def.description}</p>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {history && history.length > 0 && <p className="mt-2 text-[8.5px] text-slate-400">آخرین به‌روزرسانی اطلاعات تخصصی: {history[history.length - 1].by} — {new Date(history[history.length - 1].at).toLocaleDateString("fa-IR")} · {toFaDigits(history.length)} تغییر ثبت‌شده</p>}
      {!editing && <p className="mt-2 text-[8.5px] text-slate-400">فیلدهای خالی نمایش داده نمی‌شوند؛ برای ثبت تدریجی اطلاعات روی «تکمیل اطلاعات» بزنید. تعریف فیلدها از مسیر «تنظیمات ← فیلدهای سفارشی مشتری» انجام می‌شود.</p>}
    </Card>
  );
}
