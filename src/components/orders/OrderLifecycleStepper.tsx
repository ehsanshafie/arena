"use client";
// ─── چرخهٔ سفارش: از ثبت تا تحویل و تسویه ──────────────────────────────────────
// A single, calm visual: 5 stages with the current one highlighted, plus a compact
// «چه کسی باید چه کاری بکند» line so every role knows the next move without a manual.
import { useMemo } from "react";
import { Banknote, Check, PackageCheck, ShoppingCart, Truck, Warehouse } from "lucide-react";
import { cn, formatJalali, toFaDigits } from "@/lib/format";
import { ORDER_STATUS_LABELS, type Order, type OrderStatus } from "@/lib/types";
import { fulfilmentState } from "@/lib/order-fulfilment";

const STAGES: Array<{ key: string; label: string; icon: typeof ShoppingCart; statuses: OrderStatus[] }> = [
  { key: "sales", label: "ثبت و تأیید فروش", icon: ShoppingCart, statuses: ["draft", "submitted", "pending_approval", "rejected"] },
  { key: "finance", label: "حسابداری و اعتبار", icon: Banknote, statuses: ["approved", "accounting_approved"] },
  { key: "warehouse", label: "انبار و آماده‌سازی", icon: Warehouse, statuses: ["warehouse_approved", "processing"] },
  { key: "logistics", label: "ارسال", icon: Truck, statuses: ["shipped"] },
  { key: "settlement", label: "تحویل و تسویه", icon: PackageCheck, statuses: ["completed"] },
];

const indexOfStatus = (status: OrderStatus): number => {
  const index = STAGES.findIndex(stage => stage.statuses.includes(status));
  if (index >= 0) return index;
  if (status === "cancelled") return -1;
  return 0;
};

export function OrderLifecycleStepper({ order }: { order: Pick<Order, "status" | "statusHistory" | "payments" | "quotation" | "total"> }) {
  const current = indexOfStatus(order.status);
  const terminal = order.status === "cancelled" || order.status === "rejected";
  const state = useMemo(() => fulfilmentState(order as Order), [order]);
  const reachedAt = (statuses: OrderStatus[]) => order.statusHistory?.find(entry => statuses.includes(entry.status))?.at ?? null;

  return (
    <div className="space-y-2">
      <ol className="flex items-stretch gap-1" aria-label="مراحل سفارش">
        {STAGES.map((stage, index) => {
          const done = !terminal && index < current + 1 && current >= index;
          const active = !terminal && index === current;
          const Icon = stage.icon;
          return (
            <li key={stage.key} className="min-w-0 flex-1">
              <div className={cn("h-1 rounded-full", done ? "bg-brand-600" : "bg-slate-200")} aria-hidden />
              <div className={cn("mt-1.5 flex items-start gap-1", active ? "text-brand-800" : done ? "text-slate-600" : "text-slate-400")}>
                <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border",
                  active ? "border-brand-600 bg-brand-600 text-white" : done ? "border-brand-200 bg-brand-50 text-brand-700" : "border-slate-200 bg-white")}>
                  {done && !active ? <Check size={10} /> : <Icon size={10} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[9.5px] font-extrabold">{stage.label}</span>
                  <span className="block truncate text-[8px] text-slate-400">{reachedAt(stage.statuses) ? formatJalali(reachedAt(stage.statuses)!, true) : "—"}</span>
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-[9.5px]">
        <span className={cn("rounded px-1.5 py-0.5 font-extrabold",
          terminal ? "bg-rose-100 text-rose-700" : "bg-brand-100 text-brand-800")}>{ORDER_STATUS_LABELS[order.status]}</span>
        {state.nextAction && <span className="text-slate-600">گام بعدی: <b>{state.nextAction}</b></span>}
        {state.blocked && <span className="rounded bg-amber-100 px-1 text-amber-800">{state.blocked}</span>}
        {state.quotationDaysLeft !== null && (
          <span className={cn("rounded px-1", state.quotationDaysLeft < 0 ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-sky-800")}>
            پیش‌فاکتور: {state.quotationDaysLeft < 0 ? "مهلت تمام شده" : `${toFaDigits(state.quotationDaysLeft)} روز مهلت`}
          </span>
        )}
      </div>
    </div>
  );
}
