"use client";
// ─── پنل عملیات سفارش: حسابداری، انبار، ارسال، اسناد و تسویه ─────────────────────
// One panel, five stacked actions. Each block appears only when the order has reached
// that desk — the screen never offers an action the server would reject.
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Banknote, CheckCircle2, Clock3, FileCheck2, Loader2, MapPin, PackageCheck, Receipt, ShieldCheck, Truck, Warehouse, XCircle,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, Input, Label, Modal, Select, Textarea, useToast } from "@/components/ui";
import { BusinessTimeInput } from "@/components/ui/BusinessTimeInput";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";
import { cn, formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { todayKey } from "@/lib/jalali";
import {
  ORDER_PAYMENT_METHOD_LABELS, PAYMENT_DOCUMENT_LABELS, SHIPPING_METHOD_LABELS,
  type Order, type OrderPaymentMethod, type OrderStatus, type PaymentDocument, type PaymentDocumentKind,
  type ShippingMethod,
} from "@/lib/types";
import { canMarkDelivered, computeSettlement } from "@/lib/order-fulfilment";

export interface FulfilmentPermissions {
  canAccounting: boolean;
  canWarehouse: boolean;
  canApprove: boolean;
  canEdit: boolean;
}

type DetailOrder = Omit<Order, "gifts"> & {
  gifts?: Order["gifts"];
  customer?: { id: string; name: string; address: string } | null;
  settlement?: ReturnType<typeof computeSettlement>;
  payments?: Array<PaymentDocument & { registeredByName?: string | null; verifiedByName?: string | null }>;
  accountingApprovedByName?: string | null;
  warehouseApprovedByName?: string | null;
  shippedByName?: string | null;
};

const QUOTE_PRESETS = [3, 5, 7, 10, 14, 21, 30];

/** stages at which the finance desk card still matters (it shows its own stamp) */
const ACCOUNTING_VISIBLE: OrderStatus[] = ["approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed"];

export function OrderFulfilmentPanel({ order, permissions, onChange }: { order: DetailOrder; permissions: FulfilmentPermissions; onChange: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState<"accounting" | "warehouse" | "start_processing" | "deliver" | "cancel" | null>(null);
  const [note, setNote] = useState("");

  const settlement = useMemo(() => computeSettlement(order), [order]);

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/orders/${order.id}`, body),
    onSuccess: (_data, body) => {
      const copy: Record<string, string> = {
        accounting_approved: "تأیید حسابداری ثبت شد؛ سفارش به انبار رفت",
        warehouse_approved: "صدور کالا از انبار ثبت شد",
        processing: "آماده‌سازی سفارش آغاز شد",
        completed: "تحویل سفارش ثبت شد",
        cancelled: "سفارش لغو شد",
      };
      if (typeof body.status === "string") toast(copy[body.status] ?? "سفارش به‌روزرسانی شد", body.status === "cancelled" ? "info" : "success");
      else if (body.payment) toast("سند دریافت ثبت شد", "success");
      else if (body.verifyPayment) toast("وضعیت سند به‌روزرسانی شد", "success");
      else if (body.quotation) toast("پیش‌فاکتور با مهلت ذخیره شد", "success");
      setConfirmOpen(null); setPaymentOpen(false); setShipOpen(false); setNote("");
      qc.invalidateQueries({ queryKey: ["order", order.id] });
      qc.invalidateQueries({ queryKey: ["orders-all"] });
      qc.invalidateQueries({ queryKey: ["pending-approval-count"] });
      onChange();
    },
    onError: error => toast(error instanceof Error ? error.message : "عملیات انجام نشد", "error"),
  });

  const status = order.status;
  const settlementTone = settlement.settled ? "green" : settlement.awaitingClearance ? "amber" : settlement.paid > 0 ? "sky" : "rose";

  return (
    <div className="space-y-3">
      {/* ── Settlement ── */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Receipt size={14} />اسناد دریافت و تسویه</h3>
          <Badge tone={settlementTone as "green" | "amber" | "sky" | "rose"}>
            {settlement.settled ? "تسویه‌شده" : settlement.awaitingClearance ? "در جریان وصول" : "تسویه‌نشده"}
          </Badge>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[
            { label: "مبلغ سفارش", value: formatToman(settlement.total, true), tone: "text-slate-800" },
            { label: "دریافت/در جریان", value: formatToman(settlement.paid + settlement.pending, true), tone: "text-emerald-700" },
            { label: "مانده", value: formatToman(settlement.remaining, true), tone: settlement.remaining > 0 ? "text-rose-700" : "text-emerald-700" },
          ].map(cell => (
            <div key={cell.label} className="rounded-lg bg-slate-50 px-1.5 py-1.5">
              <div className={cn("font-num text-[11px] font-extrabold", cell.tone)}>{cell.value}</div>
              <div className="text-[8.5px] text-slate-500">{cell.label}</div>
            </div>
          ))}
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" dir="ltr">
          <div className={cn("h-full rounded-full", settlement.settled ? "bg-emerald-500" : "bg-brand-500")} style={{ width: `${Math.round(settlement.progress * 100)}%` }} />
        </div>

        {(order.payments ?? []).length > 0 && (
          <ul className="mt-2 divide-y divide-slate-50">
            {(order.payments ?? []).map(document => (
              <li key={document.id} className="flex flex-wrap items-center gap-1.5 py-1.5 text-[10px]">
                <span className={cn("grid h-5 w-5 place-items-center rounded",
                  document.kind === "cheque" ? "bg-violet-50 text-violet-700" : "bg-emerald-50 text-emerald-700")}>
                  {document.kind === "cheque" ? <FileCheck2 size={11} /> : <Banknote size={11} />}
                </span>
                <span className="font-bold text-slate-700">{PAYMENT_DOCUMENT_LABELS[document.kind]}</span>
                <span className="font-num text-slate-600">{formatToman(document.amount, true)}</span>
                {document.kind === "cheque" && document.dueDate && <span className="text-[9px] text-slate-400">سررسید {formatJalali(document.dueDate)}</span>}
                {document.reference && <span className="truncate text-[9px] text-slate-400">{document.reference}</span>}
                <span className="mr-auto flex items-center gap-1">
                  {document.status === "cleared" && <Badge tone="green">تأیید شد</Badge>}
                  {document.status === "pending" && <Badge tone="amber">در جریان</Badge>}
                  {document.status === "bounced" && <Badge tone="rose">برگشتی</Badge>}
                  {document.status === "cancelled" && <Badge tone="slate">لغو</Badge>}
                </span>
                {document.status === "pending" && permissions.canAccounting && (
                  <span className="flex gap-1">
                    <button type="button" aria-label={`تأیید ${PAYMENT_DOCUMENT_LABELS[document.kind]}`}
                      onClick={() => patch.mutate({ verifyPayment: { id: document.id, status: "cleared" } })}
                      className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50"><CheckCircle2 size={12} /></button>
                    <button type="button" aria-label={`برگشت ${PAYMENT_DOCUMENT_LABELS[document.kind]}`}
                      onClick={() => patch.mutate({ verifyPayment: { id: document.id, status: "bounced", note: "برگشت خورد" } })}
                      className="rounded p-0.5 text-rose-500 hover:bg-rose-50"><XCircle size={12} /></button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {permissions.canEdit && !["cancelled", "rejected"].includes(status) && (
          <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => setPaymentOpen(true)}>
            <Receipt size={12} />ثبت چک / واریز / دریافت نقدی
          </Button>
        )}
      </Card>

      {/* ── Accounting ── */}
      {(ACCOUNTING_VISIBLE.includes(status) || order.accountingApprovedAt) && (
        <Card className={cn("p-4", status === "approved" && "border-brand-200 bg-brand-50/40")}>
          <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Banknote size={14} />حسابداری و اعتبار</h3>
          {order.accountingApprovedAt ? (
            <p className="mt-1 text-[10px] text-emerald-700">
              تأیید شد — {formatJalali(order.accountingApprovedAt, true)}
              {order.accountingApprovedByName ? ` · ${order.accountingApprovedByName}` : ""}
              {order.accountingNote ? ` · ${order.accountingNote}` : ""}
            </p>
          ) : (
            <>
              <p className="mt-1 text-[10px] leading-5 text-slate-500">
                حسابداری وضعیت اعتبار، چک و مانده‌حساب مشتری را بررسی می‌کند. تا تأیید مالی، انبار مجاز به صدور کالا نیست.
              </p>
              <p className="mt-1 text-[9.5px] text-slate-500">
                مانده‌حساب فعلی: <b className="font-num">{formatToman(order.total, true)}</b> برای این سفارش
                {settlement.pending > 0 ? " · سندی در جریان وصول ثبت شده است" : ""}
              </p>
              {permissions.canAccounting ? (
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <Button size="sm" variant="success" onClick={() => setConfirmOpen("accounting")}><ShieldCheck size={12} />تأیید حسابداری</Button>
                  <Button size="sm" variant="secondary" onClick={() => setPaymentOpen(true)}><Receipt size={12} />ثبت سند</Button>
                </div>
              ) : (
                <p className="mt-2 rounded-lg bg-white/70 p-2 text-[9.5px] text-slate-500">این گام نیازمند سطح دسترسی «حسابداری سفارش» است.</p>
              )}
            </>
          )}
        </Card>
      )}

      {/* ── Warehouse ── */}
      {(status === "accounting_approved" || status === "warehouse_approved" || status === "processing" || order.warehouseApprovedAt) && (
        <Card className={cn("p-4", status === "accounting_approved" && "border-violet-200 bg-violet-50/40")}>
          <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Warehouse size={14} />انبار و آماده‌سازی</h3>
          {order.warehouseApprovedAt ? (
            <p className="mt-1 text-[10px] text-emerald-700">
              موجودی صادر شد — {formatJalali(order.warehouseApprovedAt, true)}
              {order.warehouseApprovedByName ? ` · ${order.warehouseApprovedByName}` : ""}
            </p>
          ) : (
            <p className="mt-1 text-[10px] leading-5 text-slate-500">پس از تأیید حسابداری، انبار کالاها را از موجودی خارج و آماده می‌کند.</p>
          )}
          {permissions.canWarehouse && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {status === "accounting_approved" && (
                <Button size="sm" variant="success" onClick={() => setConfirmOpen("warehouse")}><PackageCheck size={12} />صدور از انبار</Button>
              )}
              {status === "warehouse_approved" && (
                <Button size="sm" onClick={() => setConfirmOpen("start_processing")}><Warehouse size={12} />شروع آماده‌سازی</Button>
              )}
              {(status === "processing" || status === "warehouse_approved") && (
                <Button size="sm" variant="secondary" onClick={() => setShipOpen(true)}><Truck size={12} />ثبت ارسال</Button>
              )}
              {status === "accounting_approved" && (
                <Button size="sm" variant="secondary" onClick={() => setShipOpen(true)} disabled title="ابتدا باید موجودی از انبار صادر شود"><Truck size={12} />ارسال (بعد از صدور)</Button>
              )}
            </div>
          )}
        </Card>
      )}

      {/* ── Shipping ── */}
      {(status === "processing" || status === "shipped" || order.shipment) && (
        <Card className="p-4">
          <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Truck size={14} />ارسال و حمل</h3>
          {order.shipment ? (
            <div className="mt-1.5 space-y-1 text-[10px] text-slate-600">
              <p className="flex flex-wrap items-center gap-1.5">
                <Badge tone="sky">{SHIPPING_METHOD_LABELS[order.shipment.method]}</Badge>
                <b>{order.shipment.carrier}</b>
                {order.shipment.vehiclePlate && <span className="font-num text-slate-500">پلاک {order.shipment.vehiclePlate}</span>}
                {order.shipment.trackingNo && <span className="font-num text-slate-500">پیگیری {order.shipment.trackingNo}</span>}
              </p>
              <p className="flex items-start gap-1 text-slate-500"><MapPin size={11} className="mt-0.5 shrink-0" />{order.shipment.destination}</p>
              <p className="text-[9.5px] text-slate-500">
                بارگیری: {order.shipment.shippedAt ? formatJalali(order.shipment.shippedAt, true) : "—"}
                {order.shipment.dispatchTime ? ` · ساعت ${toFaDigits(order.shipment.dispatchTime)}` : ""}
                {order.shipment.cost ? ` · هزینهٔ حمل ${formatToman(order.shipment.cost, true)}` : ""}
              </p>
              {order.shipment.deliveredAt && (
                <p className="rounded bg-emerald-50 px-1.5 py-1 text-[9.5px] text-emerald-700">
                  تحویل شد — {formatJalali(order.shipment.deliveredAt, true)}{order.shipment.deliveredTo ? ` · تحویل‌گیرنده: ${order.shipment.deliveredTo}` : ""}
                </p>
              )}
              {!order.shipment.deliveredAt && permissions.canWarehouse && status === "shipped" && (() => {
                const gate = canMarkDelivered(order as Order);
                return (
                  <>
                    <Button size="sm" variant="success" className="mt-1 w-full" disabled={!gate.ok} onClick={() => setConfirmOpen("deliver")}>
                      <PackageCheck size={12} />ثبت تحویل به مشتری
                    </Button>
                    {!gate.ok && (
                      <p className="rounded bg-amber-50 px-1.5 py-1 text-[9.5px] leading-5 text-amber-800">
                        {gate.reason}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          ) : (
            <>
              <p className="mt-1 text-[10px] leading-5 text-slate-500">
                روش ارسال را انتخاب کنید: ماشین شرکت، پیک موتوری، پیک شهری، باربری یا تحویل حضوری. برای هر روش اطلاعات لازم همان روش پرسیده می‌شود.
              </p>
              {permissions.canWarehouse && status === "processing" && (
                <Button size="sm" className="mt-2 w-full" onClick={() => setShipOpen(true)}><Truck size={12} />ثبت ارسال سفارش</Button>
              )}
            </>
          )}
        </Card>
      )}

      {/* ── Quotation hold ── */}
      <QuotationCard order={order} canEdit={permissions.canEdit} onSet={days => patch.mutate({ quotation: { days } })} pending={patch.isPending} />

      {/* ── Dialog: desk confirmation ── */}
      <Modal open={!!confirmOpen} onClose={() => setConfirmOpen(null)}
        title={confirmOpen === "accounting" ? "تأیید حسابداری" : confirmOpen === "warehouse" ? "صدور کالا از انبار" : confirmOpen === "start_processing" ? "شروع آماده‌سازی" : confirmOpen === "deliver" ? "ثبت تحویل به مشتری" : "لغو سفارش"}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmOpen(null)}>انصراف</Button>
          <Button variant={confirmOpen === "cancel" ? "danger" : "success"} disabled={patch.isPending || (confirmOpen === "cancel" && note.trim().length < 3)}
            onClick={() => {
              if (confirmOpen === "accounting") patch.mutate({ status: "accounting_approved", note });
              if (confirmOpen === "warehouse") patch.mutate({ status: "warehouse_approved", note });
              if (confirmOpen === "start_processing") patch.mutate({ status: "processing" });
              if (confirmOpen === "deliver") patch.mutate({ status: "completed", delivery: { deliveredTo: note || undefined } });
              if (confirmOpen === "cancel") patch.mutate({ status: "cancelled", note });
            }}>
            {patch.isPending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}ثبت
          </Button>
        </>}>
        <div className="space-y-2 text-[11px] text-slate-600">
          {confirmOpen === "accounting" && <p>با تأیید حسابداری، سفارش به انبار برای صدور کالا می‌رود. مانده‌حساب مشتری به مبلغ <b className="font-num">{formatToman(order.total, true)}</b> افزایش می‌یابد.</p>}
          {confirmOpen === "warehouse" && <p>موجودی اقلام سفارش از انبار کسر می‌شود. این کار قابل بازگشت است (لغو سفارش موجودی را برمی‌گرداند).</p>}
          {confirmOpen === "start_processing" && <p>سفارش به صف آماده‌سازی و بسته‌بندی می‌رود.</p>}
          {confirmOpen === "deliver" && (
            <>
              <p>پیش از تحویل، تسویهٔ سفارش بررسی می‌شود{settlement.remaining > 0 ? ` — مانده ${formatToman(settlement.remaining, true)} تسویه نشده است` : ""}.</p>
              <div><Label>نام تحویل‌گیرنده (اختیاری)</Label><Input value={note} onChange={event => setNote(event.target.value)} placeholder="مثلاً مسئول فروشگاه" /></div>
            </>
          )}
          {confirmOpen === "cancel" && (
            <>
              <p className="text-rose-700">سفارش لغو می‌شود؛ اگر موجودی کسر شده باشد به انبار برمی‌گردد.</p>
              <div><Label>دلیل لغو *</Label><Textarea rows={2} value={note} onChange={event => setNote(event.target.value)} placeholder="مثلاً انصراف مشتری" /></div>
            </>
          )}
          {confirmOpen !== "deliver" && confirmOpen !== "cancel" && (
            <div><Label>یادداشت (اختیاری)</Label><Textarea rows={2} value={note} onChange={event => setNote(event.target.value)} placeholder="توضیح برای پروندهٔ سفارش…" /></div>
          )}
        </div>
      </Modal>

      <PaymentModal open={paymentOpen} onClose={() => setPaymentOpen(false)} order={order} remaining={settlement.remaining} pending={patch.isPending}
        onSubmit={body => patch.mutate({ payment: body })} />

      <ShippingModal open={shipOpen} onClose={() => setShipOpen(false)} order={order} pending={patch.isPending}
        onSubmit={shipment => patch.mutate({ status: "shipped", shipment })} />

      {permissions.canEdit && !["cancelled", "rejected", "completed"].includes(status) && (
        <Button variant="ghost" size="sm" className="w-full text-rose-500 hover:bg-rose-50" onClick={() => { setNote(""); setConfirmOpen("cancel"); }}>
          <XCircle size={13} />لغو سفارش
        </Button>
      )}
    </div>
  );
}

// ─── Quotation hold card ───
function QuotationCard({ order, canEdit, onSet, pending }: { order: DetailOrder; canEdit: boolean; onSet: (days: number) => void; pending: boolean }) {
  const [days, setDays] = useState(String(order.quotation?.days ?? 7));
  const active = !!order.quotation;
  const [now] = useState(() => Date.now()); // stable read — render stays pure
  const left = order.quotation ? Math.ceil((new Date(order.quotation.expiresAt).getTime() - now) / 86_400_000) : null;
  return (
    <Card className={cn("p-4", active && left !== null && left < 0 && "border-rose-200 bg-rose-50/40")}>
      <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Clock3 size={14} />رزرو پیش‌فاکتور</h3>
      {active ? (
        <p className="mt-1 text-[10px] text-slate-600">
          قیمت‌های این پیش‌فاکتور تا <b className="font-num">{formatJalali(order.quotation!.expiresAt, true)}</b> معتبر است و کالا برای مشتری رزرو می‌ماند
          {left !== null && <span className={cn("mr-1 rounded px-1 text-[9px] font-bold", left < 0 ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-sky-800")}>
            {left < 0 ? "مهلت تمام شده" : `${toFaDigits(left)} روز مانده`}
          </span>}
        </p>
      ) : (
        <p className="mt-1 text-[10px] leading-5 text-slate-500">اگر مشتری هنوز تصمیم نگرفته، سفارش را چند روز به‌عنوان پیش‌فاکتور رزرو کنید؛ قیمت‌ها تا پایان مهلت تغییر نمی‌کنند.</p>
      )}
      {canEdit && (
        <div className="mt-2 flex flex-wrap items-end gap-1.5">
          <div className="w-24">
            <Label>مدت (روز)</Label>
            <Input dir="ltr" inputMode="numeric" className="text-center font-num" value={days}
              onChange={event => setDays(event.target.value.replace(/[^\d]/g, "").slice(0, 2))} aria-label="مدت رزرو پیش‌فاکتور" />
          </div>
          <div className="flex flex-wrap gap-1">
            {QUOTE_PRESETS.map(preset => (
              <button key={preset} type="button" aria-pressed={days === String(preset)} onClick={() => setDays(String(preset))}
                className={cn("h-7 rounded-md border px-1.5 text-[9.5px] font-bold font-num",
                  days === String(preset) ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
                {toFaDigits(preset)}
              </button>
            ))}
          </div>
          <Button size="sm" className="mr-auto" disabled={pending || !Number(days)} onClick={() => onSet(Math.max(1, Math.min(90, Number(days))))}>
            <Clock3 size={12} />{active ? "تمدید رزرو" : "رزرو به‌عنوان پیش‌فاکتور"}
          </Button>
        </div>
      )}
    </Card>
  );
}

// ─── Payment modal ───
function PaymentModal({ open, onClose, order, remaining, pending, onSubmit }: {
  open: boolean; onClose: () => void; order: DetailOrder; remaining: number; pending: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [kind, setKind] = useState<PaymentDocumentKind>("receipt");
  const [amount, setAmount] = useState("");
  const [receivedAt, setReceivedAt] = useState(() => todayKey());
  const [dueDate, setDueDate] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState<OrderPaymentMethod>(order.paymentMethod ?? "transfer");

  const numericAmount = Number(amount.replace(/[^\d]/g, "")) || 0;
  const valid = numericAmount > 0 && (kind !== "cheque" || !!dueDate);

  return (
    <Modal open={open} onClose={onClose} title="ثبت سند دریافت"
      footer={<><Button variant="secondary" onClick={onClose}>انصراف</Button>
        <Button disabled={!valid || pending} onClick={() => {
          onSubmit({
            kind, amount: numericAmount,
            receivedAt: new Date(`${receivedAt}T09:00:00`).toISOString(),
            dueDate: kind === "cheque" ? dueDate : null,
            reference: reference.trim() || null,
            notes: notes.trim(),
          });
          setAmount(""); setReference(""); setNotes(""); setDueDate("");
        }}>{pending ? <Loader2 size={13} className="animate-spin" /> : <Receipt size={13} />}ثبت سند</Button></>}>
      <div className="space-y-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          {(["receipt", "deposit", "cheque"] as PaymentDocumentKind[]).map(option => (
            <button key={option} type="button" aria-pressed={kind === option} onClick={() => setKind(option)}
              className={cn("min-h-11 rounded-lg border px-1.5 text-[11px] font-bold",
                kind === option ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500")}>
              {PAYMENT_DOCUMENT_LABELS[option]}
            </button>
          ))}
        </div>
        <div>
          <Label>مبلغ (ریال) *</Label>
          <Input dir="ltr" inputMode="numeric" className="text-left font-num" value={amount} onChange={event => setAmount(event.target.value.replace(/[^\d]/g, "").slice(0, 14))} placeholder={String(remaining)} />
          <div className="mt-1 flex flex-wrap gap-1">
            <button type="button" className="rounded border border-slate-200 px-1.5 text-[9px] text-slate-500" onClick={() => setAmount(String(Math.round(Math.max(0, remaining) / 2)))}>نصف مانده</button>
            <button type="button" className="rounded border border-slate-200 px-1.5 text-[9px] text-slate-500" onClick={() => setAmount(String(Math.max(0, remaining)))}>کل مانده</button>
            <span className="text-[9px] text-slate-400">مانده: <b className="font-num">{formatToman(Math.max(0, remaining), true)}</b></span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <JalaliDatePicker label={kind === "cheque" ? "تاریخ دریافت چک" : "تاریخ دریافت"} value={receivedAt} onChange={setReceivedAt} />
          {kind === "cheque" && <JalaliDatePicker label="سررسید چک *" value={dueDate} onChange={setDueDate} />}
        </div>
        {kind === "deposit" && (
          <div>
            <Label>روش واریز</Label>
            <Select value={method} onChange={event => setMethod(event.target.value as OrderPaymentMethod)}>
              {Object.entries(ORDER_PAYMENT_METHOD_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </div>
        )}
        <div><Label>شمارهٔ پیگیری / شماره چک</Label><Input dir="ltr" value={reference} onChange={event => setReference(event.target.value)} placeholder="مثلاً ۱۲۳۴۵۶" /></div>
        <div><Label>یادداشت</Label><Input value={notes} onChange={event => setNotes(event.target.value)} placeholder="مثلاً چک تضمین" /></div>
        <p className="text-[9px] leading-5 text-slate-400">
          دریافت نقدی همان لحظه «تأییدشده» ثبت می‌شود؛ چک و واریز تا زمانی که حسابداری تأیید نکند «در جریان» می‌ماند و مانع ثبت تحویل می‌شود.
        </p>
      </div>
    </Modal>
  );
}

// ─── Shipping modal ───
const METHOD_OPTIONS: ShippingMethod[] = ["van", "pickup", "courier", "freight", "customer_pickup", "other"];

function ShippingModal({ open, onClose, order, pending, onSubmit }: {
  open: boolean; onClose: () => void; order: DetailOrder; pending: boolean;
  onSubmit: (shipment: Record<string, unknown>) => void;
}) {
  const [method, setMethod] = useState<ShippingMethod>("van");
  const [carrier, setCarrier] = useState("");
  const [destination, setDestination] = useState(order.customer?.address ?? "");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [cost, setCost] = useState("");
  const [dispatchTime, setDispatchTime] = useState("09:00");
  const [notes, setNotes] = useState("");

  // Reopening for a different method must reset the fields that no longer apply.
  const switchMethod = (next: ShippingMethod) => {
    setMethod(next);
    if (next !== "van") setVehiclePlate("");
    if (!["freight", "courier"].includes(next)) setTrackingNo("");
    if (!["van", "pickup"].includes(next)) setDriverPhone("");
  };

  const needsPlate = method === "van";
  const needsTracking = method === "freight" || method === "courier";
  const valid = carrier.trim().length > 1 && destination.trim().length >= 5 && (!needsPlate || vehiclePlate.trim().length > 3) && (!needsTracking || trackingNo.trim().length > 2);

  return (
    <Modal open={open} onClose={onClose} title="ثبت ارسال سفارش"
      footer={<><Button variant="secondary" onClick={onClose}>انصراف</Button>
        <Button disabled={!valid || pending} onClick={() => onSubmit({
          method, carrier: carrier.trim(), destination: destination.trim(),
          vehiclePlate: vehiclePlate.trim() || null, trackingNo: trackingNo.trim() || null,
          driverPhone: driverPhone.trim() || null, cost: cost.trim() ? Number(cost) : null,
          dispatchTime, notes: notes.trim(),
        })}>{pending ? <Loader2 size={13} className="animate-spin" /> : <Truck size={13} />}ثبت ارسال</Button></>}>
      <div className="space-y-2.5">
        <div>
          <Label>روش ارسال *</Label>
          <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {METHOD_OPTIONS.map(option => (
              <button key={option} type="button" aria-pressed={method === option} onClick={() => switchMethod(option)}
                className={cn("min-h-11 rounded-lg border px-1.5 text-[10.5px] font-bold",
                  method === option ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
                {SHIPPING_METHOD_LABELS[option]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div><Label>{method === "freight" ? "نام باربری *" : method === "pickup" ? "نام پیک *" : method === "courier" ? "شرکت پیک *" : method === "customer_pickup" ? "نام تحویل‌گیرنده *" : method === "other" ? "شرح روش *" : "راننده / خودرو *"}</Label>
            <Input value={carrier} onChange={event => setCarrier(event.target.value)} placeholder={method === "van" ? "وانت شرکت — راننده محمدی" : "نام…"} />
          </div>
          <div><Label>هزینهٔ حمل (ریال)</Label><Input dir="ltr" inputMode="numeric" className="text-left font-num" value={cost} onChange={event => setCost(event.target.value.replace(/[^\d]/g, ""))} placeholder="۰" /></div>
        </div>
        <div><Label>نشانی مقصد *</Label><Textarea rows={2} value={destination} onChange={event => setDestination(event.target.value)} placeholder="اصفهان، …" /></div>
        <div className="grid gap-2 sm:grid-cols-2">
          {needsPlate && <div><Label>پلاک خودرو *</Label><Input dir="ltr" className="text-left font-num" value={vehiclePlate} onChange={event => setVehiclePlate(event.target.value)} placeholder="۱۲ ب ۳۴۵ ایران ۴۲" /></div>}
          {needsTracking && <div><Label>{method === "freight" ? "شمارهٔ بارنامه *" : "شمارهٔ پیگیری *"}</Label><Input dir="ltr" className="text-left font-num" value={trackingNo} onChange={event => setTrackingNo(event.target.value)} placeholder="BP-12345" /></div>}
          {["van", "pickup"].includes(method) && <div><Label>شمارهٔ تماس راننده</Label><Input dir="ltr" inputMode="tel" className="text-left font-num" value={driverPhone} onChange={event => setDriverPhone(event.target.value)} placeholder="0913…" /></div>}
          <BusinessTimeInput label="ساعت بارگیری" value={dispatchTime} onChange={setDispatchTime} hint="ساعت حرکت از انبار" />
        </div>
        <div><Label>یادداشت ارسال</Label><Input value={notes} onChange={event => setNotes(event.target.value)} placeholder="مثلاً تحویل تا ساعت ۱۴" /></div>
      </div>
    </Modal>
  );
}

export type { OrderStatus };
