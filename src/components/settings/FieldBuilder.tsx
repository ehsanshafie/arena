"use client";
// Visual builder for admin-defined customer fields (definitions are data, not schema).
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Pencil, Trash2, ChevronUp, ChevronDown, ToggleLeft, ToggleRight, ListPlus, Layers, AlertTriangle,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Card, Badge, Input, Label, Select, Textarea, Modal, useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { CUSTOM_FIELD_TYPE_LABELS, type CustomFieldDefinition, type CustomFieldGroup, type CustomFieldType } from "@/lib/types";

const SELECT_TYPES: CustomFieldType[] = ["select", "multiSelect", "brand", "productCategory", "product"];

interface FieldsResponse { groups: CustomFieldGroup[]; fields: CustomFieldDefinition[] }

const emptyForm = {
  groupId: "", key: "", label: "", description: "", placeholder: "",
  type: "text" as CustomFieldType, required: false,
  optionsText: "",
};

const parseOptions = (text: string) =>
  text.split("\n").map(l => l.trim()).filter(Boolean).map((l, i) => {
    const [v, lab] = l.includes("|") ? l.split("|").map(x => x.trim()) : [`opt_${i + 1}`, l];
    return { value: v, label: lab };
  });
const optionsToText = (opts: Array<{ value: string; label: string }>) => opts.map(o => `${o.value}|${o.label}`).join("\n");

export function FieldBuilder() {
  const qc = useQueryClient();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomFieldDefinition | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data, isLoading } = useQuery({
    queryKey: ["custom-fields"],
    queryFn: () => api.get<FieldsResponse>("/custom-fields").then(r => r.data),
  });
  const groups = useMemo(() => [...(data?.groups ?? [])].sort((a, b) => a.displayOrder - b.displayOrder), [data]);
  const fields = data?.fields ?? [];
  const fieldsOf = (groupId: string) => fields.filter(f => f.groupId === groupId).sort((a, b) => a.displayOrder - b.displayOrder);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["custom-fields"] });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post("/custom-fields", body),
    onSuccess: () => { toast("فیلد جدید اضافه شد", "success"); setModalOpen(false); invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ساخت فیلد", "error"),
  });
  const patchMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/custom-fields/${id}`, body),
    onSuccess: () => { invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ذخیره فیلد", "error"),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/custom-fields/${id}`),
    onSuccess: () => { toast("فیلد حذف شد", "success"); invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "فیلد قابل حذف نیست", "error"),
  });

  const openCreate = (groupId: string) => {
    setEditing(null);
    setForm({ ...emptyForm, groupId, key: `f_${Date.now().toString(36)}` });
    setModalOpen(true);
  };
  const openEdit = (f: CustomFieldDefinition) => {
    setEditing(f);
    setForm({
      groupId: f.groupId, key: f.key, label: f.label, description: f.description, placeholder: f.placeholder,
      type: f.type, required: f.required, optionsText: optionsToText(f.options),
    });
    setModalOpen(true);
  };
  const submit = () => {
    const options = SELECT_TYPES.includes(form.type) ? parseOptions(form.optionsText) : [];
    const base = {
      groupId: form.groupId, label: form.label.trim(), description: form.description.trim(),
      placeholder: form.placeholder.trim(), type: form.type, required: form.required, options,
    };
    if (editing) patchMutation.mutate({ id: editing.id, body: base }, { onSuccess: () => { setModalOpen(false); toast("تغییرات ذخیره شد", "success"); } });
    else createMutation.mutate({ ...base, key: form.key.trim(), displayOrder: fieldsOf(form.groupId).length + 1 });
  };
  const move = (f: CustomFieldDefinition, dir: -1 | 1) => {
    const list = fieldsOf(f.groupId);
    const idx = list.findIndex(x => x.id === f.id);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= list.length) return;
    patchMutation.mutate({ id: f.id, body: { displayOrder: list[j].displayOrder } });
    patchMutation.mutate({ id: list[j].id, body: { displayOrder: f.displayOrder } });
  };

  if (isLoading) return <div className="p-6 text-center text-[11px] text-slate-400">در حال بارگذاری فیلدها…</div>;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-[10px] leading-6 text-sky-800">
        <p className="flex items-center gap-1.5 font-extrabold"><Layers size={13} />منطق فیلدهای پویا</p>
        <p className="mt-0.5">این فیلدها در دیتابیس به‌عنوان «ستون» ذخیره نمی‌شوند؛ تعریف‌ها به‌صورت داده نگه داشته می‌شوند و مقدار هر مشتری در <code dir="ltr" className="rounded bg-white px-1">customValues</code> ذخیره می‌شود. حذف فیلد دارای مقدار ممنوع است — آن را غیرفعال کنید تا تاریخچه حفظ شود.</p>
      </div>

      {groups.map(g => {
        const list = fieldsOf(g.id);
        return (
          <Card key={g.id} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <h4 className="text-[12px] font-extrabold text-slate-700">{g.name}</h4>
                {g.description && <p className="mt-0.5 text-[9px] text-slate-400">{g.description}</p>}
              </div>
              <Button size="sm" variant="secondary" onClick={() => openCreate(g.id)}><Plus size={12} />فیلد جدید</Button>
            </div>
            {list.length === 0 ? (
              <p className="py-4 text-center text-[10px] text-slate-400">هنوز فیلدی در این گروه تعریف نشده است.</p>
            ) : (
              <ul className="divide-y divide-slate-50">
                {list.map(f => (
                  <li key={f.id} className={cn("flex flex-wrap items-center gap-2 py-2", !f.active && "opacity-55")}>
                    <div className="flex flex-col">
                      <button onClick={() => move(f, -1)} className="rounded p-0.5 text-slate-300 hover:text-slate-600" aria-label="جابه‌جایی به بالا"><ChevronUp size={14} /></button>
                      <button onClick={() => move(f, 1)} className="rounded p-0.5 text-slate-300 hover:text-slate-600" aria-label="جابه‌جایی به پایین"><ChevronDown size={14} /></button>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-700">{f.label}</span>
                        {f.required && <Badge tone="rose">الزامی</Badge>}
                        {!f.active && <Badge tone="slate">غیرفعال</Badge>}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[8.5px] text-slate-400">
                        <span className="font-num" dir="ltr">{f.key}</span>
                        <span>·</span>
                        <span>{CUSTOM_FIELD_TYPE_LABELS[f.type]}</span>
                        {SELECT_TYPES.includes(f.type) && <span>· {toFaDigits(f.options.length)} گزینه</span>}
                      </div>
                    </div>
                    <button onClick={() => patchMutation.mutate({ id: f.id, body: { active: !f.active } })} className="text-slate-400 hover:text-brand-700" title={f.active ? "غیرفعال‌سازی" : "فعال‌سازی"} aria-label={f.active ? "غیرفعال‌سازی فیلد" : "فعال‌سازی فیلد"}>
                      {f.active ? <ToggleRight size={22} className="text-brand-600" /> : <ToggleLeft size={22} />}
                    </button>
                    <button onClick={() => openEdit(f)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="ویرایش فیلد"><Pencil size={15} /></button>
                    <button onClick={() => { if (window.confirm(`حذف فیلد «${f.label}»؟ (در صورت داشتن مقدار، سرور رد می‌کند)`)) deleteMutation.mutate(f.id); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="حذف فیلد"><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}

      {/* Create/Edit modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `ویرایش فیلد «${editing.label}»` : "فیلد سفارشی جدید"} size="md"
        footer={<>
          <Button variant="ghost" onClick={() => setModalOpen(false)}>انصراف</Button>
          <Button onClick={submit} disabled={!form.label.trim() || !form.groupId || createMutation.isPending || patchMutation.isPending}>ذخیره فیلد</Button>
        </>}>
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div><Label>گروه *</Label><Select value={form.groupId} onChange={e => setForm(f => ({ ...f, groupId: e.target.value }))}><option value="">انتخاب گروه…</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></div>
            <div><Label>نوع فیلد *</Label><Select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as CustomFieldType }))}>{Object.entries(CUSTOM_FIELD_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>برچسب (فارسی) *</Label><Input value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="مثلاً: برندهای تحت پوشش" autoFocus /></div>
            <div><Label>کلید داخلی {editing ? "(غیرقابل تغییر)" : ""}</Label><Input dir="ltr" className="text-left font-num" value={form.key} disabled={!!editing} onChange={e => setForm(f => ({ ...f, key: e.target.value.replace(/[^a-zA-Z0-9_]/g, "") }))} placeholder="brandsHandled" /></div>
          </div>
          <div><Label>توضیح کوتاه</Label><Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="برای ویزیتور نمایش داده می‌شود" /></div>
          <div><Label>متن راهنمای درون کادر (placeholder)</Label><Input value={form.placeholder} onChange={e => setForm(f => ({ ...f, placeholder: e.target.value }))} /></div>
          {SELECT_TYPES.includes(form.type) && (
            <div>
              <Label>گزینه‌ها (هر خط: <code dir="ltr" className="rounded bg-slate-100 px-1">value|برچسب</code>)</Label>
              <Textarea rows={5} dir="ltr" className="text-left font-num text-[10px]" value={form.optionsText} onChange={e => setForm(f => ({ ...f, optionsText: e.target.value }))} placeholder={"simaran|سیماران\nlegrand|لگراند\nyoutab|یوتاب"} />
              <p className="mt-1 flex items-center gap-1 text-[8.5px] text-slate-400"><ListPlus size={10} />اگر value را ننویسید، خودکار ساخته می‌شود.</p>
            </div>
          )}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2">
            <span className="text-[11px] font-semibold text-slate-600">پاسخ به این فیلد الزامی باشد</span>
            <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={form.required} onChange={e => setForm(f => ({ ...f, required: e.target.checked }))} />
          </label>
          {form.required && <p className="flex items-center gap-1 text-[9px] text-amber-600"><AlertTriangle size={11} />فیلد الزامی روی همهٔ فرم‌های مشتری اعمال می‌شود؛ مقداردهی را تدریجی انجام دهید.</p>}
        </div>
      </Modal>
    </div>
  );
}
