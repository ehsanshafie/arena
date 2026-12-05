"use client";
import Link from "next/link";
// Fill-in modal for the admin-defined visit report form (P9).
// GPS capture falls back to a SIMULATED location when geolocation is unavailable — always labelled.
import NextImage from "next/image";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MapPin, Loader2, Camera, Navigation, AlertTriangle, FileText, CheckCircle2 } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Modal, Button, Input, Textarea, Select, Label, useToast } from "@/components/ui";
import { cn, toFaDigits, formatJalali } from "@/lib/format";
import { groupBySection, isValidGpsString } from "@/lib/visit-forms";
import type { VisitFormDefinition, VisitFormResponse, CustomFieldValue } from "@/lib/types";
import { SignaturePad } from "./SignaturePad";

export interface FillVisitRef { id: string; customerId: string; customerName?: string }

export function VisitFormFillModal({ visit, onClose }: { visit: FillVisitRef | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const open = !!visit;
  const [answers, setAnswers] = useState<Record<string, CustomFieldValue>>({});
  const [gpsSimulated, setGpsSimulated] = useState<Record<string, boolean>>({});
  const [gpsBusy, setGpsBusy] = useState<Record<string, boolean>>({});
  const [photoBusy, setPhotoBusy] = useState<Record<string, boolean>>({});

  const { data: forms = [], isLoading } = useQuery({
    queryKey: ["visit-forms-active"],
    queryFn: () => api.get<VisitFormDefinition[]>("/visit-forms", { active: 1 }).then(r => r.data),
    enabled: open, staleTime: 30_000,
  });
  const def = forms[0] ?? null;

  const { data: previous = [] } = useQuery({
    queryKey: ["visit-form-responses", visit?.id],
    queryFn: () => api.get<VisitFormResponse[]>("/visit-form-responses", { visitId: visit!.id }).then(r => r.data),
    enabled: open && !!visit,
  });

  useEffect(() => { if (open) { setAnswers({}); setGpsSimulated({}); } }, [open, visit?.id]);

  const sections = useMemo(() => (def ? groupBySection(def.fields) : []), [def]);
  const setValue = (key: string, v: CustomFieldValue) => setAnswers(prev => ({ ...prev, [key]: v }));

  const captureGps = (key: string, simulated: boolean) => {
    if (!simulated && typeof navigator !== "undefined" && navigator.geolocation) {
      setGpsBusy(b => ({ ...b, [key]: true }));
      navigator.geolocation.getCurrentPosition(
        pos => { setValue(key, `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`); setGpsSimulated(g => ({ ...g, [key]: false })); setGpsBusy(b => ({ ...b, [key]: false })); },
        () => { toast("دسترسی به GPS ممکن نشد؛ می‌توانید از موقعیت شبیه‌سازی‌شده (دمو) استفاده کنید", "error"); setGpsBusy(b => ({ ...b, [key]: false })); },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
      );
      return;
    }
    // Demo-only: clearly labelled simulated fix near Isfahan HQ — never presented as real GPS
    setValue(key, `32.6546,51.6680`); setGpsSimulated(g => ({ ...g, [key]: true }));
  };

  const attachPhoto = (key: string, file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(b => ({ ...b, [key]: true }));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      setValue(key, canvas.toDataURL("image/jpeg", 0.7));
      URL.revokeObjectURL(url); setPhotoBusy(b => ({ ...b, [key]: false }));
    };
    img.onerror = () => { URL.revokeObjectURL(url); setPhotoBusy(b => ({ ...b, [key]: false })); toast("خواندن تصویر ممکن نشد", "error"); };
    img.src = url;
  };

  const submit = useMutation({
    mutationFn: () => api.post("/visit-form-responses", { visitId: visit!.id, formId: def!.id, customerId: visit!.customerId, answers }),
    onSuccess: () => {
      toast("گزارش فرم ویزیت ثبت شد", "success");
      qc.invalidateQueries({ queryKey: ["visit-form-responses", visit?.id] });
      setAnswers({});
    },
    onError: e => toast(e instanceof Error ? e.message : "خطا در ثبت گزارش", "error"),
  });

  const renderInput = (f: VisitFormDefinition["fields"][number]) => {
    const v = answers[f.key];
    const common = "mt-1 w-full text-[11px]";
    switch (f.type) {
      case "textarea":
        return <Textarea rows={3} disabled={submit.isPending} value={(v as string) ?? ""} onChange={e => setValue(f.key, e.target.value)} placeholder={f.placeholder} className={common} />;
      case "number":
        return <Input dir="ltr" type="number" inputMode="numeric" disabled={submit.isPending} className={cn(common, "text-left font-num")} value={v == null ? "" : String(v)} onChange={e => setValue(f.key, e.target.value === "" ? null : Number(e.target.value))} placeholder={f.placeholder} />;
      case "rating": {
        const cur = typeof v === "number" ? v : 0;
        return (
          <div className="mt-1 flex items-center gap-1" dir="ltr">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" onClick={() => setValue(f.key, n)} aria-label={`امتیاز ${n}`} className={cn("text-xl leading-none transition-transform hover:scale-125", n <= cur ? "text-amber-400" : "text-slate-200")}>★</button>
            ))}
            {cur > 0 && <span className="mr-1 text-[9px] font-num text-slate-400">{toFaDigits(cur)}/۵</span>}
          </div>
        );
      }
      case "boolean":
        return (
          <button type="button" onClick={() => setValue(f.key, v !== true)} aria-pressed={v === true}
            className={cn("mt-1 flex h-7 w-12 items-center rounded-full px-1 transition-colors", v === true ? "bg-brand-600" : "bg-slate-200")}>
            <span className={cn("h-5 w-5 rounded-full bg-white shadow transition-transform", v === true ? "translate-x-5" : "translate-x-0")} />
          </button>
        );
      case "select":
        return (
          <Select disabled={submit.isPending} value={(v as string) ?? ""} onChange={e => setValue(f.key, e.target.value || null)} className={common}>
            <option value="">— انتخاب نشده —</option>
            {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        );
      case "table": {
        const cols = f.options, rows = Array.isArray(v) ? (v as Array<Record<string, string | number | boolean | null>>) : [];
        const cap = f.maxRows ?? 40;
        const setRows = (next: Array<Record<string, string | number | boolean | null>>) => setValue(f.key, next);
        return (
          <div className="mt-1 overflow-x-auto rounded-lg border border-slate-100">
            <table className="w-full min-w-[430px] text-right text-[9.5px]">
              <thead><tr className="bg-slate-50 text-slate-500">{cols.map(c => <th key={c.value} className="px-2 py-1 font-bold">{c.label}</th>)}<th className="w-8" /></tr></thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri} className="border-t border-slate-100">
                    {cols.map(c => <td key={c.value} className="p-1"><input value={row[c.value] == null ? "" : String(row[c.value])} onChange={e => setRows(rows.map((r, i) => i === ri ? { ...r, [c.value]: e.target.value === "" ? null : e.target.value } : r))} className="w-full rounded-md border border-slate-100 px-1.5 py-1 text-[9.5px] outline-none focus:border-brand-300" /></td>)}
                    <td className="p-1 text-center"><button type="button" onClick={() => setRows(rows.filter((_, i) => i !== ri))} className="rounded p-1 text-slate-300 hover:text-rose-500" aria-label="حذف ردیف">×</button></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={cols.length + 1} className="px-2 py-2 text-center text-[9px] text-slate-400">ردیفی ثبت نشده است</td></tr>}
              </tbody>
            </table>
            {rows.length < cap && <button type="button" onClick={() => setRows([...rows, {}])} className="flex w-full items-center justify-center border-t border-slate-100 py-1.5 text-[9.5px] font-bold text-brand-700 hover:bg-brand-50">+ افزودن ردیف</button>}
          </div>
        );
      }
      case "gps": {
        const cur = typeof v === "string" ? v : "";
        const sim = gpsSimulated[f.key];
        return (
          <div className="mt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="secondary" disabled={gpsBusy[f.key]} onClick={() => captureGps(f.key, false)}>
                {gpsBusy[f.key] ? <Loader2 size={12} className="animate-spin" /> : <Navigation size={12} />}ثبت موقعیت فعلی GPS
              </Button>
              <Button size="sm" variant="ghost" onClick={() => captureGps(f.key, true)}><MapPin size={12} />موقعیت شبیه‌سازی‌شده (دمو)</Button>
            </div>
            {cur && <p className="mt-1 flex items-center gap-1 text-[9.5px] text-emerald-700" dir="ltr"><CheckCircle2 size={11} />{cur}{sim && <span className="font-bold text-amber-600">· شبیه‌سازی‌شده (دمو) — GPS واقعی نیست</span>}</p>}
            {cur && !isValidGpsString(cur) && <p className="mt-0.5 text-[9px] text-rose-600">فرمت موقعیت نامعتبر است</p>}
          </div>
        );
      }
      case "signature":
        return <SignaturePad disabled={submit.isPending} onChange={dataUrl => setValue(f.key, dataUrl)} />;
      case "photo": {
        const cur = typeof v === "string" ? v : null;
        return (
          <div className="mt-1">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-500 hover:border-brand-300 hover:text-brand-700">
              {photoBusy[f.key] ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
              {cur ? "تغییر تصویر" : "انتخاب تصویر قفسه…"}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => attachPhoto(f.key, e.target.files?.[0])} />
            </label>
            {cur && <NextImage src={cur} alt="تصویر قفسه" width={320} height={112} unoptimized className="mt-1.5 h-28 w-auto rounded-lg border border-slate-100 object-cover" />}
          </div>
        );
      }
      default:
        return <Input disabled={submit.isPending} value={(v as string) ?? ""} onChange={e => setValue(f.key, e.target.value)} placeholder={f.placeholder} className={common} />;
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={visit ? `گزارش فرم ویزیت — ${visit.customerName ?? visit.customerId}` : "گزارش فرم ویزیت"} size="lg">
      {isLoading && <p className="text-[11px] text-slate-400">در حال بارگذاری فرم…</p>}
      {!isLoading && !def && <p className="flex items-center gap-1.5 text-[11px] text-amber-600"><AlertTriangle size={13} />هیچ فرم فعالی تعریف نشده است؛ از «تنظیمات ← فرم گزارش ویزیت» یکی بسازید.</p>}
      {def && (
        <div className="space-y-3">
          <p className="flex items-center gap-1.5 text-[9px] text-slate-400"><FileText size={11} />{def.name} · نسخهٔ {toFaDigits(def.version)} — پاسخ‌ها روی نسخهٔ فرم ثبت می‌شوند.</p>
          {sections.map(sec => (
            <fieldset key={sec.section} className="rounded-2xl border border-slate-100 p-3">
              <legend className="px-1.5 text-[10px] font-extrabold text-slate-500">{sec.section}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {sec.fields.map(f => (
                  <div key={f.id} className={cn("min-w-0", (f.type === "textarea" || f.type === "table" || f.type === "signature" || f.type === "gps") && "sm:col-span-2")}>
                    <Label>{f.label}{f.required && <span className="text-rose-500"> *</span>}</Label>
                    {renderInput(f)}
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
          {previous.length > 0 && (
            <div className="rounded-xl bg-slate-50 p-2">
              <p className="text-[9.5px] font-bold text-slate-400">پاسخ‌های قبلی این ویزیت ({toFaDigits(previous.length)})</p>
              {previous.slice(0, 3).map(r => <Link key={r.id} href={`/form-responses/${encodeURIComponent(r.id)}`} className="mt-1 block text-[10px] font-bold text-brand-700 hover:underline">· {formatJalali(r.submittedAt, true)} — فرم نسخهٔ {toFaDigits(r.formVersion)} ←</Link>)}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>انصراف</Button>
            <Button onClick={() => submit.mutate()} disabled={submit.isPending}>{submit.isPending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}ثبت گزارش</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
