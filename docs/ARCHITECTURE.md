# معماری پنل چراغستان

## نمای کلی

```
مرورگر (React 19 / Next.js 15 App Router)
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
  - `useAuth` — نشست جاری (`localStorage`، کاربر + نقش + توکن دمو).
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
  - `DemoRoutingProvider` (پیش‌فرض): ماتریس فاصلهٔ هابانی بین نقاط + nearest-neighbor/2-opt ساده؛ خروجی `{ orderedStopIds, totalDistanceKm, totalDurationMin, perLegKm, path }`.
  - `OSRMProvider` (اسکلت آماده): فعال‌سازی با `NEXT_PUBLIC_ROUTING_PROVIDER=osrm` و `OSRM_BASE_URL`. بدون کلید در باندل؛ URL فقط در سمت سرور/env.
- قلمروها: چندضلعی‌های نمایشی (octagon) حول مراکز مناطق اصفهان (`ISFAHAN_DISTRICTS`)؛ دادهٔ واقعی نیازمند پلی‌گون GIS است.

### 5) مجوزها (Permissions)
- ماتریس نقش→مجوز در `src/lib/permissions.ts` (`PERMISSION_MATRIX`)؛ سه نقش: `general_manager`، `sales_supervisor`، `operations_manager`.
- **هشدار امنیتی:** کنترل فعلی سمت کلاینت است و صرفاً UX را شکل می‌دهد؛ در تولید باید در Laravel با **Policy + Gate** اعمال شود و نقش‌ها داخل توکن Sanctum/Claims حمل شوند.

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
