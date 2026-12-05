// ─── Cheraghestan Field Sales — Shared domain types (single source of truth) ───
import type { AccessControlState } from "./access-control";
export type { AccessControlState, AccessLevel } from "./access-control";

export type Role = "general_manager" | "sales_supervisor" | "operations_manager" | "visitor";
export type VisitorStatus =
  | "online" | "offline" | "moving" | "at_customer" | "on_break"
  | "not_started" | "shift_completed" | "gps_disabled";
export type VisitStatus = "planned" | "assigned" | "in_progress" | "completed" | "missed" | "cancelled" | "rescheduled";
/**
 * Lifecycle: draft → pending_approval → approved (sales) → accounting_approved (finance)
 * → warehouse_approved (stock issued) → processing (pick/pack) → shipped (on the road)
 * → completed (delivered & settled). «shipped» without delivery is a legal resting state.
 */
export type OrderStatus =
  | "draft" | "submitted" | "pending_approval" | "approved" | "rejected"
  | "accounting_approved" | "warehouse_approved" | "processing" | "shipped" | "completed" | "cancelled";
export type TaskStatus = "open" | "in_progress" | "done" | "overdue";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type RouteStatus = "planned" | "assigned" | "in_progress" | "completed" | "cancelled";
export type AttendanceStatus = "present" | "late" | "early_departure" | "absent" | "on_break";

export interface VisitPlanningAccess { mode: "all" | "assigned" | "selected"; territoryIds: string[]; customerIds: string[]; }

export interface User {
  id: string; role: Role; name: string; phone: string; email: string;
  title: string; supervisorId: string | null; territoryIds: string[];
  status: VisitorStatus; dailyTarget: number; hireDate: string;
  avatarColor: string; initials: string;
  /** Demo policy governing which customers may be selected for new visits and routes. */
  visitPlanningAccess?: VisitPlanningAccess;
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
  creditLimit: number;
  /** which price list this customer buys from (server re-prices orders against it) */
  priceTier: PriceTier;
  createdAt: string; createdBy: string; notes: string[]; totalPurchases: number;
  lastVisitAt: string | null; nextVisitAt: string | null;
  /** Admin-defined custom field values keyed by definition key (never columns) */
  customValues?: Record<string, CustomFieldValue>;
  /** bounded audit trail of value changes (latest last, max 20) — «تاریخچهٔ مقادیر» */
  customValuesHistory?: Array<{ at: string; by: string; values: Record<string, CustomFieldValue> }>;
  /** «سبد برند و کالا»: what this shop actually sells, brand by brand (unlimited rows) */
  marketLines?: CustomerMarketLine[];
  marketUpdatedAt?: string | null;
  marketUpdatedBy?: string | null;
}

export type PriceTier = "retail" | "wholesale" | "key_account";
export const PRICE_TIER_LABELS: Record<PriceTier, string> = {
  retail: "خرده‌فروشی", wholesale: "عمده‌فروشی", key_account: "مشتری کلیدی",
};
export interface Product {
  id: string; sku: string; name: string; category: string;
  unit: string; price: number; stock: number; brand: string;
  /** optional tier prices in integer Rials — fall back down the chain when absent */
  wholesalePrice?: number;
  keyAccountPrice?: number;
}

export interface OrderItem { productId: string; qty: number; unitPrice: number; discountPct: number; }

export type OrderPaymentMethod = "cash" | "card" | "transfer" | "cheque" | "credit" | "other";
export const ORDER_PAYMENT_METHOD_LABELS: Record<OrderPaymentMethod, string> = {
  cash: "نقدی", card: "کارتخوان", transfer: "حواله بانکی", cheque: "چک", credit: "نسیه", other: "سایر",
};

export interface OrderGift {
  productId: string; qty: number;
  /** why this gift was granted: a promotion or an authorized manual grant */
  reason: "promotion" | "manual";
  promotionId: string | null; promotionName: string | null;
  manualReason?: string | null;
  /** approving manager's user id — set for manual gifts (audit trail) */
  approvedById?: string | null;
  /** unit price snapshot recomputed server-side from product master at submit */
  unitPrice: number; totalValue: number;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  at: string;
  userId: string;
  userName: string;
  note?: string | null;
}

// ─── Fulfilment: shipping, payment documents, quotation hold ───
export type ShippingMethod = "van" | "pickup" | "courier" | "freight" | "customer_pickup" | "other";
export const SHIPPING_METHOD_LABELS: Record<ShippingMethod, string> = {
  van: "ماشین شرکت / وانت", pickup: "پیک موتوری", courier: "پیک شهری", freight: "باربری",
  customer_pickup: "تحویل حضوری در انبار", other: "سایر",
};

export type PaymentDocumentKind = "receipt" | "deposit" | "cheque";
export const PAYMENT_DOCUMENT_LABELS: Record<PaymentDocumentKind, string> = {
  receipt: "سند دریافت", deposit: "واریز بانکی", cheque: "چک",
};

export interface Shipment {
  method: ShippingMethod;
  /** plate / courier name / freight company — free text */
  carrier: string;
  vehiclePlate?: string | null;
  trackingNo?: string | null;
  driverPhone?: string | null;
  /** where it is going (may differ from the registered address) */
  destination: string;
  cost?: number | null;
  notes?: string;
  /** «HH:mm» planned/origin dispatch time on `shippedAt` */
  dispatchTime?: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  /** who/when signed for the delivery */
  deliveredTo?: string | null;
  shippedBy: string | null;
  updatedAt: string;
}

export interface PaymentDocument {
  id: string;
  kind: PaymentDocumentKind;
  /** amount in integer Rials */
  amount: number;
  /** ISO instant the money/doc was received */
  receivedAt: string;
  /** cheque only: maturity/due date (ISO date) */
  dueDate?: string | null;
  /** bank name, branch, tracking number… */
  reference?: string | null;
  notes?: string;
  /** cheque documents stay «در جریان» until the due date passes */
  status: "pending" | "cleared" | "bounced" | "cancelled";
  registeredBy: string;
  registeredAt: string;
  /** set by finance while verifying */
  verifiedBy?: string | null;
  verifiedAt?: string | null;
}

export interface QuotationHold {
  /** ISO instant the price/stock is locked until */
  expiresAt: string;
  days: number;
  createdBy: string;
  createdAt: string;
  note?: string;
}

export interface Order {
  id: string; code: string; customerId: string; visitorId: string; visitId: string | null;
  items: OrderItem[]; total: number; status: OrderStatus; notes: string;
  gifts: OrderGift[]; paymentMethod: OrderPaymentMethod;
  /** idempotency key generated client-side; server replays the original order on duplicates */
  clientRequestId?: string | null;
  /** true once stock has been committed for this order (released on cancel/reject) */
  stockCommitted?: boolean;
  /** Append-only lifecycle history for submit/approve/prepare/deliver/cancel/reject actions. */
  statusHistory?: OrderStatusHistoryEntry[];
  /** finance verification (accounting desk) */
  accountingApprovedAt?: string | null;
  accountingApprovedBy?: string | null;
  accountingNote?: string | null;
  /** stock issue (warehouse desk) */
  warehouseApprovedAt?: string | null;
  warehouseApprovedBy?: string | null;
  warehouseNote?: string | null;
  shipment?: Shipment | null;
  /** received money/documents — merchantable total = sum of amounts (excluding bounced/cancelled) */
  payments?: PaymentDocument[];
  /** quotation mode: price/stock locked for N days, no stock commitment until approved */
  quotation?: QuotationHold | null;
  /** true when the order was created as a quotation */
  isQuotation?: boolean;
  createdAt: string; approvedAt: string | null; rejectedReason: string | null;
}

// ─── Promotions & free goods ───
export type PromotionKind = "buy_x_get_y" | "buy_value_get_gift" | "category_gift" | "brand_gift";
/** quantity/value tier: when the trigger reaches `minQty` units or `minValue` Rials, grant `giftQty`.
 *  Tier offsets are alternative thresholds — the deepest qualified tier wins (single grant), never stacked with each other. */
export interface PromotionTier { minQty?: number | null; minValue?: number | null; giftQty: number }
export interface Promotion {
  id: string; name: string; description: string; kind: PromotionKind;
  priority: number; active: boolean;
  startsAt: string | null; endsAt: string | null;
  /** trigger product for buy_x_get_y */
  productId?: string | null;
  /** trigger category for buy_value_get_gift / category_gift */
  category?: string | null;
  /** trigger brand for brand_gift */
  brand?: string | null;
  /** quantity threshold (units) for quantity-based rules */
  buyQty?: number | null;
  /** value threshold (ریال) for buy_value_get_gift */
  minValue?: number | null;
  /** optional tiered thresholds — deepest qualified tier grants its giftQty (replaces buyQty/minValue/giftQty single-tier behavior) */
  tiers?: PromotionTier[] | null;
  /** false ⇒ once this promo applies, all other promos are skipped (stacking_blocked) */
  stackable?: boolean;
  /** total campaign grants allowed across all orders (null = unlimited) */
  usageLimitTotal?: number | null;
  /** per-customer grant cap (null = unlimited) */
  usageLimitPerCustomer?: number | null;
  /** campaign scope: limit to specific customers / territories / visitors (null/empty = all) */
  customerIds?: string[] | null;
  territoryIds?: string[] | null;
  visitorIds?: string[] | null;
  giftProductId: string; giftQty: number;
}

// ─── Dynamic customer fields (definitions are DATA, never schema columns) ───
/** table («گروه تکرارشونده»): a list of flat row objects keyed by column value from definition.options */
export type CustomFieldValue = string | number | boolean | string[] | null | Array<Record<string, string | number | boolean | null>>;
export interface FieldCondition {
  key: string; op: "equals" | "not_equals" | "filled";
  /** compared as text against the referenced field's rendered value (ignored for `filled`) */
  value?: string | null;
}
export type CustomFieldType =
  | "text" | "textarea" | "number" | "decimal" | "currency" | "percent"
  | "select" | "multiSelect" | "boolean" | "date" | "datetime"
  | "phone" | "email" | "url" | "address" | "gps"
  | "brand" | "product" | "productCategory" | "rating" | "image" | "file" | "table";
export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "متن کوتاه", textarea: "متن بلند", number: "عدد صحیح", decimal: "عدد اعشاری",
  currency: "مبلغ (ریال)", percent: "درصد", select: "گزینه تکی", multiSelect: "چندگزینه‌ای",
  boolean: "بله/خیر", date: "تاریخ", datetime: "تاریخ و زمان", phone: "تلفن", email: "ایمیل",
  url: "نشانی وب", address: "آدرس", gps: "موقعیت GPS", brand: "برند", product: "کالا",
  productCategory: "رده کالا", rating: "امتیاز (۱ تا ۵)", image: "تصویر", file: "فایل", table: "گروه تکرارشونده (جدول)",
};
export interface CustomFieldOption { value: string; label: string }
export interface CustomFieldGroup {
  id: string; name: string; description?: string; displayOrder: number;
}
export interface CustomFieldDefinition {
  id: string; groupId: string; key: string; label: string;
  description: string; placeholder: string;
  type: CustomFieldType; required: boolean; active: boolean;
  options: CustomFieldOption[];
  // ── Advanced validation rules (P8) — enforced server-side in validateCustomValues ──
  /** string-like: min length (after trim) */
  minLength?: number | null; /** string-like: max length (after trim) */
  maxLength?: number | null;
  /** string-like: ECMAScript regex (validated at write time) */
  pattern?: string | null;
  /** numeric: lower bound (inclusive) */
  min?: number | null; /** numeric: upper bound (inclusive) */
  max?: number | null;
  /** numeric format for `table` cells is free text; max rows (default 40) */
  maxRows?: number | null;
  /** conditional visibility — the field is hidden (and not required) unless the condition holds */
  visibleIf?: FieldCondition | null;
  /** conditional required — required only when the condition holds (in addition to `required`) */
  requiredIf?: FieldCondition | null;
  displayOrder: number; searchable: boolean; reportable: boolean;
  appliesTo: "all" | "retail" | "project"; // مشتریان عادی / پروژه‌ای
  /** definition revision — bumped on every PATCH; lets readers interpret stored answers against the definition they were given under */
  version: number;
  updatedAt?: string;
}

// ─── Market catalog (برندها، کالاها و رده‌های بازار) ───
/**
 * Why this exists: a shop may carry goods we do not stock. The catalog is the open,
 * append-only vocabulary of what the *market* sells — created by visitors in the field,
 * deduplicated by normalized name, and never limited to the internal product list.
 */
export type CatalogKind = "brand" | "product" | "category";
export type CatalogSource = "seed" | "product" | "field" | "import";
export interface CatalogEntity {
  id: string;
  kind: CatalogKind;
  /** display name exactly as entered (Persian) */
  name: string;
  /** normalized comparison key — unique per kind */
  norm: string;
  /** brands/products: the category they belong to (free text, optional) */
  category?: string | null;
  /** brands: who imports/distributes it — usually unknown in the field */
  owner?: string | null;
  /** products: brand this product belongs to, when known */
  brand?: string | null;
  /** products: pack/size label, e.g. «۱۰ وات» */
  unit?: string | null;
  aliases: string[];
  /** how many customers/observations mention it — the popularity signal */
  usageCount: number;
  /** internal product id when this entity mirrors our own SKU */
  productId?: string | null;
  source: CatalogSource;
  demo: true;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One line of «سبد برند و کالا» for a single customer. */
export interface CustomerMarketLine {
  id: string;
  /** brand entity id (the row group) */
  brandId: string | null;
  /** free-text brand as typed before it was linked */
  brandName: string;
  productId: string | null;
  productName: string;
  /** size/pack as the visitor says it, e.g. «۱۰ وات» */
  variant?: string | null;
  /** monthly units the shop moves for this line */
  monthlyQty?: number | null;
  /** approximate shop price in Rials (optional — price is rarely known) */
  price?: number | null;
  /** 1..5 shelf presence / facings strength */
  presence?: number | null;
  note?: string;
  updatedAt: string;
  updatedBy: string;
}

export const CATALOG_KIND_LABELS: Record<CatalogKind, string> = {
  brand: "برند",
  product: "کالا",
  category: "ردهٔ کالا",
};

// ─── Visit form builder (P9) ───
export type VisitFormFieldType =
  | "text" | "textarea" | "number" | "rating" | "select" | "boolean"
  | "gps" | "signature" | "photo" | "table";
export interface ReportTemplate {
  id: string; name: string; metric: string; dimension: string; days: number;
  createdAt: string; createdBy: string; demo: true;
}

export interface StopReview {
  id: string; visitorId: string; stopStartTs: string;
  action: "confirmed_visit" | "confirmed_stop" | "rejected";
  note: string; reviewedBy: string; reviewedAt: string; demo: true;
}
export const STOP_REVIEW_ACTION_LABELS: Record<StopReview["action"], string> = {
  confirmed_visit: "ویزیت تأیید شد",
  confirmed_stop: "توقف تأیید شد",
  rejected: "رد شد",
};

export interface VisitFormField {
  id: string; key: string; label: string;
  /** section title the field is grouped under in the fill-in form */
  section: string;
  type: VisitFormFieldType; required: boolean;
  placeholder: string;
  /** select options / table columns (as option objects) */
  options: CustomFieldOption[];
  maxRows?: number | null;
  displayOrder: number;
}
export interface VisitFormDefinition {
  id: string; name: string; description: string; active: boolean; version: number;
  createdAt: string; updatedAt: string;
  fields: VisitFormField[]; demo: true;
}
export interface VisitFormResponse {
  id: string; visitId: string | null; formId: string; formVersion: number;
  customerId: string | null; visitorId: string; submittedAt: string;
  /** gps answers are "lat,lng" strings; signature/photo answers are image data URLs; tables reuse the row-array shape */
  answers: Record<string, CustomFieldValue>;
  /** Snapshot at submission; absent on older responses. */
  formSnapshot?: { name: string; fields: VisitFormField[] };
  submittedBy?: string;
  demo: true;
}
export const VISIT_FORM_FIELD_TYPE_LABELS: Record<VisitFormFieldType, string> = {
  text: "متن کوتاه", textarea: "متن بلند", number: "عدد", rating: "امتیاز (۱ تا ۵)",
  select: "گزینه تکی", boolean: "بله/خیر", gps: "موقعیت GPS", signature: "امضا",
  photo: "تصویر", table: "جدول تکرارشونده",
};

export interface Visit {
  id: string; visitorId: string; customerId: string;
  plannedAt: string; startedAt: string | null; completedAt: string | null;
  status: VisitStatus; purpose: string; result: string | null; notes: string;
  checkIn: { lat: number; lng: number } | null; checkOut: { lat: number; lng: number } | null;
  orderId: string | null; followUpRequired: boolean;
  planningRequestId?: string;
  lastPlanningEditId?: string;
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
  /** Explicit source visit for follow-ups created on completion; absent in older records. */
  visitId?: string | null;
}

export type AttendanceMode = "fixed_staff" | "route_visitor";
/** Where a punch is allowed: a planned shop of the day, the office, or a manual admin entry. */
export type AttendanceTargetKind = "visit" | "office" | "manual";
export interface AttendanceTarget {
  label: string; lat: number; lng: number;
  /** absent on records created before this field existed */
  kind?: AttendanceTargetKind;
  customerId?: string | null;
  radiusM?: number;
}

/** Office / branch a visitor may punch in from when no shop is nearby. */
export interface WorkLocation {
  id: string; name: string; address: string; lat: number; lng: number;
  radiusM: number; active: boolean; /** visitors allowed here; empty = every visitor + fixed staff */ visitorIds: string[];
  note: string; demo?: boolean;
}

/** شیفت یک نوع پرسنل (پرسنل ثابت یا ویزیتور) — قابل ویرایش توسط مدیر. */
export interface AttendanceShiftRule {
  /** روز کاری است یا تعطیل (روزهای تعطیل، شیفت ندارد) */
  workingDay: boolean;
  start: string;
  end: string;
  /** آستانهٔ تأخیر برای همین نوع پرسنل */
  graceMinutes: number;
}

/** Self-service attendance policy, editable by the general manager only. */
export interface AttendanceSettings {
  /** visitors may punch at any of their planned shops of the day */
  allowVisitPunch: boolean;
  /** visitors may punch at a configured fixed location (office/warehouse) */
  allowOfficePunch: boolean;
  /** fixed staff (managers, accounting…) may also punch at configured locations */
  fixedStaffUseOffice: boolean;
  /** geofence radius for a shop punch */
  visitRadiusM: number;
  /** geofence radius for an office punch */
  officeRadiusM: number;
  maxAccuracyM: number;
  /** آستانهٔ تأخیر پیش‌فرض؛ اگر شیفت اختصاصی هر نوع تعریف شده باشد، آن مقدم است */
  graceMinutes: number;
  /** خروج تا این مدت پیش از پایان شیفت، «خروج زودتر» حساب نمی‌شود (مستقل از مهلت تأخیر) */
  earlyGraceMinutes: number;
  /** a punch with no GPS fix may be stored, but is flagged as unverified */
  allowWithoutGps: boolean;
  /** daily hours above this are highlighted as overtime */
  overtimeAfterMinutes: number;
  /** standard working minutes per day, for the month's expected-hours denominator */
  standardDailyMinutes: number;
  /** ساعت پیش‌فرض شیفت (مبنای سازگاری با نسخه‌های قبل) */
  shiftStart: string; shiftEnd: string;
  /** کمتر از این مدت کار در روز، «حضور مؤثر» حساب نمی‌شود (پیش‌فرض ۱۸۰ دقیقه) */
  minWorkMinutesForPresent: number;
  /** روز کاری بدون هیچ ثبت = غیبت */
  absenceCountsWhenNoPunch: boolean;
  /** روزهای تعطیل هفته (کلید انگلیسی سه‌حرفی: Fri …) — مبنای روزهای کاری گزارش */
  weekendDays: string[];
  /** شیفت اختصاصی هر نوع پرسنل؛ null = استفاده از پیش‌فرض‌ها */
  shifts: { fixed_staff: AttendanceShiftRule; route_visitor: AttendanceShiftRule } | null;
  updatedAt: string | null; updatedBy: string | null;
}
export interface AttendanceShift {
  start: string; end: string; workingDay: boolean; graceMinutes: number; timezone: string;
  /** مهلت «خروج زودتر» — مستقل از مهلت تأخیر */
  earlyGraceMinutes?: number;
  /** مبنای شیفت: تنظیمات مدیر یا پیش‌فرض محیطی */
  source?: "settings" | "default";
  /** اگر روز کاری نیست، دلیلش برای نمایش در کارت ثبت */
  closedReason?: string | null;
}
export interface AttendanceSelfState {
  mode: AttendanceMode;
  modeLabel: string;
  /** default destination (first allowed place) — kept for older callers */
  checkInTarget: AttendanceTarget | null;
  checkOutTarget: AttendanceTarget | null;
  /** every place the person may punch today: all planned shops + the allowed office */
  checkInTargets?: AttendanceTarget[];
  checkOutTargets?: AttendanceTarget[];
  radiusM: number;
  maxAccuracyM: number;
  shift: AttendanceShift;
  record: Attendance | null;
  settings?: {
    allowVisitPunch: boolean;
    allowOfficePunch: boolean;
    allowWithoutGps: boolean;
    overtimeAfterMinutes: number;
    standardDailyMinutes: number;
  };
}
export interface AttendanceRecord extends Attendance {
  userName: string;
  userRole: Role;
}
export interface Attendance {
  id: string; userId: string; visitorId: string | null; mode: AttendanceMode; date: string;
  checkIn: string | null; checkOut: string | null; breakMinutes: number;
  status: AttendanceStatus; gpsVerified: boolean;
  checkInLocation: { lat: number; lng: number } | null;
  checkOutLocation: { lat: number; lng: number } | null;
  checkInAccuracyM?: number | null; checkOutAccuracyM?: number | null;
  lateMinutes?: number; earlyDepartureMinutes?: number;
  /** where the punch happened — «first visit», «office» or «manual correction» */
  checkInTarget?: AttendanceTarget | null;
  checkOutTarget?: AttendanceTarget | null;
  /** admin who created/corrected the record manually */
  manualBy?: string | null;
  manualReason?: string | null;
  simulated: boolean;
}

export type NotificationCategory =
  | "visitor_offline" | "gps_unavailable" | "route_deviation" | "late_arrival" | "missed_visit"
  | "new_order" | "order_approval" | "new_customer" | "task_overdue" | "attendance_issue" | "territory_violation"
  | "long_stop" | "customer_inactive" | "credit_exceeded";

// ─── Automation rules (rule engine) ───
export type RuleTrigger =
  | "stale_gps"                 // tracked visitor has no fresh location
  | "long_stop"                 // stop longer than threshold (via geo-intel)
  | "missed_visit"              // planned visit start time passed with no check-in
  | "pending_approval_hours"    // order awaiting approval longer than threshold
  | "customer_inactive_days"    // active customer with no order in N days
  | "credit_exceeded"           // customer outstandingBalance > creditLimit
  | "overdue_followup_days";    // open task past dueDate by N days
export type RuleSeverity = "low" | "medium" | "high";
export interface RuleQuietHours { from: string; to: string } // "HH:mm" local 24h, overnight supported
export interface AutomationRule {
  id: string; name: string; trigger: RuleTrigger; enabled: boolean;
  /** threshold in the trigger's unit: minutes (stale_gps/long_stop), hours (pending_approval_hours), days (customer_inactive_days/overdue_followup_days), none (credit_exceeded) */
  threshold: number;
  severity: RuleSeverity;
  /** roles that should see the resulting notification (e.g. supervisors only) */
  targetRoles: Role[];
  quietHours: RuleQuietHours | null;
  /** per (rule, entity) suppression window in minutes */
  cooldownMin: number;
  createdAt: string; updatedAt: string; demo: true;
}
export const RULE_TRIGGER_LABELS: Record<RuleTrigger, string> = {
  stale_gps: "GPS بی‌داده / قدیمی",
  long_stop: "توقف طولانی غیرمنتظره",
  missed_visit: "ویزیت از دست رفته",
  pending_approval_hours: "سفارش در انتظار تأیید",
  customer_inactive_days: "مشتری بدون خرید",
  credit_exceeded: "عبور از سقف اعتبار",
  overdue_followup_days: "پیگیری سررسید گذشته",
};

export interface AppNotification {
  id: string; category: NotificationCategory; title: string; body: string;
  priority: "low" | "medium" | "high"; createdAt: string; read: boolean;
  entityType?: string; entityId?: string; demo: true;
  /** Resolved per-request only when the target is visible to the current user. */
  relatedHref?: string | null;
  /** set when created by the automation rule engine (suppresses duplicates by rule+entity+cooldown) */
  ruleId?: string | null;
}

export type ActivityType =
  | "visitor.moving" | "visitor.arrived" | "visit.started" | "visit.completed" | "visit.missed"
  | "order.created" | "customer.created" | "customer.location" | "customer.linked" | "visitor.offline" | "visitor.online"
  | "geofence.entered" | "route.deviation" | "attendance.checkin" | "attendance.checkout" | "task.completed" | "order.approved" | "order.rejected" | "order.processing" | "order.completed" | "order.cancelled" | "shift.completed" | "route.created" | "access.updated";

export interface ActivityEvent {
  id: string; type: ActivityType; message: string;
  visitorId?: string | null; customerId?: string | null;
  lat?: number | null; lng?: number | null; createdAt: string; demo: true;
}

export interface LocationRecord {
  visitorId: string; ts: string; lat: number; lng: number; speed: number; heading: number;
  /** GPS accuracy in meters when known — used for stop detection & trust scoring */
  accuracyMeters?: number;
  /** observation source: gnss hardware vs coarse network position */
  source?: "gps" | "network";
}

export interface DemoDataset {
  users: User[]; territories: Territory[]; customers: Customer[]; products: Product[];
  visits: Visit[]; orders: Order[]; routes: SalesRoute[]; tasks: Task[];
  attendance: Attendance[]; notifications: AppNotification[]; activities: ActivityEvent[];
  /** self-service attendance policy and punchable office locations */
  attendanceSettings: AttendanceSettings;
  workLocations: WorkLocation[];
  locations: LocationRecord[];
  customerFieldGroups: CustomFieldGroup[];
  customerFieldDefinitions: CustomFieldDefinition[];
  /** shared market vocabulary (brands / products / categories) — open, deduplicated */
  catalog: CatalogEntity[];
  promotions: Promotion[];
  automationRules: AutomationRule[];
  visitFormDefinitions: VisitFormDefinition[];
  visitFormResponses: VisitFormResponse[];
  stopReviews: StopReview[];
  reportTemplates: ReportTemplate[];
  /** Configurable access levels for Supervisor/Visitor (Settings → سطح دسترسی‌ها). */
  accessControl: AccessControlState;
  /** «گرید پورسانت» — admin-defined commission grades for products/categories/brands */
  commissionGrades: CommissionGrade[];
  /** per-visitor base rate + plan bonus tiers */
  visitorCompensation: VisitorCompensation[];
  /** sales targets for visitors and shops */
  salesTargets: SalesTarget[];
  seedVersion: number; generatedAt: string;
}

// ─── Sales compensation: commission grades, targets and plans ───
// How a visitor's monthly commission is calculated. The *admin* decides which grade
// (0% … high %) applies to a product, a product category or a brand, and the *server*
// always recomputes the money — the UI only previews it.

/**
 * Assignment scope of a commission grade.
 *  - `product`  : one SKU wins over everything else
 *  - `category` : all products of that category
 *  - `brand`    : all products of that brand
 */
export type CommissionScope = "product" | "category" | "brand";

/**
 * A commission grade — «گرید پورسانت».
 * `ratePct` is a *percentage of the net line total* paid to the visitor.
 * `ratePct = 0` is a legitimate, deliberate value: the goods count towards the
 * sales target but earn the visitor nothing (e.g. loss-leader cable).
 * `active=false` keeps the row for history without applying it.
 */
export interface CommissionGrade {
  id: string;
  scope: CommissionScope;
  /** product id / category name / brand name depending on `scope` */
  target: string;
  /** display name resolved at build time (never stored twice) — filled by the API */
  targetLabel?: string;
  ratePct: number;
  /** which visitors the grade applies to; empty = every visitor */
  visitorIds: string[];
  /** optional validity window (ISO); null = always */
  startsAt: string | null;
  endsAt: string | null;
  /** priority breaks ties when two grades of the same scope overlap (higher wins) */
  priority: number;
  active: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
  demo?: true;
}

/** One commission line: what a single product of a single order earned. */
export interface CommissionLine {
  orderId: string; orderCode: string; customerId: string; customerName: string;
  productId: string; productName: string; qty: number;
  /** net line total after discount (Rials) */
  net: number;
  /** applied grade, or null when the product falls in no grade and the base rate applies */
  gradeId: string | null;
  gradeLabel: string;
  /** human explanation: «گرید برند سیمند ۳٪» / «نرخ پایه ۲٪» */
  source: string;
  ratePct: number;
  commission: number;
  /** the accounting period this line belongs to, `YYYY-MM` in Tehran time */
  periodKey: string;
  /** the period the order was *booked* in (may differ when a transfer happened) */
  originalPeriodKey: string;
  transferred: boolean;
}

export type TargetPeriodType = "month";

/**
 * A sales target — «تارگت».
 * Targets are measured on *confirmed* sales (approved → completed) inside the period,
 * and are either assigned to a visitor (salesperson) or to a customer (shop).
 */
export interface SalesTarget {
  id: string;
  ownerType: "visitor" | "customer";
  ownerId: string;
  periodType: TargetPeriodType;
  /** `YYYY-MM` — Tehran calendar month key */
  periodKey: string;
  /** amount target in Rials */
  amount: number;
  /** optional unit/quantity target */
  qty: number | null;
  /** optional visit target (visitor targets only) */
  visitTarget: number | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

/** Extra per-visitor commission settings (base rate, monthly target amount…). */
export interface VisitorCompensation {
  visitorId: string;
  /** fallback rate when a product matches no grade */
  baseRatePct: number;
  /** optional monthly target in Rials — duplicated here so payroll needs one lookup */
  monthlyTargetAmount: number | null;
  /** monthly «plan» bonus tiers, evaluated on the achieved commission */
  bonusTiers: Array<{ minAchievedPct: number; bonusAmount: number; label: string }>;
  active: boolean;
  note: string;
  updatedAt: string;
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
  draft: "پیش‌نویس", submitted: "ثبت‌شده", pending_approval: "در انتظار تأیید", approved: "تأیید فروش",
  rejected: "رد شده", accounting_approved: "تأیید حسابداری", warehouse_approved: "تأیید انبار",
  processing: "در حال آماده‌سازی", shipped: "ارسال‌شده", completed: "تحویل‌شده", cancelled: "لغو شده",
};

/** Short labels for dense rows/chips. */
export const ORDER_STATUS_SHORT: Record<OrderStatus, string> = {
  draft: "پیش‌نویس", submitted: "ثبت", pending_approval: "منتظر تأیید", approved: "تأیید فروش",
  rejected: "رد", accounting_approved: "تأیید مالی", warehouse_approved: "تأیید انبار",
  processing: "آماده‌سازی", shipped: "ارسال", completed: "تحویل", cancelled: "لغو",
};

/** Badge tone per status — one place so every screen agrees. */
export const ORDER_STATUS_TONE: Record<OrderStatus, "slate" | "amber" | "sky" | "violet" | "green" | "rose"> = {
  draft: "slate", submitted: "sky", pending_approval: "amber", approved: "sky",
  rejected: "rose", accounting_approved: "violet", warehouse_approved: "violet",
  processing: "amber", shipped: "sky", completed: "green", cancelled: "rose",
};

/** Human-readable stage grouping used by lists, badges and the detail timeline. */
export const ORDER_STATUS_STAGE: Record<OrderStatus, "sales" | "finance" | "warehouse" | "logistics" | "closed"> = {
  draft: "sales", submitted: "sales", pending_approval: "sales", approved: "sales", rejected: "closed",
  accounting_approved: "finance", warehouse_approved: "warehouse", processing: "warehouse",
  shipped: "logistics", completed: "closed", cancelled: "closed",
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

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  "draft", "submitted", "pending_approval", "approved", "accounting_approved",
  "warehouse_approved", "processing", "shipped", "completed",
];
