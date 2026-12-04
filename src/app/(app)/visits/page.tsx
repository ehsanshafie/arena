"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ClipboardCheck, Search, CalendarDays, Table2, Plus, PlayCircle, CheckCircle2, XCircle, MapPin, FileText,
} from "lucide-react";
import { api, ApiError } from "@/infrastructure/api/client";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { businessTimeToIso } from "@/lib/visit-planning";
import { tehranDateKey } from "@/lib/attendance";
import { outbox } from "@/lib/offline-outbox";
import { businessWeekDays } from "@/lib/calendar";
import { VisitFormFillModal, type FillVisitRef } from "@/components/visits/VisitFormFillModal";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Button, Card, CardHeader, Badge, Select, Input, Modal, Label, DemoBadge, useToast } from "@/components/ui";
import { cn, formatJalali, toFaDigits, formatTime } from "@/lib/format";
import { VISIT_STATUS_LABELS, type Visit, type User, type Customer } from "@/lib/types";

const statusTone = (s: string) => s === "completed" ? "green" : s === "missed" || s === "cancelled" ? "rose" : s === "in_progress" ? "sky" : "amber";

function VisitsPageInner() {
  const searchParams = useSearchParams();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const canEditVisits = access.canEdit("visits");
  const canReportVisit = access.canEdit("visit_reports");
  const isVisitor = user?.role === "visitor";
  const qc = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<"table" | "week">("table");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [visitorId, setVisitorId] = useState("");
  const [newOpen, setNewOpen] = useState(Boolean(searchParams.get("new")));
  const [fillVisit, setFillVisit] = useState<FillVisitRef | null>(null);
  const [form, setForm] = useState({ visitorId: "", customerId: searchParams.get("new") ?? "", plannedAt: tehranDateKey(new Date()) + "T09:30", purpose: "بازدید روزانه" });

  const { data: visits = [], isLoading } = useQuery({ queryKey: ["visits-all", isVisitor ? user?.id : "all"], queryFn: () => api.get<Visit[]>("/visits", { per_page: 200, visitor_id: isVisitor ? user?.id : undefined }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: customers = [] } = useQuery({ queryKey: ["customers-lite"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const customerName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers]);
  const visitorName = useMemo(() => new Map(visitors.map(v => [v.id, v.name])), [visitors]);

  const filtered = useMemo(() => visits.filter(v => {
    if (status && v.status !== status) return false;
    if (visitorId && v.visitorId !== visitorId) return false;
    if (q.trim()) {
      const hay = `${customerName.get(v.customerId) ?? ""} ${visitorName.get(v.visitorId) ?? ""} ${v.purpose} ${v.result ?? ""}`;
      if (!hay.includes(q.trim())) return false;
    }
    return true;
  }), [visits, status, visitorId, q, customerName, visitorName]);

  const counts = useMemo(() => ({
    planned: visits.filter(v => v.status === "planned" || v.status === "assigned").length,
    inProgress: visits.filter(v => v.status === "in_progress").length,
    completed: visits.filter(v => v.status === "completed").length,
    missed: visits.filter(v => v.status === "missed" || v.status === "cancelled").length,
  }), [visits]);

  const createMutation = useMutation({
    mutationFn: () => {
      const plannedAt = businessTimeToIso(form.plannedAt.slice(0,10), form.plannedAt.slice(11,16));
      if (!plannedAt) throw new Error("تاریخ یا ساعت مراجعه معتبر نیست");
      return api.post("/visits", { ...form, visitorId: isVisitor ? user!.id : form.visitorId, plannedAt });
    },
    onSuccess: () => { toast("ویزیت برنامه‌ریزی شد", "success"); setNewOpen(false); qc.invalidateQueries({ queryKey: ["visits-all"] }); qc.invalidateQueries({ queryKey: ["visitor-dashboard"] }); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ثبت ویزیت", "error"),
  });
  const patchMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/visits/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["visits-all"] }); qc.invalidateQueries({ queryKey: ["visitor-dashboard"] }); toast("وضعیت ویزیت بروزرسانی شد", "success"); },
    onError: (e, vars) => {
      // Network blip + «تکمیل» → durable queue instead of losing the completion
      const isNetwork = (e instanceof ApiError && e.status === 0)
        || (!(e instanceof ApiError) && (e instanceof TypeError || (e instanceof Error && /fetch|network|failed/i.test(e.message))));
      if (isNetwork && vars.status === "completed") {
        void (async () => {
          try {
            await outbox.add({ kind: "visit.complete", clientRequestId: `visit-${vars.id}-${Date.now()}`, payload: { visitId: vars.id } });
            toast("اتصال برقرار نیست؛ تکمیل ویزیت در صف همگام‌سازی قرار گرفت", "info");
          } catch (storageErr) {
            toast(`ذخیره‌سازی محلی هم ناموفق بود (${storageErr instanceof Error ? storageErr.message : "خطای ناشناخته"})؛ تکمیل ویزیت ثبت نشد`, "error");
          }
        })();
        return;
      }
      toast("خطا در بروزرسانی", "error");
    },
  });

  const columns: ColumnDef<Visit>[] = useMemo(() => [
    { accessorKey: "plannedAt", header: ({ column }) => <SortableHeader label="زمان برنامه" column={column} />,
      cell: ({ row }) => <span className="font-num text-[11px] text-slate-600">{formatJalali(row.original.plannedAt, true)}</span> },
    { id: "customer", header: "مشتری", meta: { mobilePrimary: true }, cell: ({ row }) => <Link href={`/visits/${row.original.id}`} className="text-[11px] font-bold text-slate-700 hover:text-brand-700">{customerName.get(row.original.customerId) ?? row.original.customerId}</Link> },
    { id: "visitor", header: "ویزیتور", cell: ({ row }) => isVisitor ? <span className="text-[11px] text-slate-600">{user?.name}</span> : <Link href={`/visitors/${row.original.visitorId}`} className="text-[11px] text-slate-600 hover:text-brand-700">{visitorName.get(row.original.visitorId)}</Link> },
    { accessorKey: "purpose", header: "هدف", cell: ({ row }) => <span className="text-[10px] text-slate-500">{row.original.purpose}</span> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => <Badge tone={statusTone(row.original.status)}>{VISIT_STATUS_LABELS[row.original.status]}</Badge> },
    { id: "actions", header: "اقدام سریع", cell: ({ row }) => {
      const s = row.original.status;
      if (isVisitor) return <Link href={`/visits/${row.original.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-brand-50 px-3 text-xs font-bold text-brand-800 hover:bg-brand-100">{s === "in_progress" ? "ادامه و ثبت نتیجه" : "جزئیات مراجعه"}</Link>;
      if (s === "planned" || s === "assigned") return <div className="flex gap-1"><Button size="sm" variant="secondary" onClick={() => patchMutation.mutate({ id: row.original.id, status: "in_progress" })}><PlayCircle size={12} />شروع</Button><Button size="sm" variant="ghost" title="عدم مراجعه" onClick={() => patchMutation.mutate({ id: row.original.id, status: "missed" })}><XCircle size={12} className="text-rose-500" /></Button></div>;
      if (s === "in_progress") return <div className="flex gap-1"><Button size="sm" variant="success" onClick={() => patchMutation.mutate({ id: row.original.id, status: "completed" })}><CheckCircle2 size={12} />تکمیل</Button><Button size="sm" variant="secondary" title="ثبت گزارش فرم ویزیت" onClick={() => setFillVisit({ id: row.original.id, customerId: row.original.customerId, customerName: customerName.get(row.original.customerId) })}><FileText size={12} />فرم گزارش</Button></div>;
      if (s === "completed") return <Button size="sm" variant="ghost" title="ثبت گزارش فرم ویزیت" onClick={() => setFillVisit({ id: row.original.id, customerId: row.original.customerId, customerName: customerName.get(row.original.customerId) })}><FileText size={12} />فرم گزارش</Button>;
      return <span className="text-[10px] text-slate-300">—</span>;
    } },
  ], [customerName, visitorName, patchMutation, isVisitor, user?.name]);

  // Week calendar data
  const weekDays = useMemo(() => businessWeekDays(), []);
  const visitsOn = (d: string) => filtered.filter(v => tehranDateKey(new Date(v.plannedAt)) === d);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><ClipboardCheck size={20} className="text-brand-700" />ویزیت‌ها و فعالیت‌ها</h1>
          <ReadOnlyNotice feature="visits" className="mt-2" />
          <p className="mt-0.5 text-[11px] text-slate-500">برنامه‌ریزی، شروع و ثبت نتیجه ویزیت‌های میدانی · <DemoBadge className="mr-1" /></p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {([["table", "جدول", Table2], ["week", "تقویم هفتگی", CalendarDays]] as const).map(([key, label, Icon]) => (
              <button key={key} onClick={() => setView(key)} className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors", view === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}><Icon size={13} />{label}</button>
            ))}
          </div>
          <Link href="/visit-planner" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand-700 px-3 text-xs font-bold text-white"><CalendarDays size={15} />تقویم و برنامه‌ریزی</Link>
          {canEditVisits && <Button variant="secondary" onClick={() => setNewOpen(true)}><Plus size={15} />ویزیت تکی</Button>}
        </div>
      </div>

      {/* Status summary */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "برنامه‌ریزی‌شده", value: counts.planned, cls: "text-amber-700 bg-amber-50" },
          { label: "در حال انجام", value: counts.inProgress, cls: "text-sky-700 bg-sky-50" },
          { label: "تکمیل‌شده", value: counts.completed, cls: "text-emerald-700 bg-emerald-50" },
          { label: "از دست رفته / لغو", value: counts.missed, cls: "text-rose-700 bg-rose-50" },
        ].map(x => (
          <Card key={x.label} className="flex items-center justify-between p-3">
            <div><div className="text-lg font-extrabold text-slate-800 font-num">{toFaDigits(x.value)}</div><div className="text-[10px] font-semibold text-slate-500">{x.label}</div></div>
            <span className={cn("h-2.5 w-2.5 rounded-full", x.cls)} />
          </Card>
        ))}
      </div>

      {view === "table" ? (
        <Card>
          <CardHeader title="فهرست ویزیت‌ها" subtitle={isVisitor ? "برای ثبت نتیجه و پیگیری، جزئیات مراجعه را باز کنید" : "اقدام سریع: شروع / تکمیل / عدم مراجعه"} icon={ClipboardCheck} />
          <DataTable
            data={filtered} columns={columns} isLoading={isLoading}
            emptyTitle="ویزیتی یافت نشد" emptyHint="فیلترها را تغییر دهید."
            toolbar={
              <>
                <div className="relative min-w-52 flex-1">
                  <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input value={q} onChange={e => setQ(e.target.value)} placeholder="جستجو: مشتری، ویزیتور، هدف..." className="pr-8" />
                </div>
                <Select value={status} onChange={e => setStatus(e.target.value)} className="w-40" aria-label="وضعیت">
                  <option value="">همه وضعیت‌ها</option>
                  {Object.entries(VISIT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                {!isVisitor && <Select value={visitorId} onChange={e => setVisitorId(e.target.value)} className="w-40" aria-label="ویزیتور">
                  <option value="">همه ویزیتورها</option>
                  {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </Select>}
              </>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="تقویم هفتگی ویزیت‌ها" subtitle="هفته جاری (شنبه تا جمعه)" icon={CalendarDays} />
          <div className="space-y-2.5 p-3 sm:p-4 xl:hidden">
            {weekDays.map(d => {
              const dayVisits = visitsOn(d);
              const isToday = d === tehranDateKey(new Date());
              return <section key={d} className={cn("rounded-xl border p-3", isToday ? "border-brand-200 bg-brand-50/40" : "border-slate-100 bg-white")}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><span className="text-xs font-extrabold text-slate-700">{new Intl.DateTimeFormat("fa-IR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}</span><span className="text-[10px] text-slate-400">{formatJalali(d)}</span></div>
                  <Badge tone={dayVisits.length ? "sky" : "slate"}>{toFaDigits(dayVisits.length)} ویزیت</Badge>
                </div>
                {dayVisits.length ? <div className="space-y-2">
                  {dayVisits.map(v => <Link href={`/visits/${v.id}`} key={v.id} className="flex min-h-14 items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 hover:bg-brand-50">
                    <span className="w-11 shrink-0 text-[10px] font-bold text-slate-500 font-num">{formatTime(v.plannedAt)}</span>
                    <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold text-slate-700">{customerName.get(v.customerId) ?? v.customerId}</p><p className="truncate text-[9px] text-slate-400">{visitorName.get(v.visitorId)}</p></div>
                    <Badge tone={statusTone(v.status)}>{VISIT_STATUS_LABELS[v.status]}</Badge>
                  </Link>)}
                </div> : <p className="py-1 text-[10px] text-slate-400">برای این روز ویزیتی برنامه‌ریزی نشده است.</p>}
              </section>;
            })}
          </div>
          <div className="hidden min-w-[900px] grid-cols-7 divide-x divide-x-reverse divide-slate-100 xl:grid">
            {weekDays.map(d => {
              const dayVisits = visitsOn(d);
              const isToday = d === tehranDateKey(new Date());
              return (
                <div key={d} className={cn("min-h-64 p-2", isToday && "bg-brand-50/40")}>
                  <div className="mb-2 border-b border-slate-100 pb-1.5 text-center">
                    <div className="text-[10px] font-extrabold text-slate-500">{new Intl.DateTimeFormat("fa-IR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}</div>
                    <div className={cn("text-[11px] font-extrabold font-num", isToday ? "text-brand-700" : "text-slate-700")}>{formatJalali(d)}</div>
                  </div>
                  <div className="space-y-1.5">
                    {dayVisits.map(v => (
                      <div key={v.id} className="rounded-lg border border-slate-100 bg-white p-1.5 shadow-sm">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-bold text-slate-400 font-num">{formatTime(v.plannedAt)}</span>
                          <Badge tone={statusTone(v.status)} className="scale-90">{VISIT_STATUS_LABELS[v.status]}</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-[9px] font-semibold text-slate-700" title={customerName.get(v.customerId)}>{customerName.get(v.customerId) ?? v.customerId}</p>
                        <p className="truncate text-[8px] text-slate-400" title={visitorName.get(v.visitorId)}>{visitorName.get(v.visitorId)}</p>
                      </div>
                    ))}
                    {!dayVisits.length && <p className="py-4 text-center text-[9px] text-slate-300">بدون ویزیت</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <VisitFormFillModal visit={fillVisit} onClose={() => setFillVisit(null)} />

      {/* New visit modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="برنامه‌ریزی ویزیت جدید"
        footer={<><Button variant="secondary" onClick={() => setNewOpen(false)}>انصراف</Button><Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending || (!isVisitor && !form.visitorId) || !form.customerId}>ثبت ویزیت</Button></>}>
        <div className="space-y-3">
          <div>
            <Label>ویزیتور *</Label>
            <Select value={isVisitor ? user!.id : form.visitorId} disabled={isVisitor} onChange={e => setForm(f => ({ ...f, visitorId: e.target.value }))}>
              <option value="">انتخاب ویزیتور…</option>
              {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>مشتری *</Label>
            <Select value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))}>
              <option value="">انتخاب مشتری…</option>
              {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>تاریخ و ساعت برنامه</Label>
            <Input type="datetime-local" dir="ltr" className="text-left font-num" value={form.plannedAt} onChange={e => setForm(f => ({ ...f, plannedAt: e.target.value }))} />
          </div>
          <div>
            <Label>هدف ویزیت</Label>
            <Select value={form.purpose} onChange={e => setForm(f => ({ ...f, purpose: e.target.value }))}>
              {["بازدید روزانه", "پیگیری سفارش", "معرفی محصول جدید", "تسویه حساب", "نمونه‌گذاری کالا", "بررسی موجودی", "ثبت سفارش پروژه"].map(p => <option key={p} value={p}>{p}</option>)}
            </Select>
          </div>
          {form.customerId && <p className="flex items-center gap-1 text-[9px] text-slate-400"><MapPin size={10} />موقعیت مشتری در نقشه عملیات نمایش داده می‌شود.</p>}
        </div>
      </Modal>
    </div>
  );
}

export default function VisitsPage() {
  return <Suspense fallback={<div className="p-8 text-center text-slate-400">در حال بارگذاری…</div>}><VisitsPageInner /></Suspense>;
}
