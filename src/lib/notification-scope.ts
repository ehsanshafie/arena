import type { AppNotification, DemoDataset, Role } from "@/lib/types";

/** Visitor-facing notifications must be tied to a business record owned by that visitor. */
export function notificationBelongsToVisitor(notification: AppNotification, visitorId: string, data: DemoDataset): boolean {
  const entityId = notification.entityId;
  if (!entityId) return false;

  switch (notification.entityType) {
    case "visitor":
      return entityId === visitorId;
    case "visit":
      return data.visits.some(visit => visit.id === entityId && visit.visitorId === visitorId);
    case "order":
      return data.orders.some(order => order.id === entityId && order.visitorId === visitorId);
    case "task":
      return data.tasks.some(task => task.id === entityId && task.visitorId === visitorId);
    case "customer":
      return data.customers.some(customer => customer.id === entityId && (
        customer.assignedVisitorId === visitorId || customer.createdBy === visitorId
      )) || data.visits.some(visit => visit.visitorId === visitorId && visit.customerId === entityId)
        || data.orders.some(order => order.visitorId === visitorId && order.customerId === entityId)
        || data.tasks.some(task => task.visitorId === visitorId && task.customerId === entityId);
    case "stop":
      return entityId.startsWith(`${visitorId}:`);
    default:
      return false;
  }
}

export function visibleNotifications(data: DemoDataset, userId: string, role: Role): AppNotification[] {
  if (role !== "visitor") return data.notifications;
  return data.notifications.filter(notification => notificationBelongsToVisitor(notification, userId, data));
}
