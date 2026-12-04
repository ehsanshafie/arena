# معماری پنل چراغستان

## نمای کلی

```
مرورگر (React 19 / Next.js 16.5 App Router)
   │  fetch same-origin  →  /api/v1/*
   ▼
لایهٔ BFF نمایشی (Route Handlers در src/app/api/v1)
   │  در تولید: ❌ حذف/پراکسی می‌شود
   ▼
DATA_PROVIDER=mock → demoStore (data/demo-store.json)
DATA_PROVIDER=laravel → LaravelApiProvider →  ${LARAVEL_API_BASE_URL}/v1  (Sanctum)
```

فرانت‌اند **هرگز** مستقیم به پایگاه داده یا سرویس‌های جانبی وصل نمی‌شود؛ تنها درگاه داده `src/infrastructure/api/client.ts` است که روی پاکت واحد کار می‌کند. این یعنی تعویض بک‌اند بدون تغییر UI انجام می‌شود.

## لایه‌ها

### 1) ارائه (App Router)
- گروه مسیر `(app)` پس از ورود؛ `(auth)` برای صفحهٔ ورود.
- Layout مشترک: سایدبار نقش-محور، تاپ‌بار (جستجوی سراسری `Ctrl/⌘+K`، زنگ اعلان، پروفایل)، درون‌ریزهای RTL و توکن‌های برند (`tailwind.config.ts`).
- هر صفحهٔ ماژول یک route segment است؛ حالت سرور حداقلی و منطق تعاملی سمت کلاینت (`"use client"`) به‌خاطر نقشهٔ زنده و React Query.

### 2) دریافت داده
- **TanStack Query** برای کش/refetch/invalidation (`queryKey`ها به‌ازای هر ماژول).
- **Zustand** برای دو استور کاملاً کلاینتی:
  - `useAuth` — حساب نمایشی انتخاب‌شده (`localStorage`، کاربر + نقش؛ هیچ توکن/cookie نشست صادر نمی‌شود).
  - `useSimulation` — موتور شبیه‌سازی زنده (۱ ثانیه‌ای): موقعیت ویزیتورها، پیشرفت ویزیت‌ها، رویدادهای تصادفی.
- خطاها با Toast سراسری؛ حالت خالی (`EmptyState`) و خطا (`ErrorState`) اجباری در هر فهرست.

### 3) لایهٔ API نمایشی
- هر منبع در `src/app/api/v1/<resource>/route.ts` با **Zod** اعتبارسنجی می‌شود.
- کمک‌کننده‌های مشترک (`src/lib/api-helpers.ts`): پاکت `ok/created/fail/notFound/zodFail`، `listQuery` (جستجو/فیلتر/مرتب‌سازی/صفحه‌بندی)، `withErrors` (نگاشت خطاهای نامشخص به `500 INTERNAL_ERROR`)، `normalizeSearch` (ارقام فارسی و ی/ک).
- پایداری: `demoStore` (`src/infrastructure/mock/store.ts`) کل دیتاست را در حافظه نگه می‌دارد و پس از هر `mutate` روی `data/demo-store.json` می‌نویسد؛ با `POST /api/v1/demo/reset` بازتولید قطعی می‌شود.

### 4) نقشه و مسیریابی
- **MapLibre GL**؛ تایل پیش‌فرض OSM (قابل تعویض با `NEXT_PUBLIC_MAP_TILE_URL`). توجه: استفادهٔ سنگین/تجاری نیازمند تایل‌سرور اختصاصی یا سرویس دارای SLA است.
- کلاسترینگ مشتریان با `supercluster`-مانند سمت کلاینت؛ نشان ویزیتور با `.visitor-marker` (چرخش ۴۵ درجه + پالس برای `at_customer`).
- مسیریابی از طریق `RoutingProvider` (`src/infrastructure/maps/routing.ts`):
  - `OsrmRoutingProvider` پیش‌فرض: سرویس عمومی و رایگان OSRM (`https://router.project-osrm.org`)، بدون کلید؛ ماتریس جاده‌ای distance/time برای ترتیب توقف‌ها + هندسهٔ route واقعی. از `NEXT_PUBLIC_OSRM_BASE_URL` برای نمونهٔ جایگزین استفاده می‌شود.
  - `DemoRoutingProvider` فقط fallback آفلاین و به‌صورت شفاف برچسب‌خورده است؛ فاصلهٔ هندسی آن نباید با مسافت جاده‌ای اشتباه گرفته شود.
  - سرویس عمومی OSRM تضمین دسترس‌پذیری یا ترافیک زنده ندارد؛ برای تولید پرترافیک، OSRM را خودتان میزبانی کنید.
- قلمروها: چندضلعی‌های نمایشی (octagon) حول مراکز مناطق اصفهان (`ISFAHAN_DISTRICTS`)؛ دادهٔ واقعی نیازمند پلی‌گون GIS است.

### 5) مجوزها (Permissions)
- ماتریس نقش→مجوز در `src/lib/permissions.ts` (`PERMISSION_MATRIX`)؛ سه نقش سازمانی و نقش `visitor`. مدیریت کاتالوگ کالا (`products.manage`) به مدیرعامل و مدیر عملیات داده شده و API نیز سمت سرور آن را کنترل می‌کند.
- **هشدار امنیتی:** در mock، routeها نقش را با `x-demo-user-id` قابل‌جعل‌شده resolve می‌کنند و permissionها را سمت سرور بررسی می‌کنند؛ این فقط برای دادهٔ ساختگی است. در تولید احراز هویت باید با Laravel Sanctum و **Policy + Gate** انجام شود.

### 5.5) موتور هدایا و پروموشن‌ها
- منطق خالص در `src/lib/promotions.ts`: `evaluatePromotions(lines, promos, products, now)` — بدون وابستگی به UI.
- قوانین: اولویت (`priority` نزولی سپس `id`)، مصرف تعداد محرک توسط پروموشن اولویت‌دار، یک‌بار اعطای هر کالای هدیه (`conflict_gift`)، رد صریح منقضی/غیرفعال، محاسبهٔ «مانده تا واجد شرایط شدن» (`hints`).
- فرانت فقط **پیش‌نمایش** می‌دهد؛ `POST /orders` ارزش هدایا را در سرور از مأخذ کالا بازمحاسبه می‌کند. ایدمپوتنسی ثبت با `clientRequestId`.

### 5.6) فیلدهای سفارشی مشتری (بدون تغییر اسکیما)
- تعریف‌ها (`customerFieldGroups`/`customerFieldDefinitions`) داده‌اند: برچسب، کلید پایدار، نوع (۲۲ نوع)، گزینه‌ها، اجباری/فعال، ترتیب، قابلیت جستجو/گزارش.
- مقادیر روی خود مشتری: `customer.customValues = { key: value }`؛ `src/lib/field-defs.ts` Coercion + اعتبارسنجی مشترک کلاینت/سرور؛ حذف فیلد دارای مقدار `409 FIELD_IN_USE` (به‌جای حذف: غیرفعال‌سازی).

### 5.7) هوش موقعیت (GPS intelligence)
- `src/lib/geo-intel.ts` (خالص، تست‌شده): `detectStops` (پنجرهٔ غلتان حول مرکز تجمعی؛ حداقل نمونه/مدت/شعاع قابل تنظیم؛ سطح اطمینان از دقت و تعداد نمونه) و `locationQuality` (شکاف >۱۰ دقیقه، پرش غیرممکن >۶۰ m/s، timestamp تکراری، در دسترس نبودن دقت ⇒ نمرهٔ ۰–۱۰۰ و سطح high/medium/low/insufficient).
- بازپخش در تب «پخش مسیر GPS» (`PlaybackPanel`): پخش/مکث/سرعت ۱–۳۰x، نوار زمان جلالی، نشانگر حرکت روی نقشه، توقف‌های تطبیق‌شده با نزدیک‌ترین مشتری (≤۱۵۰ متر) — همراه با برچسب «توقف الزاماً ویزیت نیست».

- **Seam سفارشات پشت `OrderRepository`**: اینترفیس + پیاده‌سازی mock (روی demoStore، اثبات‌شده با تست) + پیاده‌سازی Laravel خنثی (بدون env خطای شفاف می‌دهد)؛ مسیرها هنوز مهاجرت نکرده‌اند.

### 5.8) حالت آفلاین — الگوی Outbox
- `src/lib/offline-outbox.ts`: صف محلی با وضعیت‌های صریح `pending|syncing|failed` + `clientRequestId` برای ایدمپوتنسی. ذخیره‌سازی **IndexedDB اول با fallback محلی localStorage** و مهاجرت یک‌بارهٔ تأییدشدهٔ دادهٔ قدیمی (کلید قدیمی rename می‌شود، حذف نمی‌شود). Kind های پشتیبانی‌شده: `order.create`، `visit.complete`، `customer.note` (در فلوهای سفارش/ویزیت/مشتری هنگام قطعی شبکه وارد صف می‌شوند). `flushOutbox()` با رویداد `window.online`، در چیپ بالای صفحه و در «مرکز همگام‌سازی» (تنظیمات › مرکز همگام‌سازی) از طریق `SyncChip`/`SyncCenter` اجرا می‌شود.
- سفارش بدون اتصال هرگز به‌عنوان «ثبت‌شده» نمایش داده نمی‌شود: توست زرد صریح + چیپ همگام‌سازی + حذف از فرم برای ادامهٔ کار.

### 5.9) مرز امنیت و قابلیت اطمینان (از ممیزی v3)
- **مرجعیت سرور در سفارش**: قیمت از مأخذ (`products.price`)، مجموع‌ها با ریاضی صحیح ریالی (`order-math.ts`)، سقف تخفیف به تفکیک نقش، بررسی موجودی پرداختی+هدیه، سقف اعتبار (مدیر override مجاز و ثبت می‌شود)، اجرای مجدد موتور پروموشن روی سرور برای هدایا، ایدمپوتنسی با `clientRequestId`. جزئیات: `docs/CODE_AUDIT.md`.
- **احراز/مجوز دمو سمت سرور**: routeهای محافظت‌شده هویت را از `x-demo-user-id` (فقط در mock) resolve می‌کنند و gateهای `requireAuth`/`requirePermission` نقش را بررسی می‌کنند. این هدر قابل جعل است و مرز امنیتی برای دادهٔ واقعی نیست؛ ورود محدودیت تلاش دارد، خروج کلاینت state محلی را پاک می‌کند. Sanctum/Policy برای تولید الزامی است.
- **پایداری ذخیرهٔ دمو**: نوشتن اتمیک (tmp+rename)، قرنطینهٔ اسنپ‌شات خراب، پرتاب خطا در persistence ناموفق، غیرفعال با `DATA_PROVIDER≠mock` یا `DEMO_STORE_PERSIST=0`.
- **Outbox آفلاین**: بازیابی lease خراب‌شده (syncing↦pending)، Backoff نمایی با سقف، طبقه‌بندی خطا (network/5xx دوباره‌تلاش؛ 4xx/validation → failed)، قفل بین‌تبی + BroadcastChannel. هستهٔ خالص: `outbox-core.ts`.

### 6) تاریخ و اعداد
- تقویم **جلالی** برای نمایش (`jalaali-js` + `formatJalali`)، ارقام فارسی (`toFaDigits`) فقط در رندر؛ در API/ذخیره‌سازی همیشه ASCII/ISO.
- اعداد بزرگ: قالب ریالی فشرده (`formatRialCompact`) با عنوان «ریال».

## چک‌لیست سخت‌سازی برای تولید

1. فعال‌سازی `DATA_PROVIDER=laravel` و حذف/پراکسی‌کردن route handlers نمایشی.
2. Sanctum + Policy برای همهٔ روت‌های حساس؛ نقش در token claims؛ بررسی مجوز سمت سرور.
3. CSP سخت‌گیرانه، `X-Frame-Options`، محدودیت نرخ روی `/auth/login`، قفل حساب پس از چند تلاش ناموفق.
4. چرخش کلیدها: هیچ secret در باندل؛ فقط `NEXT_PUBLIC_*` عمومی است.
5. مهاجرت داده: از همین `demo-store.json` به‌عنوان نمونهٔ نگاشت (mapping) به Eloquent استفاده شود.
6. تست: واحد (Vitest) + E2E (Playwright) روی جریان تأیید سفارش و ساخت مسیر.
7. مانیتورینگ: Sentry + لاگ ساخت‌یافته + health-check در `/api/health`.

## تصمیمات کلیدی و چرایی

| تصمیم | دلیل |
|---|---|
| BFF نازک با پاکت واحد | یک نقطهٔ حقیقت برای خطا/صفحه‌بندی؛ تعویض بک‌اند بدون تغییر UI |
| React Query + Zustand جدا | کش سرور و حالت کلاینت (زنده/نشست) جدا می‌مانند؛ بدون prop-drilling |
| MapLibre + OSM | متن‌باز، بدون کلید اجباری؛ مناسب RTL و نمادهای سفارشی |
| تقویم جلالی فقط در نمایش | سازگاری ذخیره‌سازی/محاسبات با استاندارد بین‌المللی |
| Seed قطعی (deterministic) | دمو همیشه یکسان بازتولید می‌شود؛ تست و بازنشانی امن |
