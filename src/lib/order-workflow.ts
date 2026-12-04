import type { Order, OrderStatus, OrderStatusHistoryEntry } from "@/lib/types";

export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ["pending_approval", "submitted", "cancelled"],
  submitted: ["pending_approval", "cancelled"],
  pending_approval: ["approved", "rejected", "cancelled"],
  approved: ["processing", "cancelled"],
  processing: ["completed", "cancelled"],
  completed: [],
  rejected: [],
  cancelled: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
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
