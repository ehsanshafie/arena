"use client";
import { useMemo, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Users, UserPlus, Search, Phone, Target, CheckCircle2, MapPin, X } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Button, Card, CardHeader, Badge, Avatar, Modal, Input, Select, Label, DemoBadge, useToast, EmptyState } from "@/components/ui";
import { toFaDigits, cn } from "@/lib/format";
import { VISITOR_STATUS_LABELS, type User, type Territory } from "@/lib/types";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";

function statusTone(s: string): "green" | "rose" | "sky" | "amber" | "slate" | "violet" {
  switch (s) {
    case "moving": case "online": return "green";
    case "at_customer": return "sky";
    case "on_break": return "amber";
    case "offline": case "gps_disabled": return "rose";
    case "shift_completed": return "violet";
    default: return "slate";
  }
}

function VisitorsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const access = useAccess();
  const canEditVisitors = access.canEdit("visitors");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", supervisorId: "", dailyTarget: 8, territoryIds: [] as string[] });

  const { data: visitors = [], isLoading } = useQuery({ queryKey: ["visitors-all"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: territories = [] } = useQuery({ queryKey: ["territories"], queryFn: () => api.get<Territory[]>("/territories").then(r => r.data) });

  const filtered = useMemo(() => visitors.filter(v => {
    if (status && v.status !== status) return false;
    if (q) { const nq = q.trim(); if (!(v.name.includes(nq) || v.phone.includes(nq))) return false; }
    return true;
  }), [visitors, status, q]);

  const createMutation = useMutation({
    mutationFn: () => api.post("/visitors", { ...form, supervisorId: form.supervisorId || null }),
    onSuccess: () => { toast("ویزیتور جدید ثبت شد (نمایشی)", "success"); setCreateOpen(false); setForm({ name: "", phone: "", supervisorId: "", dailyTarget: 8, territoryIds: [] }); qc.invalidateQueries({ queryKey: ["visitors-all"] }); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ثبت ویزیتور", "error"),
  });

  const counts = useMemo(() => ({
    total: visitors.length,
    moving: visitors.filter(v => v.status === "moving").length,
    atCustomer: visitors.filter(v => v.status === "at_customer").length,
    offline: visitors.filter(v => v.status === "offline" || v.status === "gps_disabled").length,
  }), [visitors]);

  const columns: ColumnDef<User>[] = useMemo(() => [
    { accessorKey: "name", header: ({ column }) => <SortableHeader label="ویزیتور" column={column} />,
      cell: ({ row }) => (
        <Link href={`/visitors/${row.original.id}`} className="flex items-center gap-2">
          <Avatar name={row.original.name} initials={row.original.initials} color={row.original.avatarColor} size={32} />
          <span><span className="block text-[11px] font-bold text-slate-800 hover:text-brand-700">{row.original.name}</span>
            <span className="flex items-center gap-1 text-[9px] text-slate-400 font-num" dir="ltr"><Phone size={9} />{row.original.phone}</span></span>
        </Link>
      ) },
    { id: "status", accessorKey: "status", header: "وضعیت",
      cell: ({ row }) => <Badge tone={statusTone(row.original.status)}>{VISITOR_STATUS_LABELS[row.original.status]}</Badge> },
    { id: "territory", header: "قلمرو",
      cell: ({ row }) => <span className="text-[10px] text-slate-500">{territories.filter(t => row.original.territoryIds.includes(t.id)).map(t => t.name.split(" ")[0]).join("، ") || "—"}</span> },
    { accessorKey: "dailyTarget", header: ({ column }) => <SortableHeader label="تارگت روزانه" column={column} />,
      cell: ({ row }) => <span className="flex items-center gap-1 font-num text-slate-600"><Target size={11} className="text-amber-500" />{toFaDigits(row.original.dailyTarget)} ویزیت</span> },
    { id: "actions", header: "",
      cell: ({ row }) => <Link href={`/visitors/${row.original.id}`}><Button size="sm" variant="secondary">پرونده</Button></Link> },
  ], [territories]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Users size={20} className="text-brand-700" />مدیریت ویزیتورها</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{toFaDigits(counts.total)} ویزیتور فعال · <DemoBadge className="mr-1" /> دادهٔ نمایشی</p>
        </div>
        {canEditVisitors && <Button onClick={() => setCreateOpen(true)}><UserPlus size={16} />ویزیتور جدید</Button>}
      </div>

      {/* Mini KPIs */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "در حال حرکت", value: counts.moving, icon: MapPin, cls: "text-emerald-600 bg-emerald-50" },
          { label: "در محل مشتری", value: counts.atCustomer, icon: CheckCircle2, cls: "text-sky-600 bg-sky-50" },
          { label: "آفلاین / بدون GPS", value: counts.offline, icon: X, cls: "text-rose-600 bg-rose-50" },
          { label: "کل تیم فروش", value: counts.total, icon: Users, cls: "text-brand-700 bg-brand-50" },
        ].map(x => (
          <Card key={x.label} className="flex items-center gap-3 p-3">
            <div className={cn("grid h-10 w-10 place-items-center rounded-xl", x.cls)}><x.icon size={18} /></div>
            <div><div className="text-lg font-extrabold text-slate-800 font-num">{toFaDigits(x.value)}</div><div className="text-[10px] font-semibold text-slate-500">{x.label}</div></div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="فهرست ویزیتورها" subtitle="جستجو، فیلتر و مرتب‌سازی" icon={Users} />
        <DataTable
          data={filtered} columns={columns} isLoading={isLoading}
          emptyTitle="ویزیتوری یافت نشد" emptyHint="فیلتر یا عبارت جستجو را تغییر دهید."
          toolbar={
            <>
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input value={q} onChange={e => setQ(e.target.value)} placeholder="جستجو با نام یا شماره موبایل..." className="pr-8" aria-label="جستجوی ویزیتور" />
              </div>
              <Select value={status} onChange={e => setStatus(e.target.value)} className="w-40" aria-label="فیلتر وضعیت">
                <option value="">همه وضعیت‌ها</option>
                {Object.entries(VISITOR_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </>
          }
        />
      </Card>

      {/* Create visitor modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="ثبت ویزیتور جدید"
        footer={<><Button variant="secondary" onClick={() => setCreateOpen(false)}>انصراف</Button><Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending || !form.name || !/^09\d{9}$/.test(form.phone)}>ثبت ویزیتور</Button></>}>
        <div className="space-y-3">
          <div><Label>نام و نام خانوادگی *</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="مثال: رضا احمدی" /></div>
          <div><Label>شماره موبایل *</Label><Input dir="ltr" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="0912xxxxxxx" className="text-left" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>سرپرست فروش</Label>
              <Select value={form.supervisorId} onChange={e => setForm(f => ({ ...f, supervisorId: e.target.value }))}>
                <option value="">بدون سرپرست</option>
                <option value="user-sup-01">امیرحسین کریمی</option>
                <option value="user-sup-02">سعید مرادی</option>
                <option value="user-sup-03">یاشار سلطانی</option>
              </Select>
            </div>
            <div><Label>تارگت روزانه (ویزیت)</Label><Input dir="ltr" type="number" min={0} max={50} value={form.dailyTarget} onChange={e => setForm(f => ({ ...f, dailyTarget: Number(e.target.value) }))} className="text-left" /></div>
          </div>
          <div><Label>قلمروهای تحت پوشش</Label>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-100 p-2">
              {territories.map(t => (
                <button key={t.id} type="button" onClick={() => setForm(f => ({ ...f, territoryIds: f.territoryIds.includes(t.id) ? f.territoryIds.filter(x => x !== t.id) : [...f.territoryIds, t.id] }))}
                  className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors", form.territoryIds.includes(t.id) ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-500 hover:border-brand-400")}>
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function VisitorsPage() {
  return <Suspense fallback={<div className="p-8 text-center text-slate-400">در حال بارگذاری…</div>}><VisitorsPageInner /></Suspense>;
}
