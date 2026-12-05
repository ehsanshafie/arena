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
import { CUSTOM_FIELD_TYPE_LABELS, type CustomFieldDefinition, type CustomFieldGroup, type CustomFieldType, type FieldCondition } from "@/lib/types";

const SELECT_TYPES: CustomFieldType[] = ["select", "multiSelect", "brand", "productCategory", "product"];
const OPTION_TYPES: CustomFieldType[] = [...SELECT_TYPES, "table"];
const CONDITION_OPS = [["equals", "برابر است"], ["not_equals", "مخالف است"], ["filled", "پر شده باشد"]] as const;

interface FieldsResponse { groups: CustomFieldGroup[]; fields: CustomFieldDefinition[] }

const emptyCondition = { key: "", op: "equals" as FieldCondition["op"], value: "" };
/** Field keys only need to be unique and human-typable; generated at module scope keeps render pure. */
const newFieldKey = () => `f_${Math.random().toString(36).slice(2, 8)}`;

const emptyForm = {
  groupId: "", key: "", label: "", description: "", placeholder: "",
  type: "text" as CustomFieldType, required: false,
  optionsText: "",
  minLength: "", maxLength: "", pattern: "", min: "", max: "", maxRows: "40",
  visibleIfEnabled: false, visibleIf: { ...emptyCondition },
  requiredIfEnabled: false, requiredIf: { ...emptyCondition },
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
    setForm({ ...emptyForm, groupId, key: newFieldKey() });
    setModalOpen(true);
  };
  const openEdit = (f: CustomFieldDefinition) => {
    setEditing(f);
    setForm({
      groupId: f.groupId, key: f.key, label: f.label, description: f.description, placeholder: f.placeholder,
      type: f.type, required: f.required, optionsText: optionsToText(f.options),
      minLength: f.minLength != null ? String(f.minLength) : "", maxLength: f.maxLength != null ? String(f.maxLength) : "",
      pattern: f.pattern ?? "", min: f.min != null ? String(f.min) : "", max: f.max != null ? String(f.max) : "", maxRows: String(f.maxRows ?? 40),
      visibleIfEnabled: !!f.visibleIf, visibleIf: f.visibleIf ? { key: f.visibleIf.key, op: f.visibleIf.op, value: f.visibleIf.value ?? "" } : { ...emptyCondition },
      requiredIfEnabled: !!f.requiredIf, requiredIf: f.requiredIf ? { key: f.requiredIf.key, op: f.requiredIf.op, value: f.requiredIf.value ?? "" } : { ...emptyCondition },
    });
    setModalOpen(true);
  };

  const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));
  const condOrNull = (enabled: boolean, c: { key: string; op: FieldCondition["op"]; value: string }): FieldCondition | null =>
    enabled && c.key ? { key: c.key, op: c.op, value: c.op === "filled" ? null : c.value.trim() } : null;
  const submit = () => {
    const options = OPTION_TYPES.includes(form.type) ? parseOptions(form.optionsText) : [];
    const base = {
      groupId: form.groupId, label: form.label.trim(), description: form.description.trim(),
      placeholder: form.placeholder.trim(), type: form.type, required: form.required, options,
      minLength: form.minLength.trim() === "" ? null : Number(form.minLength),
      maxLength: form.maxLength.trim() === "" ? null : Number(form.maxLength),
      pattern: form.pattern.trim() === "" ? null : form.pattern.trim(),
      min: numOrNull(form.min), max: numOrNull(form.max),
      maxRows: form.type === "table" ? (numOrNull(form.maxRows) ?? 40) : null,
      visibleIf: condOrNull(form.visibleIfEnabled, form.visibleIf),
      requiredIf: condOrNull(form.requiredIfEnabled, form.requiredIf),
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
                        {f.requiredIf && <Badge tone="amber">الزامیِ شرطی</Badge>}
                        {f.visibleIf && <Badge tone="sky">نمایشِ شرطی</Badge>}
                        <Badge tone="slate" title="نسخهٔ تعریف فیلد — با هر ویرایش افزایش می‌یابد">نسخهٔ {toFaDigits(f.version ?? 1)}</Badge>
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
          {OPTION_TYPES.includes(form.type) && (
            <div>
              <Label>{form.type === "table" ? "ستون‌ها (هر خط: key|برچسب ستون)" : "گزینه‌ها (هر خط: value|برچسب)"}</Label>
              <Textarea rows={5} dir="ltr" className="text-left font-num text-[10px]" value={form.optionsText} onChange={e => setForm(f => ({ ...f, optionsText: e.target.value }))} placeholder={"simaran|سیماران\nlegrand|لگراند\nyoutab|یوتاب"} />
              <p className="mt-1 flex items-center gap-1 text-[8.5px] text-slate-400"><ListPlus size={10} />{form.type === "table" ? "هر ردیفِ جدول، یک رکورد تکرارشونده است (حداکثر ردیف‌ها را پایین تنظیم کنید)." : "اگر value را ننویسید، خودکار ساخته می‌شود."}</p>
            </div>
          )}
          <div className="rounded-xl border border-slate-100 p-3">
            <p className="text-[10px] font-extrabold text-slate-500">اعتبارسنجی پیشرفته (سمت سرور اعمال می‌شود)</p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              <div><Label>حداقل طول متن</Label><Input dir="ltr" type="number" min={0} className="text-left font-num" value={form.minLength} onChange={e => setForm(f => ({ ...f, minLength: e.target.value }))} placeholder="—" /></div>
              <div><Label>حداکثر طول متن</Label><Input dir="ltr" type="number" min={1} className="text-left font-num" value={form.maxLength} onChange={e => setForm(f => ({ ...f, maxLength: e.target.value }))} placeholder="—" /></div>
              <div className="col-span-1"><Label>الگوی regex</Label><Input dir="ltr" className="text-left font-num" value={form.pattern} onChange={e => setForm(f => ({ ...f, pattern: e.target.value }))} placeholder="^09\d{9}$" /></div>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              <div><Label>حداقل مقدار عددی</Label><Input dir="ltr" type="number" className="text-left font-num" value={form.min} onChange={e => setForm(f => ({ ...f, min: e.target.value }))} placeholder="—" /></div>
              <div><Label>حداکثر مقدار عددی</Label><Input dir="ltr" type="number" className="text-left font-num" value={form.max} onChange={e => setForm(f => ({ ...f, max: e.target.value }))} placeholder="—" /></div>
              {form.type === "table" && <div><Label>حداکثر ردیف‌ها</Label><Input dir="ltr" type="number" min={1} max={100} className="text-left font-num" value={form.maxRows} onChange={e => setForm(f => ({ ...f, maxRows: e.target.value }))} /></div>}
            </div>
            {fields.filter(f => !editing || f.id !== editing.id).length > 0 && (
              <div className="mt-2 space-y-1.5">
                {([["visibleIfEnabled", "visibleIf", "این فیلد فقط وقتی نمایش داده شود که"], ["requiredIfEnabled", "requiredIf", "این فیلد فقط وقتی الزامی شود که"]] as const).map(([flag, key, label]) => (
                  <div key={key} className="rounded-lg bg-slate-50/60 p-2">
                    <label className="flex cursor-pointer items-center gap-2 text-[10px] font-semibold text-slate-500">
                      <input type="checkbox" className="h-3.5 w-3.5 accent-brand-700" checked={form[flag] as boolean} onChange={e => setForm(f => ({ ...f, [flag]: e.target.checked }))} />
                      {label}…
                    </label>
                    {form[flag] as boolean && (
                      <div className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                        <Select value={form[key].key} onChange={e => setForm(f => ({ ...f, [key]: { ...f[key], key: e.target.value } }))}>
                          <option value="">انتخاب فیلد مرجع…</option>
                          {fields.filter(f => !editing || f.id !== editing.id).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                        </Select>
                        <Select value={form[key].op} onChange={e => setForm(f => ({ ...f, [key]: { ...f[key], op: e.target.value as FieldCondition["op"] } }))}>
                          {CONDITION_OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </Select>
                        {form[key].op !== "filled"
                          ? <Input dir="ltr" className="text-left font-num" value={form[key].value} onChange={e => setForm(f => ({ ...f, [key]: { ...f[key], value: e.target.value } }))} placeholder="مقدار" />
                          : <span className="px-2 text-[9px] text-slate-400">هر مقداری</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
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
