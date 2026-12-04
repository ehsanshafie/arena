"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { tehranDateKey } from "@/lib/attendance";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, ShoppingCart, CheckCircle2, XCircle, UserRound, Building2, Package, ClipboardCheck, Ban, Gift, CreditCard, PackageCheck, History,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Card, CardHeader, Badge, Button, Modal, Textarea, DemoBadge, Spinner, useToast } from "@/components/ui";
import { formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { ORDER_STATUS_LABELS, ORDER_PAYMENT_METHOD_LABELS, type Customer, type Order, type OrderGift, type OrderStatus, type Product, type Visit, type User } from "@/lib/types";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { can } from "@/lib/permissions";

type OrderDetail = Omit<Order, "items" | "gifts"> & {
  items: Array<Order["items"][number] & { product: Product | null }>;
  gifts?: Array<OrderGift & { product?: Product | null; promotionExists?: boolean }>;
  customer: Customer | null;
  visitor: User | null;
  visit: Visit | null;
};

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const canApprove = can(user?.role, "orders.approve") && access.canEdit("order_approve");
  const canFulfill = can(user?.role, "orders.fulfill") && access.canEdit("order_fulfill");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const { data: o, isLoading, isError } = useQuery({ queryKey: ["order", id], queryFn: () => api.get<OrderDetail>(`/orders/${id}`).then(r => r.data) });

  const approve = useMutation({
    mutationFn: () => api.patch(`/orders/${id}/approve`),
    onSuccess: () => { toast("سفارش تأیید شد", "success"); qc.invalidateQueries({ queryKey: ["order", id] }); qc.invalidateQueries({ queryKey: ["orders-all"] }); qc.invalidateQueries({ queryKey: ["pending-approval-count"] }); },
    onError: (error) => toast(error instanceof Error ? error.message : "خطا در تأیید", "error"),
  });
  const transition = useMutation({
    mutationFn: (status: OrderStatus) => api.patch(`/orders/${id}`, { status }),
    onSuccess: (_result, status) => {
      const labels: Partial<Record<OrderStatus, string>> = { pending_approval: "برای تأیید ارسال شد", processing: "آماده‌سازی سفارش شروع شد", completed: "تحویل سفارش ثبت شد", cancelled: "سفارش لغو شد" };
      toast(labels[status] ?? "وضعیت سفارش به‌روزرسانی شد", status === "cancelled" ? "info" : "success");
      qc.invalidateQueries({ queryKey: ["order", id] }); qc.invalidateQueries({ queryKey: ["orders-all"] }); qc.invalidateQueries({ queryKey: ["pending-approval-count"] });
    },
    onError: (error) => toast(error instanceof Error ? error.message : "تغییر وضعیت سفارش انجام نشد", "error"),
  });
  const reject = useMutation({
    mutationFn: () => api.patch(`/orders/${id}/reject`, { reason: rejectReason }),
    onSuccess: () => { toast("سفارش رد شد", "success"); setRejectOpen(false); qc.invalidateQueries({ queryKey: ["order", id] }); qc.invalidateQueries({ queryKey: ["orders-all"] }); qc.invalidateQueries({ queryKey: ["pending-approval-count"] }); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در رد سفارش", "error"),
  });
  const cancel = useMutation({
    mutationFn: () => api.patch(`/orders/${id}`, { status: "cancelled" }),
    onSuccess: () => { toast("سفارش لغو شد", "info"); qc.invalidateQueries({ queryKey: ["order", id] }); qc.invalidateQueries({ queryKey: ["orders-all"] }); },
    onError: (error) => toast(error instanceof Error ? error.message : "لغو سفارش انجام نشد", "error"),
  });

  if (isLoading) return <Spinner label="در حال بارگذاری سفارش…" />;
  if (isError || !o) return <Card className="p-8 text-center text-slate-500">سفارش یافت نشد.</Card>;

  const tone = o.status === "pending_approval" ? "amber" : ["rejected", "cancelled"].includes(o.status) ? "rose" : ["approved", "completed"].includes(o.status) ? "green" : "sky";
  const itemsTotal = o.items.reduce((s, it) => s + it.qty * it.unitPrice, 0);
  const discountTotal = itemsTotal - o.total;
  const isOwner = user?.id === o.visitorId;
  const canCancelOrder = !["completed", "cancelled", "rejected"].includes(o.status) && (isOwner || canApprove || canFulfill);
  const statusEvents = o.statusHistory?.length ? o.statusHistory : [{
    status: o.status, at: o.approvedAt ?? o.createdAt, userId: o.visitorId,
    userName: o.visitor?.name ?? "ویزیتور", note: o.rejectedReason,
  }];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/orders")} className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-brand-700"><ArrowRight size={14} />سفارشات</button>
          <h1 className="font-num text-lg font-extrabold text-slate-800">{o.code}</h1>
          <Badge tone={tone}>{ORDER_STATUS_LABELS[o.status]}</Badge>
        </div>
        <DemoBadge />
      </div>

      {o.visitId && <Link href={`/visits/${o.visitId}`} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 text-sm font-bold text-brand-800 hover:bg-brand-100"><span>بازگشت به ویزیت و ثبت نتیجهٔ مراجعه</span><ArrowRight size={16} /></Link>}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Items */}
        <Card className="lg:col-span-2">
          <CardHeader title="اقلام سفارش" subtitle={`${toFaDigits(o.items.length)} ردیف · قیمت‌های ثبت‌شده در سفارش`} icon={Package} />
          <div className="overflow-x-auto">
            <table className="w-full text-right text-[11px]">
              <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">محصول</th><th className="px-3 py-2">تعداد</th><th className="px-3 py-2">قیمت واحد</th><th className="px-3 py-2">تخفیف</th><th className="px-3 py-2">جمع</th></tr></thead>
              <tbody>
                {o.items.map((it, i) => (
                  <tr key={i} className="border-b border-slate-50">
                    <td className="px-3 py-2"><div className="text-[11px] font-semibold text-slate-700">{can(user?.role,"products.manage") && it.product ? <Link className="text-brand-700 hover:underline" href={`/products/${encodeURIComponent(it.productId)}`}>{it.product.name} ←</Link> : it.product?.name ?? it.productId}</div><div className="text-[9px] text-slate-400 font-num">{it.product?.sku}</div></td>
                    <td className="px-3 py-2 font-num text-slate-600">{toFaDigits(it.qty)} {it.product?.unit}</td>
                    <td className="px-3 py-2 font-num text-slate-600">{formatToman(it.unitPrice)}</td>
                    <td className="px-3 py-2 font-num text-slate-500">{it.discountPct > 0 ? `${toFaDigits(it.discountPct)}٪` : "—"}</td>
                    <td className="px-3 py-2 font-bold text-slate-800 font-num">{formatToman(it.qty * it.unitPrice * (1 - it.discountPct / 100))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-[11px]"><td colSpan={4} className="px-3 py-1.5 text-left text-slate-400">جمع جزء</td><td className="px-3 py-1.5 font-num text-slate-600">{formatToman(itemsTotal)}</td></tr>
                <tr className="text-[11px]"><td colSpan={4} className="px-3 py-1.5 text-left text-slate-400">تخفیف کل</td><td className="px-3 py-1.5 font-num text-rose-600">-{formatToman(discountTotal)}</td></tr>
                <tr className="border-t border-slate-200"><td colSpan={4} className="px-3 py-2 text-left text-[12px] font-extrabold text-slate-800">مبلغ نهایی (تومان)</td><td className="px-3 py-2 font-num text-[15px] font-extrabold text-brand-800">{formatToman(o.total)}</td></tr>
              </tfoot>
            </table>
          </div>
          {o.notes && <div className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-600"><b>یادداشت:</b> {o.notes}</div>}
          {o.rejectedReason && <div className="border-t border-rose-100 bg-rose-50/50 px-4 py-3 text-[11px] text-rose-700"><b>دلیل رد:</b> {o.rejectedReason}</div>}
          {o.gifts && o.gifts.length > 0 && (
            <div className="border-t border-amber-100 bg-amber-50/40 px-4 py-3">
              <h4 className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-800"><Gift size={13} />اقلام هدیه ({toFaDigits(o.gifts.length)} قلم) — جدا از مبالغ پرداختی</h4>
              <table className="mt-1.5 w-full text-right text-[10px]">
                <thead><tr className="text-[9px] text-slate-400"><th className="py-1">کالا</th><th className="py-1">تعداد</th><th className="py-1">نوع</th><th className="py-1 text-left">ارزش معادل</th></tr></thead>
                <tbody>
                  {o.gifts.map((g, i) => (
                    <tr key={i} className="border-t border-amber-100/60">
                      <td className="py-1.5 font-semibold text-slate-700">{can(user?.role,"products.manage") && g.product ? <Link className="text-brand-700 hover:underline" href={`/products/${encodeURIComponent(g.productId)}`}>{g.product.name} ←</Link> : g.product?.name ?? g.productId}</td>
                      <td className="py-1.5 font-num text-slate-600">{toFaDigits(g.qty)}</td>
                      <td className="py-1.5 text-slate-500">{g.reason === "promotion" ? (g.promotionId && g.promotionExists && can(user?.role,"settings.view") ? <Link href={`/promotions/${encodeURIComponent(g.promotionId)}`} className="text-brand-700 hover:underline">پروموشن: {g.promotionName ?? "مشاهده"} ←</Link> : (g.promotionName ? `پروموشن: ${g.promotionName}` : "پروموشن")) : `دستی — ${g.manualReason ?? "بدون دلیل ثبت‌شده"}`}</td>
                      <td className="py-1.5 text-left font-num text-slate-600">{formatToman(g.totalValue, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-[8px] text-slate-400">ارزش هدایا در مبلغ نهایی محاسبه نمی‌شود؛ ثبت و مدیریت موجودی هدایا در ماژول انبار/مالی انجام می‌شود.</p>
            </div>
          )}
        </Card>

        {/* Side panel: customer, visitor, actions, timeline */}
        <div className="space-y-4">
          <Card className="p-4">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Building2 size={14} />مشتری</h3>
            {o.customer ? (
              <Link href={`/customers/${o.customer.id}`} className="mt-2 block rounded-xl border border-slate-100 p-3 transition-colors hover:border-brand-300">
                <div className="text-[12px] font-bold text-slate-800">{o.customer.name}</div>
                <div className="mt-0.5 text-[9.5px] leading-5 text-slate-400">{o.customer.address}</div>
                <div className="mt-1 font-num text-[9.5px] text-slate-500" dir="ltr">{o.customer.phones[0]}</div>
              </Link>
            ) : <p className="mt-2 text-[11px] text-slate-400">—</p>}
            <h3 className="mt-3 flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><UserRound size={14} />ویزیتور</h3>
            {o.visitor ? (
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-100 p-3">
                <div className="grid h-9 w-9 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: o.visitor.avatarColor }}>{o.visitor.initials}</div>
                <div><div className="text-[11px] font-bold text-slate-800">{can(user?.role, "visitors.view") ? <Link href={`/visitors/${o.visitor.id}`} className="text-brand-700 hover:underline">{o.visitor.name}</Link> : o.visitor.name}</div><div className="font-num text-[9.5px] text-slate-400" dir="ltr">{o.visitor.phone}</div></div>
              </div>
            ) : <p className="mt-2 text-[11px] text-slate-400">—</p>}
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500"><CreditCard size={11} />شیوهٔ پرداخت: <b>{o.paymentMethod ? ORDER_PAYMENT_METHOD_LABELS[o.paymentMethod] : "—"}</b></p>
            {o.clientRequestId && <p className="mt-1 text-[8px] text-slate-400" dir="ltr">idempotency: {o.clientRequestId}</p>}
            {o.visit && <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500"><ClipboardCheck size={11} />مرتبط با ویزیت {formatJalali(o.visit.plannedAt, true)}</p>}
          </Card>

          <Card className="p-4">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><History size={14} />چرخهٔ سفارش</h3>
            <div className="mt-2 space-y-2">
              {statusEvents.map((event, index) => (
                <div key={`${event.status}-${event.at}-${index}`} className="flex items-start gap-2 text-[10px] text-slate-500">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${event.status === "rejected" || event.status === "cancelled" ? "bg-rose-500" : event.status === "completed" ? "bg-emerald-500" : "bg-brand-500"}`} />
                  <span className="min-w-0 flex-1"><b className="text-slate-700">{ORDER_STATUS_LABELS[event.status]}</b> · {event.userName} · {formatJalali(event.at, true)}{event.note && <span className="mt-0.5 block text-rose-600">{event.note}</span>}</span>
                </div>
              ))}
            </div>
            {o.status === "draft" || o.status === "submitted" ? (
              (isOwner || canApprove) && <Button className="mt-3 w-full" onClick={() => transition.mutate("pending_approval")} disabled={transition.isPending}><ClipboardCheck size={14} />ارسال برای تأیید</Button>
            ) : null}
            {canApprove && o.status === "pending_approval" && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="success" onClick={() => approve.mutate()} disabled={approve.isPending}><CheckCircle2 size={15} />تأیید سفارش</Button>
                <Button variant="danger" onClick={() => setRejectOpen(true)}><XCircle size={15} />رد سفارش</Button>
              </div>
            )}
            {canFulfill && o.status === "approved" && <Button className="mt-3 w-full" onClick={() => transition.mutate("processing")} disabled={transition.isPending}><Package size={14} />شروع آماده‌سازی</Button>}
            {canFulfill && o.status === "processing" && <Button variant="success" className="mt-3 w-full" onClick={() => transition.mutate("completed")} disabled={transition.isPending}><PackageCheck size={14} />ثبت تحویل به مشتری</Button>}
            {canCancelOrder && <Button variant="ghost" size="sm" className="mt-2 w-full text-rose-500 hover:bg-rose-50" onClick={() => cancel.mutate()} disabled={cancel.isPending}><Ban size={13} />لغو سفارش</Button>}
            {o.status === "pending_approval" && !canApprove && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px] text-slate-500">تأیید این سفارش نیازمند مدیر یا سرپرست فروش است.</p>}
            {o.status === "approved" && !canFulfill && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px] text-slate-500">ادامهٔ گردش سفارش توسط عملیات انجام می‌شود.</p>}
          </Card>
        </div>
      </div>

      <Link href={`/visit-planner?date=${tehranDateKey(new Date(o.createdAt))}`} className="inline-flex min-h-11 items-center text-xs font-bold text-brand-700 underline">مشاهدهٔ این روز در تقویم جامع</Link>
      <RelatedDocuments kind="order" id={id} />
      {/* Reject reason modal */}
      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="رد سفارش"
        footer={<><Button variant="secondary" onClick={() => setRejectOpen(false)}>انصراف</Button><Button variant="danger" onClick={() => reject.mutate()} disabled={rejectReason.trim().length < 3 || reject.isPending}>ثبت رد سفارش</Button></>}>
        <label htmlFor="reason" className="mb-1 block text-[11px] font-bold text-slate-600">دلیل رد سفارش *</label>
        <Textarea id="reason" value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={3} placeholder="مثال: موجودی انبار کافی نیست…" autoFocus />
      </Modal>
    </div>
  );
}
