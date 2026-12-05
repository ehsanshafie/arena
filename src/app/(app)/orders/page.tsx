"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ShoppingCart, Plus, CheckCircle2, XCircle, Clock3, FileDown } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Button, Card, CardHeader, Badge, Select, DemoBadge, useToast } from "@/components/ui";
import { cn } from "@/lib/format";
import { formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { ORDER_STATUS_LABELS, ORDER_STATUS_SHORT, ORDER_STATUS_TONE, type Order, type Customer, type User } from "@/lib/types";
import { computeSettlement } from "@/lib/order-fulfilment";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { can } from "@/lib/permissions";
import { tehranDateKey } from "@/lib/attendance";

function OrdersPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const canApprove = can(user?.role, "orders.approve") && access.canEdit("order_approve");
  const canAccounting = can(user?.role, "orders.accounting") && access.canEdit("order_accounting");
  const canFulfill = can(user?.role, "orders.fulfill") && access.canEdit("order_fulfill");
  const canCreateOrder = access.canEdit("order_create");
  const isVisitor = user?.role === "visitor";
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [visitorId, setVisitorId] = useState("");

  const { data: orders = [], isLoading } = useQuery({ queryKey: ["orders-all", isVisitor ? user?.id : "all"], queryFn: () => api.get<Order[]>("/orders", { per_page: 200, visitor_id: isVisitor ? user?.id : undefined }).then(r => r.data) });
  const { data: customers = [] } = useQuery({ queryKey: ["customers-lite"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const customerName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers]);
  const visitorName = useMemo(() => new Map(visitors.map(v => [v.id, v.name])), [visitors]);

  const filtered = useMemo(() => orders.filter(o => {
    if (status && o.status !== status) return false;
    if (visitorId && o.visitorId !== visitorId) return false;
    return true;
  }), [orders, status, visitorId]);

  const pendingCount = orders.filter(o => o.status === "pending_approval").length;
  const queues = useMemo(() => {
    const rows = [
      { key: "pending_approval", label: "منتظر تأیید فروش", count: orders.filter(o => o.status === "pending_approval").length, show: canApprove, tone: "border-amber-200 bg-amber-50 text-amber-800" },
      { key: "approved", label: "در صف حسابداری", count: orders.filter(o => o.status === "approved").length, show: canAccounting, tone: "border-violet-200 bg-violet-50 text-violet-800" },
      { key: "accounting_approved", label: "منتظر صدور انبار", count: orders.filter(o => o.status === "accounting_approved" || o.status === "warehouse_approved").length, show: canFulfill, tone: "border-sky-200 bg-sky-50 text-sky-800" },
      { key: "shipped", label: "در مسیر / در راه", count: orders.filter(o => o.status === "shipped").length, show: canFulfill, tone: "border-brand-200 bg-brand-50 text-brand-800" },
      { key: "unsettled", label: "تسویه‌نشده", count: orders.filter(o => ["shipped", "completed"].includes(o.status) && !computeSettlement(o).settled).length, show: canAccounting, tone: "border-rose-200 bg-rose-50 text-rose-800" },
    ];
    return rows.filter(queue => queue.show && queue.count > 0);
  }, [orders, canApprove, canAccounting, canFulfill]);

  const totals = useMemo(() => ({
    today: orders.filter(o => tehranDateKey(new Date(o.createdAt)) === tehranDateKey(new Date())).reduce((s, o) => s + (o.status !== "cancelled" && o.status !== "rejected" ? o.total : 0), 0),
    pending: pendingCount,
    completed: orders.filter(o => o.status === "completed").length,
    count: orders.length,
  }), [orders, pendingCount]);

  const approve = useMutation({
    mutationFn: (id: string) => api.patch(`/orders/${id}/approve`),
    onSuccess: () => { toast("سفارش تأیید شد", "success"); qc.invalidateQueries({ queryKey: ["orders-all"] }); qc.invalidateQueries({ queryKey: ["pending-approval-count"] }); },
    onError: () => toast("خطا در تأیید سفارش", "error"),
  });

  const statusChips: Array<[string, string]> = [["", "همه"], ...Object.entries(ORDER_STATUS_LABELS).map(([key, label]) => [key, ORDER_STATUS_SHORT[key as keyof typeof ORDER_STATUS_SHORT] ?? label] as [string, string])];

  const columns: ColumnDef<Order>[] = useMemo(() => [
    { accessorKey: "code", header: ({ column }) => <SortableHeader label="کد سفارش" column={column} />,
      cell: ({ row }) => <Link href={`/orders/${row.original.id}`} className="font-bold text-brand-800 hover:underline font-num">{row.original.code}</Link> },
    { accessorKey: "createdAt", header: ({ column }) => <SortableHeader label="تاریخ ثبت" column={column} />,
      cell: ({ row }) => <span className="font-num text-[11px] text-slate-500">{formatJalali(row.original.createdAt, true)}</span> },
    { id: "customer", header: "مشتری", cell: ({ row }) => <Link href={`/customers/${row.original.customerId}`} className="text-[11px] font-semibold text-slate-700 hover:text-brand-700">{customerName.get(row.original.customerId)}</Link> },
    { id: "visitor", header: "ویزیتور", cell: ({ row }) => <span className="text-[11px] text-slate-600">{visitorName.get(row.original.visitorId)}</span> },
    { accessorKey: "total", header: ({ column }) => <SortableHeader label="مبلغ کل" column={column} />,
      cell: ({ row }) => <span className="flex items-center gap-1.5 font-num text-[11px] font-extrabold text-slate-800">{formatToman(row.original.total, true)}{(row.original.gifts?.length ?? 0) > 0 && <span title={`${row.original.gifts!.length} قلم هدیه`} className="rounded-md bg-amber-100 px-1 py-0.5 text-[9px]">هدیه ×{toFaDigits(row.original.gifts!.length)}</span>}</span> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => (
      <div className="flex flex-col items-start gap-1">
        <Badge tone={ORDER_STATUS_TONE[row.original.status]}>{ORDER_STATUS_LABELS[row.original.status]}</Badge>
        {(() => {
          const settlement = computeSettlement(row.original);
          if (["draft", "rejected", "cancelled"].includes(row.original.status) || settlement.settled) return null;
          return <span className={cn("rounded px-1 text-[8.5px] font-bold", settlement.awaitingClearance ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700")}>
            {settlement.awaitingClearance ? "سند در جریان" : `مانده ${formatToman(settlement.remaining, true)}`}
          </span>;
        })()}
      </div>
    ) },
    ...(canApprove ? [{
      id: "quickApprove", header: "تأیید سریع",
      cell: ({ row }: { row: { original: Order } }) => row.original.status === "pending_approval"
        ? <div className="flex gap-1"><Button size="sm" variant="success" onClick={() => approve.mutate(row.original.id)}><CheckCircle2 size={12} /></Button><Link href={`/orders/${row.original.id}`}><Button size="sm" variant="secondary">بررسی</Button></Link></div>
        : <span className="text-[10px] text-slate-300">—</span>,
    } as ColumnDef<Order>] : []),
  ], [customerName, visitorName, canApprove, approve]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><ShoppingCart size={20} className="text-brand-700" />{isVisitor ? "سفارش‌های من" : "مدیریت سفارشات"}</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{toFaDigits(totals.count)} سفارش ثبت‌شده · فروش امروز: <b className="font-num">{formatToman(totals.today, true)}</b> · <DemoBadge className="mr-1" /></p>
          <ReadOnlyNotice feature="orders" className="mt-2" />
        </div>
        {canCreateOrder && <Link href="/orders/new"><Button><Plus size={15} />سفارش جدید</Button></Link>}
      </div>

      {queues.length > 0 && (
        <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-5">
          {queues.map(queue => (
            <button key={queue.key} type="button" onClick={() => setStatus(queue.key === "unsettled" ? "completed" : queue.key)}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-right transition-transform hover:-translate-y-0.5 ${queue.tone}`}>
              <Clock3 size={15} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[10px] font-extrabold">{queue.label}</span>
                <span className="text-[8.5px] opacity-80">برای اقدام</span>
              </span>
              <span className="font-num text-base font-black">{toFaDigits(queue.count)}</span>
            </button>
          ))}
        </div>
      )}

      <Card>
        <CardHeader title="فهرست سفارشات" subtitle="فیلتر بر اساس وضعیت" icon={ShoppingCart} />
        <DataTable
          data={filtered} columns={columns} isLoading={isLoading}
          emptyTitle="سفارشی یافت نشد" emptyHint="فیلتر وضعیت را تغییر دهید."
          toolbar={
            <>
              <div className="flex flex-wrap gap-1">
                {statusChips.map(([value, label]) => (
                  <button key={value} onClick={() => setStatus(value)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors ${status === value ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500 hover:border-brand-400"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {!isVisitor && <Select value={visitorId} onChange={e => setVisitorId(e.target.value)} className="mr-auto w-40" aria-label="ویزیتور">
                <option value="">همه ویزیتورها</option>
                {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>}
            </>
          }
        />
      </Card>
    </div>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={<div className="p-8 text-center text-slate-400">در حال بارگذاری…</div>}><OrdersPageInner /></Suspense>;
}
