"use client";
// Admin UI for the automation rule engine (P11): list / create / edit / toggle / delete rules.
// Rules only surface notifications — they never mutate business data by themselves.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, ToggleLeft, ToggleRight, Siren, Info } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Badge, Input, Label, Select, Modal, useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { RULE_TRIGGER_LABELS, ROLE_LABELS, type AutomationRule, type RuleTrigger, type RuleSeverity, type Role } from "@/lib/types";
import { BusinessTimeInput } from "@/components/ui/BusinessTimeInput";

const TRIGGERS = Object.entries(RULE_TRIGGER_LABELS) as [RuleTrigger, string][];
const THRESHOLD_UNIT: Record<RuleTrigger, string> = {
  stale_gps: "دقیقه", long_stop: "دقیقه", missed_visit: "دقیقه",
  pending_approval_hours: "ساعت", customer_inactive_days: "روز",
  credit_exceeded: "بدون آستانه (خودکار)", overdue_followup_days: "روز",
};
const SEVERITY_META: Record<RuleSeverity, { label: string; tone: string }> = {
  high: { label: "زیاد", tone: "bg-rose-50 text-rose-600 border-rose-200" },
  medium: { label: "متوسط", tone: "bg-amber-50 text-amber-600 border-amber-200" },
  low: { label: "کم", tone: "bg-slate-100 text-slate-500 border-slate-200" },
};
const ALL_ROLES: Role[] = ["general_manager", "sales_supervisor", "operations_manager", "visitor"];

const emptyForm = {
  name: "", trigger: "stale_gps" as RuleTrigger, enabled: true, threshold: 15,
  severity: "medium" as RuleSeverity, targetRoles: ["general_manager", "sales_supervisor"] as Role[],
  quietFrom: "", quietTo: "", cooldownMin: 60,
};

export function RulesManager() {
  const qc = useQueryClient();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AutomationRule | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ["automation-rules"],
    queryFn: () => api.get<AutomationRule[]>("/rules").then(r => r.data),
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["automation-rules"] });

  const openCreate = () => { setEditing(null); setForm(emptyForm); setModalOpen(true); };
  const openEdit = (r: AutomationRule) => {
    setEditing(r);
    setForm({
      name: r.name, trigger: r.trigger, enabled: r.enabled, threshold: r.threshold,
      severity: r.severity, targetRoles: [...r.targetRoles],
      quietFrom: r.quietHours?.from ?? "", quietTo: r.quietHours?.to ?? "", cooldownMin: r.cooldownMin,
    });
    setModalOpen(true);
  };

  const payload = () => ({
    name: form.name.trim(), trigger: form.trigger, enabled: form.enabled,
    threshold: form.trigger === "credit_exceeded" ? 0 : Number(form.threshold) || 0,
    severity: form.severity, targetRoles: form.targetRoles,
    quietHours: form.quietFrom && form.quietTo ? { from: form.quietFrom, to: form.quietTo } : null,
    cooldownMin: Number(form.cooldownMin) || 1,
  });

  const createMutation = useMutation({
    mutationFn: () => api.post("/rules", payload()),
    onSuccess: () => { toast("قاعده ساخته شد", "success"); setModalOpen(false); invalidate(); },
    onError: e => toast(e instanceof Error ? e.message : "خطا در ساخت قاعده", "error"),
  });
  const patchMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/rules/${editing!.id}`, body),
    onSuccess: () => { setModalOpen(false); invalidate(); },
    onError: e => toast(e instanceof Error ? e.message : "خطا در ذخیره قاعده", "error"),
  });
  const toggleMutation = useMutation({
    mutationFn: (r: AutomationRule) => api.patch(`/rules/${r.id}`, { enabled: !r.enabled }),
    onSuccess: () => invalidate(),
    onError: e => toast(e instanceof Error ? e.message : "خطا در تغییر وضعیت", "error"),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/rules/${id}`),
    onSuccess: () => { toast("قاعده حذف شد", "success"); invalidate(); },
    onError: e => toast(e instanceof Error ? e.message : "حذف قاعده ممکن نشد", "error"),
  });

  const submit = () => {
    if (form.name.trim().length < 2) { toast("نام قاعده را وارد کنید", "error"); return; }
    if (editing) patchMutation.mutate(payload()); else createMutation.mutate();
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex max-w-xl items-start gap-1.5 text-[10px] leading-5 text-slate-500">
          <Info size={12} className="mt-0.5 shrink-0 text-slate-400" />
          قاعده‌ها فقط اعلان می‌سازند (دادهٔ کسب‌وکار را تغییر نمی‌دهند). ارزیابی به‌صورت تنبل روی فید اعلان‌ها انجام می‌شود؛ در production این کار در یک worker/زمان‌بند Laravel اجرا می‌شود. اعلان‌های تکراری با «زمان خنک‌سازی» سرکوب می‌شوند.
        </p>
        <Button onClick={openCreate} className="gap-1.5 text-[11px]"><Plus size={14} />قاعدهٔ جدید</Button>
      </div>

      {isLoading && <p className="text-[11px] text-slate-400">در حال بارگذاری…</p>}
      <div className="space-y-2">
        {rules.map(r => (
          <div key={r.id} className={cn("flex flex-wrap items-center gap-2 rounded-2xl border p-3 transition-colors", r.enabled ? "border-slate-100 bg-white" : "border-dashed border-slate-200 bg-slate-50/50")}>
            <Siren size={16} className={r.enabled ? "text-rose-500" : "text-slate-300"} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] font-bold text-slate-700">{r.name}</p>
              <p className="mt-0.5 text-[9.5px] text-slate-400">
                {RULE_TRIGGER_LABELS[r.trigger]}
                {r.trigger !== "credit_exceeded" && <> · آستانه: {toFaDigits(r.threshold)} {THRESHOLD_UNIT[r.trigger]}</>}
                {" · "}خنک‌سازی: {toFaDigits(r.cooldownMin)} دقیقه
                {r.quietHours && <> · سکوت {r.quietHours.from} تا {r.quietHours.to}</>}
              </p>
            </div>
            <Badge className={cn("border text-[9px]", SEVERITY_META[r.severity].tone)}>{SEVERITY_META[r.severity].label}</Badge>
            <button onClick={() => toggleMutation.mutate(r)} title={r.enabled ? "غیرفعال‌سازی" : "فعال‌سازی"} className="text-slate-400 hover:text-brand-700">
              {r.enabled ? <ToggleRight size={22} className="text-brand-600" /> : <ToggleLeft size={22} />}
            </button>
            <button onClick={() => openEdit(r)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="ویرایش"><Pencil size={14} /></button>
            <button onClick={() => { if (window.confirm(`قاعدهٔ «${r.name}» حذف شود؟`)) deleteMutation.mutate(r.id); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="حذف"><Trash2 size={14} /></button>
          </div>
        ))}
        {!isLoading && rules.length === 0 && <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-[11px] text-slate-400">هنوز قاعده‌ای تعریف نشده است.</p>}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "ویرایش قاعده" : "قاعدهٔ جدید"}>
        <div className="space-y-2.5">
          <div><Label>نام قاعده *</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="مثلاً: GPS بی‌دادهٔ ویزیتورهای فعال" autoFocus /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>نوع تریگر</Label><Select value={form.trigger} onChange={e => setForm(f => ({ ...f, trigger: e.target.value as RuleTrigger }))}>{TRIGGERS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
            <div><Label>شدت</Label><Select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value as RuleSeverity }))}><option value="high">زیاد</option><option value="medium">متوسط</option><option value="low">کم</option></Select></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>آستانه {form.trigger !== "credit_exceeded" && <span className="text-slate-400">({THRESHOLD_UNIT[form.trigger]})</span>}</Label>
              <Input dir="ltr" type="number" min={0} className="text-left font-num" value={String(form.threshold)} disabled={form.trigger === "credit_exceeded"} onChange={e => setForm(f => ({ ...f, threshold: Number(e.target.value) }))} />
            </div>
            <div><Label>خنک‌سازی (دقیقه)</Label><Input dir="ltr" type="number" min={1} className="text-left font-num" value={String(form.cooldownMin)} onChange={e => setForm(f => ({ ...f, cooldownMin: Number(e.target.value) }))} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <BusinessTimeInput label="ساعت سکوت از (اختیاری)" value={form.quietFrom} onChange={quietFrom => setForm(f => ({ ...f, quietFrom }))} min="00:00" max="23:59" className="[&>div>div:last-child]:hidden" />
            <BusinessTimeInput label="تا" value={form.quietTo} onChange={quietTo => setForm(f => ({ ...f, quietTo }))} min="00:00" max="23:59" className="[&>div>div:last-child]:hidden" />
          </div>
          <div>
            <Label>نقش‌های مخاطب اعلان</Label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {ALL_ROLES.map(role => {
                const on = form.targetRoles.includes(role);
                return <button key={role} type="button" onClick={() => setForm(f => ({ ...f, targetRoles: on ? f.targetRoles.filter(r => r !== role) : [...f.targetRoles, role] }))} className={cn("rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors", on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-400 hover:border-slate-300")}>{ROLE_LABELS[role]}</button>;
              })}
            </div>
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2">
            <span className="text-[11px] font-semibold text-slate-600">قاعده فعال باشد</span>
            <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={form.enabled} onChange={e => setForm(f => ({ ...f, enabled: e.target.checked }))} />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>انصراف</Button>
            <Button onClick={submit} disabled={createMutation.isPending || patchMutation.isPending}>ذخیره</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
