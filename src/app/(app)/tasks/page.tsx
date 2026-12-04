"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ListTodo, Plus, CheckCircle2, RotateCcw, AlertOctagon, UserRound, Building2, CalendarDays, Flag,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { can } from "@/lib/permissions";
import { Button, Card, Badge, Modal, Input, Label, Select, Textarea, useToast, Spinner } from "@/components/ui";
import { cn, formatJalali, toFaDigits } from "@/lib/format";
import { TASK_STATUS_LABELS, TASK_PRIORITY_LABELS, type Task, type User, type Customer, type TaskStatus, type TaskPriority } from "@/lib/types";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";
import { shiftDateKey, todayKey } from "@/lib/jalali";

const COLUMNS: Array<{ key: TaskStatus; label: string; tone: string; dot: string }> = [
  { key: "open", label: "باز", tone: "border-slate-200", dot: "bg-slate-400" },
  { key: "in_progress", label: "در حال انجام", tone: "border-sky-200", dot: "bg-sky-500" },
  { key: "overdue", label: "سررسید گذشته", tone: "border-rose-200", dot: "bg-rose-500" },
  { key: "done", label: "انجام‌شده", tone: "border-emerald-200", dot: "bg-emerald-500" },
];
const PRIORITY_DOT: Record<TaskPriority, string> = { low: "bg-slate-300", medium: "bg-sky-400", high: "bg-amber-400", urgent: "bg-rose-500" };

export default function TasksPage() {
  const qc = useQueryClient();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const canManageTasks = access.canEdit("tasks");
  const isVisitor = user?.role === "visitor";
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [visitorFilter, setVisitorFilter] = useState("");
  const [form, setForm] = useState({ title: "", description: "", visitorId: "", customerId: "", priority: "medium" as TaskPriority, dueDate: shiftDateKey(todayKey(), 2) });

  const { data: tasks = [], isLoading } = useQuery({ queryKey: ["tasks-all", isVisitor ? user?.id : "all"], queryFn: () => api.get<Task[]>("/tasks", { per_page: 200, visitor_id: isVisitor ? user?.id : undefined }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: customers = [] } = useQuery({ queryKey: ["customers-lite"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const visitorName = useMemo(() => new Map(visitors.map(v => [v.id, v.name])), [visitors]);
  const customerName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers]);

  const filtered = useMemo(() => tasks.filter(t => !visitorFilter || t.visitorId === visitorFilter), [tasks, visitorFilter]);

  const toggle = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => api.patch(`/tasks/${id}`, { status }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["tasks-all"] }); void qc.invalidateQueries({ queryKey: ["visitor-dashboard"] }); },
    onError: () => toast("خطا در بروزرسانی وظیفه", "error"),
  });
  const createMutation = useMutation({
    mutationFn: () => api.post("/tasks", { ...form, customerId: form.customerId || null }),
    onSuccess: () => { toast("وظیفه ثبت شد", "success"); setCreateOpen(false); setForm(f => ({ ...f, title: "", description: "", customerId: "" })); qc.invalidateQueries({ queryKey: ["tasks-all"] }); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ثبت وظیفه", "error"),
  });

  if (isLoading) return <Spinner label="در حال بارگذاری وظایف…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><ListTodo size={20} className="text-brand-700" />وظایف و پیگیری‌ها</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">پیگیری تعهدات میدانی، سررسیدها و ارجاعات</p>
        </div>
        <div className="flex items-center gap-2">
          {!isVisitor && <Select value={visitorFilter} onChange={e => setVisitorFilter(e.target.value)} className="w-44" aria-label="فیلتر ویزیتور">
            <option value="">همه ویزیتورها</option>
            {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </Select>}
          {canManageTasks && <Button onClick={() => setCreateOpen(true)}><Plus size={15} />وظیفه جدید</Button>}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(col => {
          const items = filtered.filter(t => t.status === col.key);
          return (
            <div key={col.key} className={cn("rounded-2xl border bg-slate-50/60", col.tone)}>
              <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
                <span className="flex items-center gap-2 text-[12px] font-extrabold text-slate-700"><span className={cn("h-2 w-2 rounded-full", col.dot)} />{col.label}</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-slate-500 font-num">{toFaDigits(items.length)}</span>
              </div>
              <div className="max-h-[62vh] space-y-2 overflow-y-auto p-2">
                {items.map(t => {
                  const overdue = t.status === "overdue";
                  return (
                    <div key={t.id} className="rounded-xl border border-slate-100 bg-white p-2.5 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/tasks/${t.id}`} className="text-[11px] font-bold leading-5 text-brand-700 hover:underline">{t.title}</Link>
                        <span title={`اولویت: ${TASK_PRIORITY_LABELS[t.priority]}`}><Flag size={12} className={PRIORITY_DOT[t.priority].replace("bg-", "text-")} /></span>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[9px] text-slate-400">
                        <p className="flex items-center gap-1"><UserRound size={9} />{visitorName.get(t.visitorId)}</p>
                        {t.customerId && <p className="flex items-center gap-1"><Building2 size={9} /><span className="truncate">{customerName.get(t.customerId)}</span></p>}
                        <p className={cn("flex items-center gap-1 font-num", overdue && "font-extrabold text-rose-600")}>{overdue && <AlertOctagon size={9} />}<CalendarDays size={9} />{formatJalali(t.dueDate)}</p>
                      </div>
                      <div className="mt-2 flex justify-end">
                        {t.status === "done"
                          ? <button onClick={() => toggle.mutate({ id: t.id, status: "open" })} className="flex items-center gap-1 text-[9px] font-bold text-slate-400 hover:text-slate-600"><RotateCcw size={10} />بازگشایی</button>
                          : <button onClick={() => toggle.mutate({ id: t.id, status: "done" })} className="flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100"><CheckCircle2 size={10} />انجام شد</button>}
                      </div>
                    </div>
                  );
                })}
                {!items.length && <p className="py-6 text-center text-[9.5px] text-slate-300">وظیفه‌ای در این ستون نیست</p>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="وظیفه جدید"
        footer={<><Button variant="secondary" onClick={() => setCreateOpen(false)}>انصراف</Button><Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending || form.title.trim().length < 3 || !form.visitorId}>ثبت وظیفه</Button></>}>
        <div className="space-y-3">
          <div><Label>عنوان وظیفه *</Label><Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="مثال: پیگیری سفارش #۱۲۳۴ از فروشگاه رفیعی" autoFocus /></div>
          <div><Label>شرح</Label><Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>ویزیتور مسئول *</Label><Select value={form.visitorId} onChange={e => setForm(f => ({ ...f, visitorId: e.target.value }))}><option value="">انتخاب…</option>{visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></div>
            <div><Label>مشتری مرتبط</Label><Select value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))}><option value="">بدون مشتری</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>اولویت</Label><Select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value as TaskPriority }))}>{Object.entries(TASK_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
            <JalaliDatePicker label="سررسید" value={form.dueDate} onChange={dueDate => setForm(f => ({ ...f, dueDate }))} required />
          </div>
        </div>
      </Modal>
    </div>
  );
}
