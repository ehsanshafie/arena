import type { Order, OrderStatus, OrderStatusHistoryEntry } from "@/lib/types";

/**
 * Order state machine.
 *
 * sales side:      draft → pending_approval → approved
 * order desk:      approved → accounting_approved → warehouse_approved → (processing) → shipped → completed
 * reversibility:   any open stage may be cancelled (stock is released when committed)
 * refusal:         pending_approval → rejected (terminal)
 *
 * «shipped» may rest there for a while (on the road) and still be cancelled by operations
 * (returned to stock) — that is the one backwards move the demo allows.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ["pending_approval", "submitted", "cancelled"],
  submitted: ["pending_approval", "cancelled"],
  pending_approval: ["approved", "rejected", "cancelled"],
  approved: ["accounting_approved", "cancelled"],
  accounting_approved: ["warehouse_approved", "cancelled"],
  // an order may go straight to the loading bay, or sit in packing first
  warehouse_approved: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["completed", "cancelled"],
  completed: [],
  rejected: [],
  cancelled: [],
};

/** Stages where stock is held by the order (released on cancel). */
export const STOCK_COMMITTED_STATUSES: OrderStatus[] = [
  "approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed",
];

/** Stages that count as a confirmed sale in reports. */
export const CONFIRMED_SALE_STATUSES: OrderStatus[] = [
  "approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed",
];

/** Stages that still need a decision from one of the desks. */
export const OPEN_STATUSES: OrderStatus[] = [
  "draft", "submitted", "pending_approval", "approved", "accounting_approved", "warehouse_approved", "processing", "shipped",
];

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** Next step on the happy path (ignoring cancel) — used by the "next action" buttons. */
export function nextOrderStatus(from: OrderStatus): OrderStatus | null {
  return ORDER_TRANSITIONS[from].find(status => status !== "cancelled" && status !== "rejected") ?? null;
}

export function appendOrderStatusHistory(
  order: Pick<Order, "status" | "createdAt" | "visitorId" | "statusHistory">,
  nextStatus: OrderStatus,
  actor: { id: string; name: string },
  at: string,
  note?: string | null,
): OrderStatusHistoryEntry[] {
  const history = order.statusHistory?.length
    ? [...order.statusHistory]
    : [{ status: order.status, at: order.createdAt, userId: order.visitorId, userName: "ثبت‌کنندهٔ سفارش" }];
  history.push({ status: nextStatus, at, userId: actor.id, userName: actor.name, note: note?.trim() || null });
  return history;
}
