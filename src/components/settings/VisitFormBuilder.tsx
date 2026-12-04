"use client";
import Link from "next/link";
// Admin builder for the visit report form (P9): one active form, versioned, fields grouped by section.
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, ChevronUp, ChevronDown, ClipboardList, ToggleLeft, ToggleRight, AlertTriangle } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Badge, Input, Label, Select, Modal, Textarea, useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { VISIT_FORM_FIELD_TYPE_LABELS, type VisitFormDefinition, type VisitFormField, type VisitFormFieldType, type CustomFieldOption } from "@/lib/types";

const TYPE_OPTS = Object.entries(VISIT_FORM_FIELD_TYPE_LABELS) as [VisitFormFieldType, string][];
const OPTION_TYPES: VisitFormFieldType[] = ["select", "table"];
const parseOptions = (text: string): CustomFieldOption[] =>
  text.split("\n").map(l => l.trim()).filter(Boolean).map((l, i) => {
    const [v, lab] = l.includes("|") ? l.split("|").map(x => x.trim()) : [`opt_${i + 1}`, l];
    return { value: v, label: lab };
  });
const optionsToText = (opts: CustomFieldOption[]) => opts.map(o => `${o.value}|${o.label}`).join("\n");

const emptyField = (order: number, section: string): VisitFormField => ({
  id: `vff-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`,
  key: `field_${Date.now().toString(36)}`, label: "", section, type: "text", required: false,
  placeholder: "", options: [], maxRows: 40, displayOrder: order,
});

export function VisitFormBuilder() {
  const qc = useQueryClient();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<VisitFormDefinition | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [optionsText, setOptionsText] = useState<Record<string, string>>({});

  const { data: forms = [], isLoading } = useQuery({
    queryKey: ["visit-forms"],
    queryFn: () => api.get<VisitFormDefinition[]>("/visit-forms").then(r => r.data),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["visit-forms"] });

  const sections = useMemo(() => {
    if (!draft) return [];
    const seen = new Map<string, number>();
    for (const f of draft.fields) seen.set(f.section, (seen.get(f.section) ?? 0) + 1);
    return [...seen.entries()];
  }, [draft]);

  const openEdit = (f: VisitFormDefinition) => {
    setIsNew(false);
    setDraft(JSON.parse(JSON.stringify(f)) as VisitFormDefinition);
    setOptionsText(Object.fromEntries(f.fields.map(x => [x.id, optionsToText(x.options)])));
    setModalOpen(true);
  };
  const openCreate = () => {
    const now = new Date().toISOString();
    setIsNew(true);
    setDraft({ id: "", name: "فرم جدید", description: "", active: true, version: 1, createdAt: now, updatedAt: now,
      fields: [emptyField(1, "جمع‌بندی ویزیت")], demo: true });
    setOptionsText({});
    setModalOpen(true);
  };

  const sortedFields = useMemo(() => (draft ? [...draft.fields].sort((a, b) => a.displayOrder - b.displayOrder) : []), [draft]);
  const updateField = (id: string, patch: Partial<VisitFormField>) =>
    setDraft(d => (d ? { ...d, fields: d.fields.map(f => (f.id === id ? { ...f, ...patch } : f)) } : d));
  const addField = () => {
    if (!draft) return;
    const lastSection = sortedFields[sortedFields.length - 1]?.section ?? "سایر";
    setDraft({ ...draft, fields: [...draft.fields, emptyField(sortedFields.length + 1, lastSection)] });
  };
  const removeField = (id: string) => setDraft(d => (d ? { ...d, fields: d.fields.filter(f => f.id !== id) } : d));
  const move = (id: string, dir: -1 | 1) => setDraft(d => {
    if (!d) return d;
    const list = [...d.fields].sort((a, b) => a.displayOrder - b.displayOrder);
    const i = list.findIndex(f => f.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return d;
    const a = list[i].displayOrder;
    list[i] = { ...list[i], displayOrder: list[j].displayOrder };
    list[j] = { ...list[j], displayOrder: a };
    return { ...d, fields: list };
  });

  const savePayload = () => {
    if (!draft) return null;
    const fields = [...draft.fields]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((f, i) => ({ ...f, displayOrder: i + 1, options: OPTION_TYPES.includes(f.type) ? parseOptions(optionsText[f.id] ?? optionsToText(f.options)) : [] }));
    return { name: draft.name.trim(), description: draft.description.trim(), active: draft.active, fields };
  };

  const createMutation = useMutation({
    mutationFn: (body: NonNullable<ReturnType<typeof savePayload>>) => api.post("/visit-forms", body),
    onSuccess: () => { toast("فرم ساخته شد", "success"); setModalOpen(false); invalidate(); },
    onError: e => toast(e instanceof Error ? e.message : "خطا در ساخت فرم", "error"),
  });
  const patchMutation = useMutation({
    mutationFn: (body: NonNullable<ReturnType<typeof savePayload>>) => api.patch(`/visit-forms/${draft!.id}`, body),
    onSuccess: () => { toast("فرم ذخیره شد", "success"); setModalOpen(false); invalidate(); },
    onError: e => toast(e instanceof Error ? e.message : "خطا در ذخیره فرم", "error"),
  });
  const toggleMutation = useMutation({
    mutationFn: (f: VisitFormDefinition) => api.patch(`/visit-forms/${f.id}`, { active: !f.active }),
    onSuccess: () => invalidate(),
    onError: e => toast(e instanceof Error ? e.message : "خطا", "error"),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/visit-forms/${id}`),
    onSuccess: () => { toast("فرم حذف شد", "success"); invalidate(); },
    onError: e => toast(e instanceof Error ? e.message : "فرم قابل حذف نیست (پاسخ ثبت‌شده دارد)", "error"),
  });

  const submit = () => {
    const body = savePayload();
    if (!body) return;
    if (body.fields.length === 0) { toast("حداقل یک فیلد لازم است", "error"); return; }
    if (isNew) createMutation.mutate(body); else patchMutation.mutate(body);
  };

  if (isLoading) return <p className="text-[11px] text-slate-400">در حال بارگذاری…</p>;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-[10px] leading-5 text-slate-500">فرم گزارش ویزیت توسط مدیر تعریف می‌شود و روی صفحه ویزیت‌ها «ثبت گزارش» می‌شود. پاسخ‌های جدید همراه نسخه و تصویر تعریف فرم ذخیره می‌شوند؛ نسخه‌های قدیمی ممکن است تصویر تعریف نداشته باشند. حذف فرمِ دارای پاسخ ممنوع است — آن را غیرفعال کنید.</p>
        <Button onClick={openCreate} className="gap-1.5 text-[11px]"><Plus size={14} />فرم جدید</Button>
      </div>
      <div className="space-y-2">
        {forms.map(f => (
          <div key={f.id} className={cn("flex flex-wrap items-center gap-2 rounded-2xl border p-3", f.active ? "border-slate-100" : "border-dashed border-slate-200 bg-slate-50/50")}>
            <ClipboardList size={16} className={f.active ? "text-brand-600" : "text-slate-300"} />
            <div className="min-w-0 flex-1">
              <Link href={`/forms/${encodeURIComponent(f.id)}`} className="block truncate text-[11.5px] font-bold text-brand-700 hover:underline">{f.name} ←</Link>
              <p className="mt-0.5 text-[9.5px] text-slate-400">{toFaDigits(f.fields.length)} فیلد · {toFaDigits(new Set(f.fields.map(x => x.section)).size)} بخش · نسخهٔ {toFaDigits(f.version)}</p>
            </div>
            <Badge tone={f.active ? "green" : "slate"}>{f.active ? "فعال" : "غیرفعال"}</Badge>
            <button onClick={() => toggleMutation.mutate(f)} className="text-slate-400 hover:text-brand-700" title={f.active ? "غیرفعال‌سازی" : "فعال‌سازی"}>
              {f.active ? <ToggleRight size={22} className="text-brand-600" /> : <ToggleLeft size={22} />}
            </button>
            <button onClick={() => openEdit(f)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="ویرایش فرم"><Pencil size={14} /></button>
            <button onClick={() => { if (window.confirm(`حذف فرم «${f.name}»؟ (در صورت داشتن پاسخ، سرور رد می‌کند)`)) deleteMutation.mutate(f.id); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="حذف فرم"><Trash2 size={14} /></button>
          </div>
        ))}
        {forms.length === 0 && <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-[11px] text-slate-400">هنوز فرمی تعریف نشده است.</p>}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={isNew ? "فرم گزارش جدید" : "ویرایش فرم گزارش"} size="xl">
        {draft && (
          <div className="space-y-2.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <div><Label>نام فرم *</Label><Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></div>
              <div><Label>توضیح</Label><Input value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} placeholder="چه زمانی استفاده می‌شود؟" /></div>
            </div>
            <div className="max-h-[46vh] space-y-2 overflow-y-auto rounded-xl border border-slate-100 p-2">
              {sortedFields.map(f => (
                <div key={f.id} className="rounded-xl border border-slate-100 bg-slate-50/40 p-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex flex-col">
                      <button onClick={() => move(f.id, -1)} className="rounded p-0.5 text-slate-300 hover:text-slate-600" aria-label="بالا"><ChevronUp size={13} /></button>
                      <button onClick={() => move(f.id, 1)} className="rounded p-0.5 text-slate-300 hover:text-slate-600" aria-label="پایین"><ChevronDown size={13} /></button>
                    </div>
                    <Input className="h-8 min-w-36 flex-1 text-[11px]" value={f.label} onChange={e => updateField(f.id, { label: e.target.value })} placeholder="برچسب فیلد *" />
                    <Select className="h-8 w-36 text-[10.5px]" value={f.type} onChange={e => updateField(f.id, { type: e.target.value as VisitFormFieldType })}>
                      {TYPE_OPTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                    <Input dir="ltr" className="h-8 w-36 text-left font-num text-[10px]" value={f.key} onChange={e => updateField(f.id, { key: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") })} placeholder="key" title="کلید داخلی" />
                    <button onClick={() => removeField(f.id)} className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500" aria-label="حذف فیلد"><Trash2 size={14} /></button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Input className="h-8 w-40 text-[10.5px]" list="vf-sections" value={f.section} onChange={e => updateField(f.id, { section: e.target.value })} placeholder="بخش (مثلاً: رقبا و قیمت)" />
                    <datalist id="vf-sections">{sections.map(([s]) => <option key={s} value={s} />)}</datalist>
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-slate-500"><input type="checkbox" className="h-3.5 w-3.5 accent-brand-700" checked={f.required} onChange={e => updateField(f.id, { required: e.target.checked })} />الزامی</label>
                    {f.type !== "table" && f.type !== "select" && <Input className="h-8 w-44 text-[10px]" value={f.placeholder} onChange={e => updateField(f.id, { placeholder: e.target.value })} placeholder="متن راهنما (placeholder)" />}
                  </div>
                  {OPTION_TYPES.includes(f.type) && (
                    <div className="mt-1.5">
                      <span className="mb-0.5 block text-[9px] font-semibold text-slate-400">{f.type === "table" ? "ستون‌ها (هر خط: key|برچسب)" : "گزینه‌ها (هر خط: value|برچسب)"}</span>
                      <Textarea rows={3} dir="ltr" className="text-left font-num text-[9.5px]" value={optionsText[f.id] ?? optionsToText(f.options)} onChange={e => setOptionsText(o => ({ ...o, [f.id]: e.target.value }))} placeholder={f.type === "table" ? "product|کالا\nbrand|برند" : "good|خوب\nbad|بد"} />
                      {f.type === "table" && <div className="mt-1 flex items-center gap-1.5 text-[9px] text-slate-400">حداکثر ردیف:<Input dir="ltr" type="number" min={1} max={100} className="h-7 w-16 text-left font-num" value={String(f.maxRows ?? 40)} onChange={e => updateField(f.id, { maxRows: Number(e.target.value) || 40 })} /></div>}
                    </div>
                  )}
                </div>
              ))}
              <button onClick={addField} className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-200 py-2 text-[10.5px] font-bold text-slate-400 hover:border-brand-300 hover:text-brand-700"><Plus size={13} />افزودن فیلد</button>
            </div>
            {sortedFields.some(f => !f.label.trim()) && <p className="flex items-center gap-1 text-[9px] text-amber-600"><AlertTriangle size={10} />فیلدهای بدون برچسب هنگام ذخیره رد می‌شوند.</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setModalOpen(false)}>انصراف</Button>
              <Button onClick={submit} disabled={createMutation.isPending || patchMutation.isPending}>ذخیره فرم{!isNew && " (نسخه +۱)"}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
