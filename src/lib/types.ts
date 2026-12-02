// ─── Cheraghestan Field Sales — Shared domain types (single source of truth) ───

export type Role = "general_manager" | "sales_supervisor" | "operations_manager" | "visitor";
export type VisitorStatus =
  | "online" | "offline" | "moving" | "at_customer" | "on_break"
  | "not_started" | "shift_completed" | "gps_disabled";
export type VisitStatus = "planned" | "assigned" | "in_progress" | "completed" | "missed" | "cancelled" | "rescheduled";
export type OrderStatus = "draft" | "submitted" | "pending_approval" | "approved" | "rejected" | "processing" | "completed" | "cancelled";
export type TaskStatus = "open" | "in_progress" | "done" | "overdue";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type RouteStatus = "planned" | "assigned" | "in_progress" | "completed" | "cancelled";
export type AttendanceStatus = "present" | "late" | "early_departure" | "absent" | "on_break";

export interface User {
  id: string; role: Role; name: string; phone: string; email: string;
  title: string; supervisorId: string | null; territoryIds: string[];
  status: VisitorStatus; dailyTarget: number; hireDate: string;
  avatarColor: string; initials: string;
}

export interface Territory {
  id: string; name: string; description: string;
  polygon: [number, number][]; // [lng, lat]
  color: string; priority: number; status: "active" | "inactive";
  supervisorId: string | null;
}

export type CustomerStatus = "active" | "inactive" | "prospect";
export interface Customer {
  id: string; name: string; category: string; contactPerson: string;
  phones: string[]; address: string; lat: number | null; lng: number | null;
  territoryId: string | null; assignedVisitorId: string | null;
  tags: string[]; status: CustomerStatus; outstandingBalance: number;
  createdAt: string; createdBy: string; notes: string[]; totalPurchases: number;
  lastVisitAt: string | null; nextVisitAt: string | null;
}

export interface Product {
  id: string; sku: string; name: string; category: string;
  unit: string; price: number; stock: number;
}

export interface OrderItem { productId: string; qty: number; unitPrice: number; discountPct: number; }
export interface Order {
  id: string; code: string; customerId: string; visitorId: string; visitId: string | null;
  items: OrderItem[]; total: number; status: OrderStatus; notes: string;
  createdAt: string; approvedAt: string | null; rejectedReason: string | null;
}

export interface Visit {
  id: string; visitorId: string; customerId: string;
  plannedAt: string; startedAt: string | null; completedAt: string | null;
  status: VisitStatus; purpose: string; result: string | null; notes: string;
  checkIn: { lat: number; lng: number } | null; checkOut: { lat: number; lng: number } | null;
  orderId: string | null; followUpRequired: boolean;
}

export interface RouteStop { customerId: string; sequence: number; etaMinutes: number | null; }
export interface SalesRoute {
  id: string; name: string; visitorId: string; date: string;
  startPoint: string; endPoint: string; stops: RouteStop[];
  status: RouteStatus; distanceKm: number; durationMin: number;
  simulated: boolean; createdAt: string;
}

export interface Task {
  id: string; title: string; description: string; visitorId: string; customerId: string | null;
  priority: TaskPriority; dueDate: string; status: TaskStatus; createdAt: string; completedAt: string | null;
}

export interface Attendance {
  id: string; visitorId: string; date: string;
  checkIn: string | null; checkOut: string | null; breakMinutes: number;
  status: AttendanceStatus; gpsVerified: boolean;
  checkInLocation: { lat: number; lng: number } | null;
  checkOutLocation: { lat: number; lng: number } | null; simulated: true;
}

export type NotificationCategory =
  | "visitor_offline" | "gps_unavailable" | "route_deviation" | "late_arrival" | "missed_visit"
  | "new_order" | "order_approval" | "new_customer" | "task_overdue" | "attendance_issue" | "territory_violation";

export interface AppNotification {
  id: string; category: NotificationCategory; title: string; body: string;
  priority: "low" | "medium" | "high"; createdAt: string; read: boolean;
  entityType?: string; entityId?: string; demo: true;
}

export type ActivityType =
  | "visitor.moving" | "visitor.arrived" | "visit.started" | "visit.completed" | "visit.missed"
  | "order.created" | "customer.created" | "visitor.offline" | "visitor.online"
  | "geofence.entered" | "route.deviation" | "attendance.checkin" | "task.completed" | "order.approved" | "shift.completed" | "route.created";

export interface ActivityEvent {
  id: string; type: ActivityType; message: string;
  visitorId?: string | null; customerId?: string | null;
  lat?: number | null; lng?: number | null; createdAt: string; demo: true;
}

export interface LocationRecord {
  visitorId: string; ts: string; lat: number; lng: number; speed: number; heading: number;
}

export interface DemoDataset {
  users: User[]; territories: Territory[]; customers: Customer[]; products: Product[];
  visits: Visit[]; orders: Order[]; routes: SalesRoute[]; tasks: Task[];
  attendance: Attendance[]; notifications: AppNotification[]; activities: ActivityEvent[];
  locations: LocationRecord[]; seedVersion: number; generatedAt: string;
}

// ─── API envelope ───
export interface ApiMeta { page: number; perPage: number; total: number; totalPages: number; }
export interface ApiEnvelope<T> { success: true; data: T; meta?: ApiMeta; }
export interface ApiError { success: false; error: { code: string; message: string; details?: unknown } }

// ─── Auth ───
export interface SessionUser { id: string; name: string; role: Role; title: string; phone: string; }

export const ROLE_LABELS: Record<Role, string> = {
  general_manager: "مدیر عامل",
  sales_supervisor: "سرپرست فروش",
  operations_manager: "مدیر عملیات",
  visitor: "ویزیتور",
};

export const VISITOR_STATUS_LABELS: Record<VisitorStatus, string> = {
  online: "آنلاین", offline: "آفلاین", moving: "در حال حرکت", at_customer: "در محل مشتری",
  on_break: "در استراحت", not_started: "شروع نشده", shift_completed: "پایان شیفت", gps_disabled: "GPS خاموش",
};

export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = {
  planned: "برنامه‌ریزی‌شده", assigned: "تخصیص‌یافته", in_progress: "در حال انجام",
  completed: "تکمیل‌شده", missed: "از دست رفته", cancelled: "لغو شده", rescheduled: "زمان‌بندی مجدد",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  draft: "پیش‌نویس", submitted: "ثبت‌شده", pending_approval: "در انتظار تأیید", approved: "تأیید شده",
  rejected: "رد شده", processing: "در حال پردازش", completed: "تکمیل شده", cancelled: "لغو شده",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: "باز", in_progress: "در حال انجام", done: "انجام‌شده", overdue: "سررسید گذشته",
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "کم", medium: "متوسط", high: "زیاد", urgent: "فوری",
};

export const ROUTE_STATUS_LABELS: Record<RouteStatus, string> = {
  planned: "برنامه‌ریزی‌شده", assigned: "تخصیص‌یافته", in_progress: "در جریان",
  completed: "تکمیل‌شده", cancelled: "لغو شده",
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: "حاضر", late: "تأخیر", early_departure: "خروج زودتر", absent: "غایب", on_break: "استراحت",
};

export const ORDER_STATUS_FLOW: OrderStatus[] = ["draft", "submitted", "pending_approval", "approved", "processing", "completed"];
