# قرارداد رویدادهای برخط (Realtime) — Laravel Reverb / Echo

> **وضعیت: 📄 قرارداد پیشنهادی — پیاده‌سازی نشده.** هیچ رویداد شبیه‌سازی‌شده‌ای به‌عنوان «زنده» نمایش داده نمی‌شود؛ شبیه‌ساز داخلی فقط نقشهٔ دمو است و همه‌جا برچسب «دمو» دارد. اتصال Reverb/Echo وجود ندارد.

شبیه‌ساز داخلی (`useSimulation`) صرفاً برای نمایش دموست. در تولید، موقعیت‌ها و رویدادها از بک‌اند Laravel و از طریق **Reverb (WebSocket هم‌ساز Pusher)** با **Laravel Echo** دریافت می‌شوند. نام رویدادها و شکل داده‌ها همان است که فرانت فعلاً محاسبه می‌کند.

## اتصال

```ts
// src/infrastructure/realtime/echo.ts  (در تولید اضافه شود)
import Echo from "laravel-echo";
import Pusher from "pusher-js";

export const echo = new Echo({
  broadcaster: "reverb",
  key: process.env.NEXT_PUBLIC_REVERB_APP_KEY!,   // کلید عمومی کلاینت — امن برای مرورگر
  wsHost: process.env.NEXT_PUBLIC_REVERB_HOST!,
  wsPort: Number(process.env.NEXT_PUBLIC_REVERB_PORT ?? 8080),
  forceTLS: (process.env.NEXT_PUBLIC_REVERB_SCHEME ?? "https") === "https",
  enabledTransports: ["ws", "wss"],
  authEndpoint: "/api/broadcasting/auth",            // same-origin → Sanctum (cookie) یا امضای bearer
});
```

> هیچ secret سمت سرور (AppSecret ریورب، DB، کلید نقشه خصوصی) در باندل قرار نمی‌گیرد.

## کانال‌ها

| کانال | نوع | عضویت | محتوا |
|---|---|---|---|
| `presence-operations` | presence | سرپرست/عملیات/GM | آنلاین/آفلاین بودن مدیران و اپراتورها |
| `private-visitors.{visitorId}` | private | خود ویزیتور + ناظران مجاز | موقعیت و وضعیت همان ویزیتور |
| `private-dashboard` | private | نقش‌های مدیریتی | رویدادهای سطح سازمان (سفارش جدید، هشدار) |

احراز عضویت کانال‌های private/presence با `Broadcast::channel(...)` در `routes/channels.php` و اعمال Policy انجام می‌شود.

## رویدادها (نام — payload)

### `visitor.location.updated`
هر ~۳۰ ثانیه یا به‌ازای جابه‌جایی ≥ ۵۰ متر از اپلیکیشن اندروید:
```json
{ "visitorId": "user-vis-01", "lat": 32.6714, "lng": 51.7021, "accuracy": 12,
  "heading": 270, "speedKph": 28, "recordedAt": "2026-12-02T08:41:03Z", "source": "android" }
```

### `visitor.status.changed`
`{ visitorId, from: "moving", to: "at_customer", at: "…" }` — مقادیر: `not_started|moving|at_customer|on_break|offline`.

### `visit.checked_in` / `visit.checked_out`
`{ visitId, visitorId, customerId, at, lat, lng, distanceFromCustomerM }`

### `visit.completed` / `visit.missed`
`{ visitId, visitorId, customerId, outcome?, completedAt? }`

### `order.created` / `order.pending_approval`
`{ orderId, code, customerId, visitorId, total, status, itemCount }`

### `order.approved` / `order.rejected`
`{ orderId, code, status, by: userId, note?, at }`

### `route.started` / `route.completed` / `route.deviated`
`{ routeId, visitorId, at, … }` — `route.deviated` وقتی مسیر ثبت‌شده ≠ مسیر تخصیص‌یافته (آستانهٔ جغرافیایی سمت سرور).

### `attendance.checked_in` / `attendance.checked_out` / `attendance.late`
`{ visitorId, date, checkIn?, checkOut?, status, gpsVerified }`

### `task.assigned` / `task.overdue` / `task.completed`
`{ taskId, title, visitorId, priority, dueDate? }`

### `notification.created`
`{ notification: { id, category, title, body, priority, entityType?, entityId?, createdAt } }` — کلاینت bell را increment می‌کند و toast نشان می‌دهد.

## سمت فرانت — نگاشت به UI

| رویداد | واکنش UI |
|---|---|
| `visitor.location.updated` | به‌روزرسانی marker روی نقشه زنده + تریل مسیر |
| `visitor.status.changed` | Badge وضعیت در سایدبار/جدول + رنگ marker |
| `visit.*` | invalidate `["visits*"]`, `["dashboard*"]`؛ toast برای ناظر |
| `order.*` | invalidate `["orders*"]`, `["notifications*"]`؛ بج زنگ |
| `notification.created` | prepend به کش اعلان‌ها + badge تاپ‌بار |

## نکات پیاده‌سازی

- **Fallback:** اگر WebSocket قطع شد، React Query با `refetchInterval` (۳۰–۶۰ ثانیه) دادهٔ REST را تازه می‌کند.
- **Idempotency:** هر رویداد `id` یکتا دارد؛ کلاینت باید رویداد تکراری را نادیده بگیرد.
- **ترتیب:** برای موقعیت از `recordedAt` استفاده کنید نه زمان دریافت.
- **امنیت:** کانال private تضمین می‌کند فقط ناظر مجاز موقعیت ویزیتور را ببیند؛ مختصات هرگز روی کانال public پخش نمی‌شود.
- **مقیاس:** Reverb پشت Redis؛ برای چند نود، `REVERB_SCALING_ENABLED=true` و Redis مشترک.
