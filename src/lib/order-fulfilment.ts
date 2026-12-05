// ─── Post-approval fulfilment maths (pure) ────────────────────────────────────
// Accounting, warehouse, shipping and settlement rules live here so the API, the UI and
// the tests agree on one definition. No React, no fetch.
import type { Order, PaymentDocument, QuotationHold, Shipment, OrderStatus } from "@/lib/types";
import { CONFIRMED_SALE_STATUSES, OPEN_STATUSES } from "@/lib/order-workflow";

const RIAL = 1;

/** Cheques never count until they clear; bounced/cancelled documents never count. */
export const countedPayments = (payments: PaymentDocument[] | null | undefined): PaymentDocument[] =>
  (payments ?? []).filter(doc => doc.status !== "bounced" && doc.status !== "cancelled");

export interface Settlement {
  /** order total in Rials */
  total: number;
  /** money actually received (cleared cash/transfer + cleared cheques) */
  paid: number;
  /** deposited at the bank but not yet cleared (e.g. cheque in process) */
  pending: number;
  /** total − paid − pending */
  remaining: number;
  /** paid / total (0..1), clamped */
  progress: number;
  /** «تسویه» when nothing is left */
  settled: boolean;
  /** a cheque or transfer is still awaiting clearance */
  awaitingClearance: boolean;
}

export function computeSettlement(order: Pick<Order, "total" | "payments">): Settlement {
  const docs = countedPayments(order.payments);
  const paid = docs.filter(doc => doc.status === "cleared").reduce((sum, doc) => sum + doc.amount, 0) * RIAL;
  const pending = docs.filter(doc => doc.status === "pending").reduce((sum, doc) => sum + doc.amount, 0) * RIAL;
  const total = order.total;
  const remaining = Math.max(0, total - paid - pending);
  return {
    total,
    paid,
    pending,
    remaining,
    progress: total <= 0 ? 1 : Math.min(1, (paid + pending) / total),
    settled: remaining === 0 && pending === 0,
    awaitingClearance: pending > 0,
  };
}

/** An approved order may not be marked delivered while a cheque/transfer is still uncleared. */
export function canMarkDelivered(order: Pick<Order, "total" | "payments" | "status">): { ok: boolean; reason?: string } {
  const settlement = computeSettlement(order);
  if (settlement.remaining > 0) {
    return { ok: false, reason: "مانده‌حساب سفارش تسویه نشده است؛ ابتدا سند دریافت/واریز ثبت کنید" };
  }
  if (settlement.awaitingClearance) {
    return { ok: false, reason: "چک یا واریزی در جریان تسویه است؛ تسویهٔ آن را ثبت کنید" };
  }
  return { ok: true };
}

export interface ShipmentInput {
  method: Shipment["method"];
  carrier: string;
  destination: string;
  vehiclePlate?: string | null;
  trackingNo?: string | null;
  driverPhone?: string | null;
  cost?: number | null;
  notes?: string;
  dispatchTime?: string | null;
}

/** Validates a shipping instruction — each method has its own required facts. */
export function validateShipment(input: Partial<ShipmentInput>): string | null {
  if (!input.method) return "روش ارسال را انتخاب کنید";
  if (!input.carrier?.trim()) {
    const needed: Record<Shipment["method"], string> = {
      van: "نام راننده یا ماشین", pickup: "نام پیک", courier: "نام شرکت پیک",
      freight: "نام باربری", customer_pickup: "نام تحویل‌گیرنده", other: "شرح روش ارسال",
    };
    return `برای این روش، ${needed[input.method]} الزامی است`;
  }
  if (!input.destination?.trim() || input.destination.trim().length < 5) return "نشانی مقصد ارسال را کامل وارد کنید";
  if (input.method === "van" && !input.vehiclePlate?.trim()) return "برای ارسال با ماشین، پلاک خودرو الزامی است";
  if ((input.method === "freight" || input.method === "courier") && !input.trackingNo?.trim()) return "شمارهٔ بارنامه/پیگیری باربری الزامی است";
  if (input.cost != null && (Number.isNaN(input.cost) || input.cost < 0)) return "هزینهٔ ارسال نامعتبر است";
  if (input.dispatchTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.dispatchTime)) return "ساعت بارگیری نامعتبر است";
  return null;
}

/** Stock may be issued only after accounting clears the order (credit/cheque sanity). */
export function canIssueFromWarehouse(order: Pick<Order, "status">): boolean {
  return order.status === "accounting_approved";
}

/** Quotation hold: prices and stock are locked for N days, no stock commitment yet. */
export function quotationExpiry(from: Date, days: number): string {
  return new Date(from.getTime() + Math.max(1, Math.min(90, days)) * 86_400_000).toISOString();
}

export function isQuotationExpired(hold: QuotationHold | null | undefined, at: Date = new Date()): boolean {
  return !!hold && new Date(hold.expiresAt).getTime() <= at.getTime();
}

/** Days left (ceil) — 0 means it expires today, negative means expired. */
export function quotationDaysLeft(hold: QuotationHold | null | undefined, at: Date = new Date()): number | null {
  if (!hold) return null;
  return Math.ceil((new Date(hold.expiresAt).getTime() - at.getTime()) / 86_400_000);
}

/**
 * One-line verdict used by the list and the detail header:
 * who must act next, and whether anything is blocking.
 */
export interface FulfilmentState {
  stage: "sales" | "finance" | "warehouse" | "logistics" | "settlement" | "done";
  nextAction: string | null;
  blocked: string | null;
  settlement: Settlement;
  quotationDaysLeft: number | null;
}

export function fulfilmentState(order: Order, at: Date = new Date()): FulfilmentState {
  const settlement = computeSettlement(order);
  const daysLeft = quotationDaysLeft(order.quotation, at);
  const blockedByQuotation = !!order.quotation && daysLeft !== null && daysLeft < 0
    ? "مهلت پیش‌فاکتور تمام شده است؛ قیمت‌ها باید بازبینی شوند"
    : null;

  const byStatus: Partial<Record<OrderStatus, FulfilmentState>> = {
    draft: { stage: "sales", nextAction: "ارسال برای تأیید", blocked: null, settlement, quotationDaysLeft: daysLeft },
    submitted: { stage: "sales", nextAction: "ارسال برای تأیید", blocked: null, settlement, quotationDaysLeft: daysLeft },
    pending_approval: { stage: "sales", nextAction: "تأیید یا رد توسط مدیر/سرپرست", blocked: null, settlement, quotationDaysLeft: daysLeft },
    approved: { stage: "finance", nextAction: "بررسی و تأیید حسابداری", blocked: blockedByQuotation, settlement, quotationDaysLeft: daysLeft },
    accounting_approved: { stage: "warehouse", nextAction: "صدور از انبار", blocked: null, settlement, quotationDaysLeft: daysLeft },
    warehouse_approved: { stage: "warehouse", nextAction: "آماده‌سازی و بسته‌بندی", blocked: null, settlement, quotationDaysLeft: daysLeft },
    processing: { stage: "logistics", nextAction: "ثبت ارسال (روش و مشخصات)", blocked: null, settlement, quotationDaysLeft: daysLeft },
    shipped: { stage: "logistics", nextAction: "ثبت تحویل و تسویه", blocked: canMarkDelivered(order).reason ?? null, settlement, quotationDaysLeft: daysLeft },
    completed: { stage: "done", nextAction: null, blocked: null, settlement, quotationDaysLeft: daysLeft },
    rejected: { stage: "done", nextAction: null, blocked: null, settlement, quotationDaysLeft: daysLeft },
    cancelled: { stage: "done", nextAction: null, blocked: null, settlement, quotationDaysLeft: daysLeft },
  };
  return byStatus[order.status]!;
}

/** Orders waiting for the accounting desk / warehouse desk — the two new work queues. */
export const pendingAccounting = (orders: Order[]) => orders.filter(order => order.status === "approved");
export const pendingWarehouse = (orders: Order[]) => orders.filter(order => order.status === "accounting_approved" || order.status === "warehouse_approved");
export const inTransit = (orders: Order[]) => orders.filter(order => order.status === "shipped");
export const unsettledConfirmed = (orders: Order[]) =>
  orders.filter(order => CONFIRMED_SALE_STATUSES.includes(order.status) && !computeSettlement(order).settled);
export const isOpenOrder = (order: Pick<Order, "status">) => OPEN_STATUSES.includes(order.status);
