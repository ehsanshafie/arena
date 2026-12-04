# سطوح دسترسی (Access Levels) — راهنمای طراحی و قرارداد API

این سند قرارداد «سطح دسترسی‌ها» در صفحهٔ تنظیمات را برای سرپرست فروش (`sales_supervisor`) و ویزیتور (`visitor`) توضیح می‌دهد: مدل داده، محاسبهٔ سطح مؤثر، اعمال در UI و API، و نقشهٔ انتقال به Laravel.

## ۱) مدل سه‌سطحی

| سطح | کلید | معنا |
|---|---|---|
| بدون دسترسی | `none` | بخش از منو حذف، آدرس مستقیم مسدود و endpointها `403` |
| فقط نمایش | `view` | مشاهده و جست‌وجو مجاز؛ همهٔ نوشتن‌ها در UI غیرفعال و در سرور `403` |
| نمایش و ویرایش | `edit` | مشاهده + ثبت/ویرایش/حذف |

`edit` همیشه شامل `view` است (`levelRank()`). هیچ سطحی «ویرایش بدون نمایش» نمی‌سازد.

## ۲) کاتالوگ قابلیت‌ها

`src/lib/access-control.ts` تنها منبع حقیقت است: `ACCESS_MODULES` شامل ۷ ماژول و ۲۹ قابلیت (`ACCESS_FEATURE_KEYS`) است.

| ماژول | قابلیت‌ها |
|---|---|
| نمای کلی و داشبورد | `operations_dashboard`, `my_day`, `live_map` |
| مشتریان (CRM) | `customers_list`, `customer_profile`, `customer_contacts`, `customer_ledger`, `customer_create`, `customer_edit` |
| فروش و برنامه‌ریزی ویزیت | `visits`, `visit_planner`, `visit_reports`, `orders`, `order_create`, `order_approve`, `order_fulfill` |
| مسیر، قلمرو و کالا | `routes`, `territories`, `products` |
| تیم، حضور و وظایف | `visitors`, `attendance`, `tasks` |
| تحلیل و ارتباطات | `reports`, `promotions`, `notifications` |
| تنظیمات و پیکربندی | `settings`, `settings_access`, `settings_rules`, `settings_forms`, `settings_fields`, `settings_sync`, `data_reset` |

سطح «حساس» (مانده‌حساب مشتری، تأیید سفارش، سطح دسترسی، بازنشانی داده) در UI با نشان هشدار مشخص می‌شود.

## ۳) محاسبهٔ سطح مؤثر

```
سطح مؤثر = بازنویسی اختصاصی کاربر  →  در صورت نبود، پیش‌فرض نقش  →  در صورت نبود، پیش‌فرض کارخانه
```

- پیش‌فرض نقش‌ها در `ROLE_DEFAULT_LEVELS` نگه داشته می‌شود و برای دو نقش سرپرست/ویزیتور از تنظیمات قابل تغییر است.
- مدیر عامل و مدیر عملیات ماتریس ثابت دارند؛ مدیر عامل همیشه «ویرایش» است.
- `data_reset` هرگز به سرپرست/ویزیتور واگذار نمی‌شود.
- پاک‌سازی ورودی: `sanitizeLevels()` فقط کلیدهای شناخته‌شده و مقادیر معتبر را می‌پذیرد؛ کلید ناشناخته حذف می‌شود.

## ۴) اعمال سمت سرور

| ابزار | کاربرد |
|---|---|
| `accessState()` | خواندن تنظیمات از `demoStore.data.accessControl` |
| `sessionLevel(session, feature)` | سطح مؤثر جلسه |
| `sessionCanView/sessionCanEdit` | بررسی سریع در route handler |
| `requirePermission(req, perm)` | ماتریس ثابت **∧** سطح پیکربندی‌شده (از طریق `PERMISSION_ACCESS`) |
| `featureViewGate(feature)` / `featureEditGate(feature)` | گیت خواندن/نوشتن هر resource |

قواعد ثابت:
1. هر تغییر سطح، بلافاصله روی همهٔ اعضای نقش (بدون بازنویسی اختصاصی) اعمال می‌شود.
2. تغییر نقش یک کاربر، بازنویسی‌های اختصاصی او را پاک می‌کند.
3. ذخیرهٔ پیش‌فرض نقش با `version` (اثر انگشت `updatedAt`) انجام می‌شود؛ نسخهٔ کهنه ⇒ `409 STALE_ACCESS_STATE`.
4. هر تغییر در تاریخچهٔ فعالیت (`access.updated`) ثبت می‌شود.

## ۵) API

| متد | مسیر | دسترسی | توضیح |
|---|---|---|---|
| `GET` | `/api/v1/access-levels` | هر کاربر واردشده | مدیر عامل: پیکربندی کامل + فهرست افراد؛ سایرین: فقط `self` |
| `PATCH` | `/api/v1/access-levels` | مدیر عامل | `{ scope:"role", role, levels, version }` — وصلهٔ جزئی روی پیش‌فرض نقش |
| `POST` | `/api/v1/access-levels` | مدیر عامل | `{ scope:"user", userId, action:"set"|"reset"|"role", levels?, role? }` |
| `PUT` | `/api/v1/access-levels` | مدیر عامل | سطح مؤثر یک کاربر مشخص (برای اشکال‌زدایی/آزمون) |

نمونهٔ پاسخ `GET` برای مدیر عامل:

```json
{
  "success": true,
  "data": {
    "scope": "full",
    "canManage": true,
    "state": { "defaults": { "sales_supervisor": {...}, "visitor": {...} }, "overrides": {}, "updatedAt": null, "updatedBy": null },
    "people": [{ "id": "user-vis-01", "role": "visitor", "overrideCount": 0 }],
    "self": { "orders": "view" },
    "modules": [ { "key": "crm", "features": [ ... ] } ]
  }
}
```

## ۶) اعمال سمت کلاینت

- `useAccess()` (`src/lib/use-access.ts`): `canView(feature)`, `canEdit(feature)`, `level(feature)`, `screen.readOnly`.
- `AccessGuard` در `AppShell`: مسیر مسدود ⇒ هدایت به اولین صفحهٔ مجاز.
- `ReadOnlyNotice`: بنر «دسترسی فقط نمایش» بالای صفحه‌های خواندنی.
- منوی کنار، ناوبری موبایل، جستجوی سراسری و دکمه‌های عملیات همه از همین نقشه تغذیه می‌شوند.

## ۷) انتقال به Laravel

1. جدول `access_levels` با ستون‌های `role`, `feature`, `level` (enum: `none|view|edit`) و جدول `user_access_levels` برای بازنویسی.
2. Policy واحد `AccessLevelPolicy` که همان الگوریتم «بازنویسی → نقش → پیش‌فرض» را اجرا کند و در `Gate::before` برای GM باز باشد.
3. Middleware `EnsureFeatureAccess:feature,level` معادل `featureViewGate`/`featureEditGate` روی route groupها.
4. همان endpointهای بالا با Sanctum؛ `version` از `updated_at` جدول خوانده شود تا تضاد هم‌زمانی حفظ گردد.
5. فهرست قابلیت‌ها باید از یک منبع مشترک (JSON یا config) با فرانت تولید شود تا کلیدها واگرا نشوند.
