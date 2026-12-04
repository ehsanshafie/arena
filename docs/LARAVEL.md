# راهنمای اتصال بک‌اند Laravel (جایگزینی mock)

هدف: بدون تغییر UI، تمام `/api/v1/*` توسط پروژهٔ Laravel سرو شود. فرانت از قبل لایهٔ انتزاعی (`LaravelApiProvider`) و قرارداد پاکت/خطا را دارد.

## ۱) پروژه و پکیج‌ها

```bash
laravel new cheraghestan-api   # یا پروژهٔ موجود
composer require laravel/sanctum
php artisan install:api        # routes/api.php + Sanctum (Laravel 11/12)
```

## ۲) محیط (`.env` لاراول)

```env
APP_URL=https://panel.example.com
DB_CONNECTION=mysql
BROADCAST_CONNECTION=reverb
QUEUE_CONNECTION=redis
CACHE_STORE=redis
SESSION_DRIVER=redis
SANCTUM_STATEFUL_DOMAINS=panel.example.com
```

فرانت (`.env.local`):

```env
DATA_PROVIDER=laravel
LARAVEL_API_BASE_URL=https://panel.example.com/api
LARAVEL_API_VERSION=v1
LARAVEL_API_TIMEOUT_MS=15000
LARAVEL_AUTH_STRATEGY=bearer
```

## ۳) پایگاه داده (نگاشت از دیتاست دمو)

جداول پیشنهادی (ستون‌ها با JSONهای `data/demo-store.json` هم‌تراز):

- `users` (role: enum general_manager|sales_supervisor|operations_manager|visitor; supervisor_id self-FK؛ daily_target int)
- `territories` (name, polygon json/`geometry` (MySQL spatial), color, priority tinyint, status)
- `customers` (category, contact_person, phones json, address, lat/lng decimal(10,7), territory_id FK, assigned_visitor_id FK, tags json, status, outstanding_balance bigint, total_purchases bigint, last/next_visit_at)
- `products` (sku unique, name, category, brand, unit, price bigint, nullable `wholesale_price`/`key_account_price` bigint, stock int); keep the SKU uniqueness check case-insensitive and store all currency in integer Rials.
- `visits` (visitor_id, customer_id, planned_at, check_in/out_at, status, outcome, notes, lat/lng)
- `orders` (code unique, customer_id, visitor_id, visit_id nullable, status enum, total bigint, is_draft)
- `order_items` (order_id, product_id, qty, unit_price, line_total) ← `totalSpent` و موجودی از اینجا محاسبه/کاهش می‌یابد
- `routes` + `route_stops` (route_id, customer_id, sequence, eta_minutes)
- `attendances` (visitor_id, date unique-per-user, check_in/out_at, break_minutes, status, gps_verified)
- `tasks` (visitor_id, customer_id nullable, priority, due_date, status)
- `notifications` (notifiable morph → users؛ category, priority, read_at) + جدول `activities` (تایم‌لاین)
- `visitor_locations` (visitor_id, lat, lng, accuracy_meters, speed, heading, source, recorded_at, received_at) — با retention ۹۰ روزه
- `customer_field_groups` (id, name, description, display_order) و `customer_field_definitions` (id, group_id FK, key unique, label, type, options json, required bool, active bool, display_order, searchable, reportable, applies_to)؛ مقادیر در ستون JSON روی `customers.custom_values` — **هرگز ستون مجزا به‌ازای هر فیلد ساخته نشود**
- `promotions` (id, name, description, kind enum, priority, active, starts_at nullable, ends_at nullable, product_id?, category?, brand?, buy_qty nullable, min_value nullable, gift_product_id FK, gift_qty) + `order_gifts` (order_id FK, product_id FK, qty, reason enum promotion|manual, promotion_id nullable, manual_reason nullable, unit_price, total_value) — ارزش هدیه در سرور محاسبه می‌شود
- `orders.client_request_id nullable unique` (ایدمپوتنسی ثبت از کلاینت/اپ اندروید) + `orders.payment_method enum`

## ۴) API — همان قرارداد `docs/API.md`

- Controllerها زیر namespace `App\Http\Controllers\Api\V1`؛ مسیرها در `routes/api.php` با پیشوند `v1`.
- پاسخ همیشه پاکت `{ success, data, meta? }`؛ خطا `{ success:false, error:{code,message,details?} }`.
- `FormRequest` برای اعتبارسنجی (به‌جای Zod سمت سرور؛ همان قواعد: تلفن `regex:/^0\d{9,10}$/` و موبایل `/^09\d{9}$/`).
- Pagination: `paginate(per_page≤200)` + تبدیل به `meta`؛ جستجو با `where like` یا full-text؛ نرمال‌سازی ارقام/ی/ک در یک `SearchNormalizer` مشترک.
- کدهای خطا ثابت: `VALIDATION_ERROR(422)`, `NOT_FOUND(404)`, `DUPLICATE_PHONE(409)`, `INVALID_CREDENTIALS(401)`.
- خروجی‌های پولی با `resources` و بدون اعشار (ریال).

## ۵) احراز هویت و مجوز

- ورود: `POST /v1/auth/login` → `{ user, token }` با `$user->createToken('panel')->plainTextToken`.
- همهٔ روت‌ها جز login با `auth:sanctum`؛ نقش از `user.role` خوانده می‌شود.
- **Policy به‌ازای resource** (`CustomerPolicy`, `OrderPolicy`, `RoutePolicy`, `TerritoryPolicy`, `ReportPolicy`, `SettingsPolicy`)؛ منطق exactly مانند ماتریس `src/lib/permissions.ts`:
  - `general_manager`: همه‌چیز.
  - `sales_supervisor`: تیم تحت پوشش (`supervisor_id = auth()->id()`) + مشتریان همان تیم؛ تأیید سفارش.
  - `operations_manager`: نقشه/مسیر/حضور/قلمرو/وظایف؛ بدون تأیید سفارش و بدون تنظیمات.
- Middleware کمکی: `role:general_manager,sales_supervisor` یا استفاده از `Gate::allows('orders.approve', $order)`.
- Frontend: نقش/مجوزها از پاسخ login + endpoint `/v1/auth/me` گرفته شود؛ ماتریس کلاینت فقط نمایش را کنترل می‌کند، **امنیت قطعاً سمت سرور است**.

## ۶) لحظه‌ای (Real-time)

- `php artisan reverb:install` و راه‌اندازی Reverb (پشت nginx/supervisor).
- رویدادها `ShouldBroadcast` و کانال‌های `routes/channels.php` طبق `docs/REALTIME.md`.
- اپلیکیشن اندروید موقعیت را با همان payload به `POST /v1/locations` می‌فرستد؛ سرور `VisitorLocationRecorded` را broadcast می‌کند.

## ۷) برد/نقشهٔ عملیات

- همان شکل خروجی GeoJSON برای قلمروها؛ تبدیل `MultiPolygon` به geometry ستون.
- برای ترافیک واقعی می‌توانید به جای DemoRoutingProvider از **OSRM self-hosted** (Profile ماشین) استفاده کنید؛ فرانت بدون تغییر مسیر پاسخ `{ code:"Ok", routes:[{ distance, duration, geometry }] }` را می‌پذیرد — آداپتر در `src/infrastructure/maps/routing.ts` از قبل جداست.

## ۸) مهاجرت دادهٔ دمو (اختیاری)

`php artisan db:seed --class=DemoSeeder` که JSONهای `data/demo-store.json` را می‌خواند و جداول را پُر می‌کند؛ برای بازتولید محیط ارزیابی بسیار مفید است. پس از استقرار، `demo/reset` باید غیرفعال یا فقط برای نقش `general_manager` باشد.

## ۹) تست و استقرار

- Feature test برای هر endpoint (وضعیت + پاکت + Policy 403/401).
- CI: GitHub Actions — `php artisan test`، `pint`، `phpstan`.
- استقرار: FrankenPHP/Octane پشت nginx؛ صف‌ها با Horizon؛ Reverb با `reverb:start` تحت supervisor؛ Health-check `/up` پشت مانیتورینگ.

## چک‌لیست تحویل

- [ ] همهٔ مسیرهای `docs/API.md` با همان نام/متد پیاده شوند
- [ ] Sanctum + Policy برای تمام writeها
- [ ] Reverb + Echo متصل و رویدادها تست شوند
- [ ] موتور پروموشن سمت سرور (یا سرویس مشترک) با همان قوانین اولویت/تعارض؛ کلاینت فقط پیش‌نمایش
- [ ] `PATCH /v1/customers/{id}` با `customValues` و اعتبارسنجی سمت سرور (کلیدهای ناشناخته ⇒ 422)
- [ ] حذف فیلد سفارشی دارای مقدار ⇒ `409 FIELD_IN_USE` (یا soft-delete + active=false)
- [ ] Rate limit روی login (مثلاً ۵ تلاش/دقیقه به‌ازای IP+username)
- [ ] لاگ ساخت‌یافته + Sentry + پشتیبان‌گیری شبانهٔ DB
- [ ] `DATA_PROVIDER=laravel` در محیط production فرانت

> **از ممیزی v3 (۲۰۲۶-۱۲-۰۲):** دمو اکنون «معنای دقیق» رفتار مورد انتظار را در `src/app/api/v1/orders` پیاده کرده است — قیمت از مأخذ، سقف تخفیف نقش، کسر/آزادسازی موجودی، سقف اعتبار با override ثبت‌شده برای مدیر، بازاجرای موتور پروموشن برای هدایا، ایدمپوتنسی `clientRequestId`. هنگام پیاده‌سازی ماژول Order در Laravel، همین معنا را با تراکنش و Policy واقعی پیاده کنید. همچنین خواندن‌ها در دمو آزادند؛ در تولید، Policy به‌ازای تیم/قلمرو/خود-ویزیتور الزامی است. جزئیات: docs/CODE_AUDIT.md §1 و §10.

## لایهٔ Seam (Repository) — وضعیت فعلی

فقط برشِ **سفارشات (orders)** پشت اینترفیس `OrderRepository` (`src/infrastructure/repositories/`) قرار گرفته است: `list / findById / findByClientRequestId / insert`. پیاده‌سازی mock روی `demoStore` سوار است و با تست (`tests/repositories.test.ts`) اثبات شده؛ پیاده‌سازی Laravel از `LaravelApiProvider` استفاده می‌کند و تا تنظیم نبودن `LARAVEL_API_BASE_URL` با خطای شفاف `LaravelNotConfiguredError` شکست می‌خورد (هرگز «اتصال نمایشی» جعل نمی‌کند). `getOrderRepository()` با `DATA_PROVIDER=mock|laravel` انتخاب می‌کند و provider ناشناخته fail-closed رد می‌شود.

**مسیرهای API فعلی هنوز مستقیماً از `demoStore` می‌خوانند** (به‌ویژه جریان ثبت سفارش که به `demoStore.mutate` اتمی متکی است) — مهاجرت کاملِ مسیرها پشت seam در یک پاس اختصاصی با رگرسیون کامل انجام می‌شود. هیچ اینترفیس سرتاسری برای بقیهٔ دامنه‌ها (مشتری/ویزیت/محصول/…) تعریف نشده و نباید چنین ادعایی شود.
