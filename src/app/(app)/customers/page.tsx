"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, UserPlus, Search, FileDown, MapPin, Phone, AlertTriangle } from "lucide-react";
import { api, ApiError } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Button, Card, CardHeader, Badge, Select, Input, Modal, Label, DemoBadge, useToast } from "@/components/ui";
import { formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { CUSTOMER_CATEGORIES } from "@/infrastructure/mock/reference-data";
import type { Customer, Territory, User } from "@/lib/types";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";

const STATUS_LABEL: Record<string, { label: string; tone: "green" | "amber" | "slate" }> = {
  active: { label: "فعال", tone: "green" },
  prospect: { label: "بالقوه", tone: "amber" },
  inactive: { label: "غیرفعال", tone: "slate" },
};

function CustomersPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [visitorId, setVisitorId] = useState("");
  const [status, setStatus] = useState("");
  const access = useAccess();
  const canCreate = access.canEdit("customer_create");
  const showLedger = access.canView("customer_ledger");
  const [createOpen, setCreateOpen] = useState(false);
  const [dupWarning, setDupWarning] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "", category: CUSTOMER_CATEGORIES[0], contactPerson: "", phone: "", address: "",
    territoryId: "", assignedVisitorId: "", lat: "", lng: "",
  });

  const { data: customers = [], isLoading } = useQuery({ queryKey: ["customers-all"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const { data: territories = [] } = useQuery({ queryKey: ["territories"], queryFn: () => api.get<Territory[]>("/territories").then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });

  const filtered = useMemo(() => customers.filter(c => {
    if (category && c.category !== category) return false;
    if (territoryId && c.territoryId !== territoryId) return false;
    if (visitorId && c.assignedVisitorId !== visitorId) return false;
    if (status && c.status !== status) return false;
    if (q.trim()) {
      const nq = q.trim();
      const hay = `${c.name} ${c.contactPerson} ${c.address} ${c.phones.join(" ")}`;
      if (!hay.includes(nq)) return false;
    }
    return true;
  }), [customers, category, territoryId, visitorId, status, q]);

  const createMutation = useMutation({
    mutationFn: (bypassDuplicateCheck: boolean) => api.post<Customer>("/customers", {
      name: form.name, category: form.category, contactPerson: form.contactPerson,
      phones: [form.phone], address: form.address,
      lat: form.lat ? Number(form.lat) : null, lng: form.lng ? Number(form.lng) : null,
      territoryId: form.territoryId || null, assignedVisitorId: form.assignedVisitorId || null,
      bypassDuplicateCheck,
    }),
    onSuccess: (res) => { toast("مشتری با موفقیت ثبت شد", "success"); setCreateOpen(false); setDupWarning(null); qc.invalidateQueries({ queryKey: ["customers-all"] }); router.push(`/customers/${res.data.id}`); },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "DUPLICATE_PHONE") setDupWarning(e.message);
      else toast(e instanceof Error ? e.message : "خطا در ثبت مشتری", "error");
    },
  });

  const exportCsv = () => {
    const header = "نام,دسته‌بندی,شخص رابط,تلفن,آدرس,قلمرو,وضعیت,مانده‌حساب (تومان),خرید کل (تومان)";
    const rows = filtered.map(c => [
      c.name, c.category, c.contactPerson, c.phones.join(" / "), c.address.replaceAll(",", "،"),
      territories.find(t => t.id === c.territoryId)?.name ?? "", STATUS_LABEL[c.status]?.label ?? c.status,
      c.outstandingBalance, c.totalPurchases,
    ].map(x => `"${String(x).replaceAll('"', '""')}"`).join(","));
    const csv = "﻿" + [header, ...rows].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "cheraghestan-customers.csv"; a.click();
    URL.revokeObjectURL(url);
    toast("فایل CSV دانلود شد", "success");
  };

  const columns: ColumnDef<Customer>[] = useMemo(() => [
    { accessorKey: "name", header: ({ column }) => <SortableHeader label="مشتری" column={column} />,
      cell: ({ row }) => (
        <Link href={`/customers/${row.original.id}`} className="group flex items-center gap-2">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sky-50 text-[12px] font-extrabold text-sky-700">{row.original.name.slice(0, 1)}</div>
          <span className="min-w-0">
            <span className="block max-w-48 truncate text-[11px] font-bold text-slate-800 group-hover:text-brand-700">{row.original.name}</span>
            <span className="flex items-center gap-1 text-[9px] text-slate-400"><Phone size={8} /><span dir="ltr" className="font-num">{row.original.phones[0]}</span></span>
          </span>
        </Link>
      ) },
    { accessorKey: "category", header: "دسته‌بندی", cell: ({ row }) => <span className="text-[10px] text-slate-500">{row.original.category}</span> },
    { id: "territory", header: "قلمرو", cell: ({ row }) => <span className="text-[10px] text-slate-500">{territories.find(t => t.id === row.original.territoryId)?.name.split(" ")[0] ?? "—"}</span> },
    { accessorKey: "outstandingBalance", header: ({ column }) => <SortableHeader label="مانده‌حساب" column={column} />,
      cell: ({ row }) => row.original.outstandingBalance > 0
        ? <span className="text-[10px] font-bold text-orange-700 font-num">{formatToman(row.original.outstandingBalance, true)}</span>
        : <span className="text-[10px] text-emerald-600">تسویه</span> },
    { accessorKey: "totalPurchases", header: ({ column }) => <SortableHeader label="خرید کل" column={column} />,
      cell: ({ row }) => <span className="text-[10px] font-bold text-slate-600 font-num">{formatToman(row.original.totalPurchases, true)}</span> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => { const s = STATUS_LABEL[row.original.status]; return <Badge tone={s.tone}>{s.label}</Badge>; } },
    { accessorKey: "lastVisitAt", header: ({ column }) => <SortableHeader label="آخرین ویزیت" column={column} />,
      cell: ({ row }) => <span className="text-[10px] text-slate-500 font-num">{row.original.lastVisitAt ? formatJalali(row.original.lastVisitAt) : "—"}</span> },
    { id: "actions", header: "", cell: ({ row }) => <Link href={`/customers/${row.original.id}`}><Button size="sm" variant="secondary">پرونده</Button></Link> },
  ], [territories]);

  return (
    <div className="space-y-4">
      <ReadOnlyNotice />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Building2 size={20} className="text-brand-700" />مدیریت مشتریان (CRM)</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{toFaDigits(filtered.length)} مشتری از {toFaDigits(customers.length)} · <DemoBadge className="mr-1" /> دادهٔ نمایشی</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/map"><Button variant="secondary"><MapPin size={15} />نمای نقشه</Button></Link>
          <Button variant="secondary" onClick={exportCsv}><FileDown size={15} />خروجی CSV</Button>
          {canCreate && <Button onClick={() => setCreateOpen(true)}><UserPlus size={15} />مشتری جدید</Button>}
        </div>
      </div>

      <Card>
        <CardHeader title="فهرست مشتریان" subtitle="جستجو و فیلتر پیشرفته" icon={Building2} />
        <DataTable
          data={filtered} columns={columns} isLoading={isLoading}
          emptyTitle="مشتری یافت نشد" emptyHint="فیلترها یا عبارت جستجو را تغییر دهید."
          toolbar={
            <>
              <div className="relative min-w-52 flex-1">
                <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input value={q} onChange={e => setQ(e.target.value)} placeholder="جستجو: نام، شخص رابط، تلفن، آدرس..." className="pr-8" aria-label="جستجوی مشتری" />
              </div>
              <Select value={category} onChange={e => setCategory(e.target.value)} className="w-44" aria-label="دسته‌بندی">
                <option value="">همه دسته‌ها</option>
                {CUSTOMER_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Select value={territoryId} onChange={e => setTerritoryId(e.target.value)} className="w-40" aria-label="قلمرو">
                <option value="">همه قلمروها</option>
                {territories.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
              <Select value={visitorId} onChange={e => setVisitorId(e.target.value)} className="w-36" aria-label="ویزیتور">
                <option value="">همه ویزیتورها</option>
                {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <Select value={status} onChange={e => setStatus(e.target.value)} className="w-28" aria-label="وضعیت">
                <option value="">همه</option>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </>
          }
        />
      </Card>

      {/* Create modal */}
      <Modal open={createOpen} onClose={() => { setCreateOpen(false); setDupWarning(null); }} title="ثبت مشتری جدید" size="lg"
        footer={<>
          <Button variant="secondary" onClick={() => setCreateOpen(false)}>انصراف</Button>
          <Button onClick={() => createMutation.mutate(Boolean(dupWarning))} disabled={createMutation.isPending || !form.name || !form.phone}>
            {dupWarning ? "ثبت با وجود مشابهت" : "ثبت مشتری"}
          </Button>
        </>}>
        {dupWarning && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{dupWarning}<br />در صورت اطمینان، دکمه «ثبت با وجود مشابهت» را بزنید.</span>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>نام مشتری *</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="مثال: فروشگاه برق رفیعی" /></div>
          <div><Label>دسته‌بندی</Label><Select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{CUSTOMER_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</Select></div>
          <div><Label>شخص رابط *</Label><Input value={form.contactPerson} onChange={e => setForm(f => ({ ...f, contactPerson: e.target.value }))} placeholder="نام شخص رابط" /></div>
          <div><Label>شماره موبایل *</Label><Input dir="ltr" className="text-left" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="0912xxxxxxx" /></div>
          <div><Label>قلمرو</Label><Select value={form.territoryId} onChange={e => setForm(f => ({ ...f, territoryId: e.target.value }))}><option value="">بدون قلمرو</option>{territories.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></div>
          <div><Label>ویزیتور اختصاصی</Label><Select value={form.assignedVisitorId} onChange={e => setForm(f => ({ ...f, assignedVisitorId: e.target.value }))}><option value="">بدون ویزیتور</option>{visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></div>
          <div className="sm:col-span-2"><Label>آدرس *</Label><Input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder="اصفهان، ..." /></div>
          <div><Label>عرض جغرافیایی (lat)</Label><Input dir="ltr" className="text-left font-num" value={form.lat} onChange={e => setForm(f => ({ ...f, lat: e.target.value }))} placeholder="32.6546" inputMode="decimal" /></div>
          <div><Label>طول جغرافیایی (lng)</Label><Input dir="ltr" className="text-left font-num" value={form.lng} onChange={e => setForm(f => ({ ...f, lng: e.target.value }))} placeholder="51.6680" inputMode="decimal" /></div>
          <p className="sm:col-span-2 text-[9px] text-slate-400">اگر موقعیت ثبت نشود، مشتری در نقشه نمایش داده نمی‌شود تا مختصات آن توسط ویزیتور ثبت شود.</p>
        </div>
      </Modal>
    </div>
  );
}

export default function CustomersPage() {
  return <Suspense fallback={<div className="p-8 text-center text-slate-400">در حال بارگذاری…</div>}><CustomersPageInner /></Suspense>;
}
