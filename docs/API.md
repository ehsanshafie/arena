# چراغستان — مرجع REST API داخلی (`/api/v1`)

تمام داده‌های پنل از طریق همین مسیرها دریافت می‌شوند. در نسخهٔ دمو، پیاده‌سازی در `src/app/api/v1/*` روی یک فروشگاه ساختگی (`demoStore`) اجرا می‌شود و **دقیقاً همان قراردادی** را دارد که بک‌اند Laravel باید پیاده کند — بنابراین فرانت‌اند بدون تغییر به Laravel وصل می‌شود.

## قواعد عمومی

> **احراز هویت دمو:** endpointهای محافظت‌شده یک `x-demo-user-id` معتبر از حساب‌های دمو می‌خواهند؛ رابط پس از `POST /auth/login` این شناسه را در هر درخواست same-origin می‌فرستد. این فقط انتخاب هویت برای دادهٔ ساختگی است، قابل جعل است و **احراز هویت امن نیست**؛ فقط برای `DATA_PROVIDER=mock` مجاز است. شناسهٔ نامعتبر/غایب ⇒ `401 UNAUTHENTICATED`؛ نقش غیرمجاز ⇒ `403 FORBIDDEN`. در تولید باید Laravel Sanctum + Policy جایگزین شود. ورود همچنان ۱۰ تلاش در ۱۰ دقیقه را محدود می‌کند.
> **مرجعیت سرور:** `POST /orders` قیمت را همیشه از مأخذ کالا می‌خواند (unitPrice ارسالی نادیده گرفته می‌شود)، مجموع را با ریاضی صحیح ریالی می‌سازد، سقف تخفیف نقش را اعمال می‌کند (ویزیتور ۱۰٪ / سرپرست ۳۰٪ / مدیرعامل ۱۰۰٪)، موجودی را بررسی و پس از ثبت کسر می‌کند (لغو/رد ⇒ آزادسازی)، سقف اعتبار را اعتبارسنجی می‌کند (ویزیتور: `409 CREDIT_LIMIT_EXCEEDED`؛ مدیر/سرپرست: مجاز + ثبت در فعالیت ممیزی) و همهٔ هدایا را با اجرای مجدد موتور پروموشن روی سرور بررسی می‌کند (`422 GIFT_NOT_ELIGIBLE`).

- **آدرس پایه:** `same-origin` و زیر مسیر `/api/v1` (در production: `${LARAVEL_API_BASE_URL}/${LARAVEL_API_VERSION}`)
- **نوع محتوا:** `application/json; charset=utf-8`
- **پاکت پاسخ (Envelope):**
  ```json
  { "success": true,  "data": …, "meta": { "page": 1, "perPage": 20, "total": 150, "totalPages": 8 } }
  { "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [ … ] } }
  ```
- **صفحه‌بندی:** `?page=1&per_page=20` (حداکثر `per_page=200`). `meta` همراه لیست‌هاست.
- **جستجو:** `?q=…` (عادی‌سازی: ارقام فارسی→انگلیسی، یکسان‌سازی «ی/ي» و «ک/ك»).
- **مرتب‌سازی:** `?sort=field&dir=asc|desc` (پیش‌فرض هر منبع مشخص است؛ پیش‌فرض dir=`desc`).
- **فیلترها:** هر منبع پارامترهای خودش را دارد (ستون «فیلترها» در جداول زیر).
- **تاریخ‌ها:** ISO 8601 (UTC) در ورودی/خروجی؛ نمایش شمسی فقط در UI.
- **اعداد:** ریال (بدون اعشار) برای مبالغ؛ متر برای فاصله؛ دقیقه برای زمان.
- **خطاها:** `400 BAD_JSON` · `401 INVALID_CREDENTIALS` · `404 NOT_FOUND` · `409 DUPLICATE_PHONE` · `422 VALIDATION_ERROR` · `500 INTERNAL_ERROR`. بدنهٔ خطای `422` شامل آرایهٔ `details: [{ path, message }]` است.

## احراز هویت

نسخهٔ دمو: `POST /auth/login` رمز را بررسی و کاربر انتخاب‌شده را برمی‌گرداند؛ رابط فقط شناسهٔ همان حساب را به‌صورت `x-demo-user-id` در درخواست‌های API بعدی می‌فرستد. هیچ توکن یا cookie نشست صادر نمی‌شود و `POST /auth/logout` در UI با پاک‌کردن حساب ذخیره‌شده انجام می‌شود. این هدر قابل جعل است و فقط برای دادهٔ mock مناسب است، نه برای دادهٔ واقعی/تولید. حساب‌های دمو شامل مدیرعامل، سرپرست، مدیر عملیات و یک ویزیتور نمونه (`visitor@cheraghestan.ir`، رمز `demo1234`) هستند.

نسخهٔ تولید: **Laravel Sanctum** — توکن Bearer در هدر `Authorization: Bearer <token>`؛ روت‌ها با middleware `auth:sanctum` و هر عملیات حساس با **Policy** کنترل می‌شود. راهبرد از `LARAVEL_AUTH_STRATEGY` خوانده می‌شود (`bearer` | `cookie`).

---

## ۱) احراز هویت و جستجو

| متد | مسیر | توضیح |
|---|---|---|
| POST | `/auth/login` | ورود دمو `{ username, password }` → `{ user, demo: true }`؛ هیچ توکن/cookie صادر نمی‌شود. بعد از موفقیت، کلاینت `user.id` را در `x-demo-user-id` برای APIهای بعدی می‌فرستد (فقط هویت mock و قابل جعل). ۱۰ تلاش در ۱۰ دقیقه به‌ازای IP ⇒ `429 LOGIN_THROTTLED`. `DEMO_AUTH_ENABLED=false` یا `DATA_PROVIDER!=mock` ⇒ `403 DEMO_DISABLED` |
| POST | `/auth/logout` | endpoint بی‌حالت ⇒ `{ loggedOut: true }`; رابط دمو با پاک‌کردن شناسهٔ انتخاب‌شده از state/localStorage خارج می‌شود. هیچ cookie یا توکن سمت سرور وجود ندارد. |


| متد | مسیر | توضیح | ورودی |
|---|---|---|---|
| POST | `/auth/login` | ورود دمو | `{ username, password }` → `{ user, demo:true }` |
| GET  | `/search`    | جستجوی سراسری (v۲+h+c… حداقل ۲ کاراکتر) | `?q=` → `{ visitors, customers, orders, visits, routes, tasks }` (هرکدام تا ۵–۶ رکورد) |

## ۲) داشبورد

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/dashboard/overview` | KPIها + نمودارها + آخرین سفارش‌ها/مشتریان/فعالیت‌ها. پارامترها: `range=today|7d|30d|90d` (پیش‌فرض `today`)، `visitor_id`، `territory_id`، `supervisor_id` |
| GET | `/dashboard/sales-summary` | زیرمجموعهٔ سبک‌تر فروش/ویزیت/عملکرد قلمرو؛ `range` پیش‌فرض `30d` |
| GET | `/analytics/dashboard` | **موتور تحلیلی مشترک داشبورد** — یک payload کامل: `kpis[]` (با مقایسهٔ دورهٔ قبل)، `totals`/`previous`، `series[]` + `forecast`، `territories`/`visitors`/`customers`/`categories`/`brands`/`payments`، `funnel`، `team[]` (کارت امتیاز)، `products[]` (هوش انبار)، `rhythm` (ماتریس روز×ساعت)، `insights[]`، `alerts[]`، `recentOrders`، `activities`، `options` (گزینه‌های فیلتر) |
| GET | `/analytics/reports` | **payload گزارش‌ها** — همان فیلترها + `breakdown[]` بر اساس `dimension` (`visitor|supervisor|territory|customer|customerCategory|priceTier|customerTag|product|productCategory|brand|orderStatus|paymentMethod|visitPurpose|visitResult|weekday|hour`)، `matrix` (سطر×ستون با `column_dimension=orderStatus|paymentMethod|priceTier`)، `retention`، `pareto`، `team`، `customers` (RFM/اعتبار)، `products` (حاشیه/پوشش موجودی)، `rhythm`، `insights` |

### فیلترهای مشترک `/analytics/*`

هر دو مسیر بالا یک قرارداد فیلتر دارند (همه اختیاری، روی دادهٔ سرور اعمال می‌شود نه فقط نمایش):

| پارامتر | مقدار | معنا |
|---|---|---|
| `range` | `today\|yesterday\|7d\|14d\|30d\|90d\|custom` | بازهٔ کاری (روز کاری تهران) |
| `from` / `to` | `YYYY-MM-DD` | فقط با `range=custom` |
| `granularity` | `day\|week\|month` | تفکیک سری زمانی |
| `compare` | `previous\|lastyear\|none` | مقایسهٔ دوره‌ای |
| `visitor_id`, `supervisor_id` | شناسه | زمان/مکان/نفر |
| `territory_id` | شناسه | قلمرو (مکان) |
| `customer_id`, `customer_status`, `price_tier`, `tag` | شناسه/مقدار | بُعد مشتری |
| `category`, `brand`, `product_id` | مقدار | بُعد کالا |
| `payment_method`, `order_status`, `visit_purpose` | مقدار | رفتار خرید/ویزیت |

قواعد امنیتی: نقش `visitor` روی هر دو مسیر `403` می‌گیرد؛ سرپرست به‌صورت سرور-ساید به دامنهٔ خودش محدود می‌شود (پارامتر `supervisor_id` ارسالی کلاینت نادیده گرفته می‌شود). مقادیر ناشناختهٔ `dimension` به مقدار پیش‌فرض برمی‌گردد. «دورهٔ قبل» هم‌طول با بازهٔ جاری و بلافاصله قبل از آن است؛ اگر مبنای مقایسه صفر باشد `delta` برابر `null` است (نه ۱۰۰٪).

## ۳) ویزیتورها (`/visitors`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/visitors` | لیست. فیلترها: `status`، `supervisor_id`، `territory_id`؛ جستجو: `name,phone,title` |
| POST | `/visitors` | ایجاد. بدنه: `{ name, phone: /^09\d{9}$/, supervisorId?, territoryIds[], dailyTarget: 0..50 = 8, title? }` → `201` |
| GET | `/visitors/{id}` | پروفایل + `stats` (تعداد ویزیت/تبدیل/فروش/میانگین فاکتور) + بازدیدها و سفارش‌های اخیر |
| PATCH | `/visitors/{id}` | ویرایش `name/phone/title/status/supervisorId/territoryIds/dailyTarget` |
| GET | `/visitors/{id}/activities` | تایم‌لاین فعالیت‌ها |
| GET | `/visitors/{id}/attendance` | سابقهٔ حضور ویزیتور |
| GET | `/visitors/{id}/locations` | تاریخچهٔ نقاط GPS (برای نقشه/پخش) |

## ۴) مشتریان (`/customers`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/customers` | لیست. فیلترها: `territory_id`، `visitor_id`، `category`، `status(active|inactive|prospect)`، `has_location(1|0)`؛ جستجو: `name,contactPerson,address,category` **و همهٔ شماره‌های تماس** (ارقام فارسی، فاصله/خط تیره و `+98`/`0098` یکسان‌سازی می‌شوند) |
| GET | `/customers/match` | **«این فروشگاه قبلاً ثبت شده؟»** — کاندیدهای مشتری موجود برای اتصال موقعیت. پارامترها: `q` (نام/فروشگاه)، `phones` (چند شماره با کاما)، `address`، `lat`+`lng` (همان نقطه روی نقشه)، `exclude`، `limit(≤10)`. پاسخ: `{ query, strong, items:[{ id, name, phones, address, lat, lng, hasLocation, assignedVisitorName, totalPurchases, outstandingBalance, lastVisitAt, score, reasons:["phone"|"name"|"address"|"nearby"], why }] }` — `why` جملهٔ فارسی «چرا این مورد پیشنهاد شد» است. هیچ داده‌ای نوشته نمی‌شود. نیازمند `customers.view` + `customer_contacts`؛ محدودهٔ دید همان `documentScope` است. |
| POST | `/customers` | ایجاد با **کشف شمارهٔ تکراری**: `409 DUPLICATE_PHONE` (+`details.existingId`) مگر `bypassDuplicateCheck:true`. بدنه: `{ name, category, contactPerson, phones (≥1؛ ارقام فارسی/فاصله/`+98` مجاز و پیش از اعتبارسنجی به `09xxxxxxxxx` نرمال می‌شود), address, lat?/lng?, territoryId?, assignedVisitorId?, tags[], status? }` |
| GET | `/customers/{id}` | جزئیات + `assignedVisitor`، `territory`، `visits`، `orders`، `tasks` |
| PATCH | `/customers/{id}` | ویرایش فیلدها (`name/category/contactPerson/phones/address/lat/lng/…` — نیازمند `customers.manage`)؛ `addNote` یادداشتی با تاریخ شمسی اضافه می‌کند؛ `customValues` مقادیر فیلدهای سفارشی را merge می‌کند (کلیدهای ناشناخته `422 UNKNOWN_FIELDS`، خطای نوع/گزینه `422 FIELD_VALIDATION`). **قواعد موقعیت/تماس:** `lat` و `lng` فقط با هم (`422 INCOMPLETE_LOCATION`)؛ شماره‌ها نرمال و یکتاسازی می‌شوند (`422 INVALID_PHONE`)؛ شمارهٔ متعلق به پروندهٔ دیگر `409 DUPLICATE_PHONE` با `details.existingId/existingName` مگر `bypassDuplicateCheck:true`. افزودن/اصلاح/حذف موقعیت و شمارهٔ تازه در `activities` ثبت می‌شود (`customer.location` / `customer.linked`). |

**جریان «اتصال موقعیت به مشتری» (نقشه و پرونده، یک جریان):** `GET /customers/match` کاندیدها را با دلیل فارسی برمی‌گرداند → کاربر یکی را انتخاب می‌کند → `PATCH /customers/{id}` با `{lat,lng}` و در صورت لزوم `phones`/`address` اتصال را ثبت می‌کند؛ یا اگر مشتری تازه است `POST /customers` با همان `lat/lng`. سمت UI این جریان در `FindOrCreateCustomer.tsx` (پیکر مشترک) و `PinPicker.tsx` (انتخاب نقطه/GPS) است و از چند جا باز می‌شود: نوار ابزار نقشه ۳۶۰ (`ثبت موقعیت فروشگاه` / `موقعیت فعلی من`)، فهرست «مشتریان ثبت‌شده بدون موقعیت» روی همان صفحه، فهرست مشتریان (ستون «نقشه») و پروندهٔ مشتری (کارت «موقعیت جغرافیایی مشتری»).

## ۵) بازدیدها (`/visits`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/visits` | لیست. فیلترها: `status(planned|checked_in|completed|missed|cancelled)`، `visitor_id`، `customer_id`، `date=YYYY-MM-DD`؛ جستجو: `purpose,id` |
| POST | `/visits` | برنامه‌ریزی. بدنه: `{ visitorId, customerId, plannedAt (ISO), purpose, notes? }` → `201` (اعتبارسنجی وجود ویزیتور/مشتری) |
| GET | `/visits/{id}` | جزئیات بازدید |
| PATCH | `/visits/{id}` | تغییر وضعیت/نتیجه/یادداشت (`status`, `outcome`, `notes`, `checkInAt/checkOutAt`) |

## ۶) سفارشات (`/orders`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/orders` | لیست. فیلترها: `status(draft|submitted|pending_approval|approved|rejected|accounting_approved|warehouse_approved|processing|shipped|completed|cancelled)`، `visitor_id`، `customer_id`، `date`؛ جستجو: `code`. برای سبک‌ماندن لیست، `statusHistory` در این پاسخ برگردانده نمی‌شود (فقط در جزئیات). |
| POST | `/orders` | ثبت (نیازمند مجوز `orders.create`؛ ویزیتور فقط سفارش خودش را ثبت می‌کند). بدنه: `{ customerId, visitorId, visitId?, items:[{ productId, qty, unitPrice?, discountPct? }] (≥1), notes?, asDraft?, gifts?, paymentMethod?, clientRequestId?, quotationDays? }` → `201` (یا `200` با همان سفارش در صورت تکرار `clientRequestId`). `quotationDays` (۱ تا ۹۰) سفارش را به‌عنوان **پیش‌فاکتور** ثبت می‌کند (`quotation.expiresAt`). |
**هدایا (`gifts`)**: `[{ productId, qty, reason: "promotion"|"manual", promotionId?, promotionName?, manualReason? }]`. ارزش هر هدیه **در سرور** از مأخذ کالا (`products.price`) بازمحاسبه و در `totalValue` ذخیره می‌شود؛ مقدار ارسالی کلاینت هرگز مبنا قرار نمی‌گیرد. هدیه دستی بدون `manualReason` رد می‌شود (`422 MANUAL_GIFT_REASON_REQUIRED`).
**روش‌های پرداخت**: `cash|card|transfer|cheque|credit|other` → در `ORDER_PAYMENT_METHOD_LABELS`.
**ایدمپوتنسی**: `clientRequestId` تکراری ⇒ سرور همان سفارش موجود را با `200` برمی‌گرداند و سفارش دوم ساخته نمی‌شود. |
| GET | `/orders/{id}` | جزئیات + اقلام، مشتری/ویزیتور، `settlement` (محاسبهٔ تسویه)، `quotationDaysLeft`، نام تأییدکنندگان دفاتر (`accountingApprovedByName` / `warehouseApprovedByName`). |
| PATCH | `/orders/{id}` | کل چرخهٔ سفارش و اسناد. بدنهٔ ممکن:<br>• `{ status, note? }` — گذار مجاز: `draft|submitted→pending_approval`، `pending_approval→approved\|rejected` (مجوز `orders.approve`)، `approved→accounting_approved` (`orders.accounting`)، `accounting_approved→warehouse_approved` (`orders.fulfill`)، `warehouse_approved→processing\|shipped`، `processing→shipped`، `shipped→completed`، و لغو از هر مرحلهٔ باز.<br>• `{ payment: { kind: "receipt"\|"deposit"\|"cheque", amount, receivedAt, dueDate?, reference?, notes? } }` — سند دریافت/واریز/چک. دریافت نقدی و واریز بلافاصله `cleared`، چک `pending` (نیازمند `dueDate`، وگرنه `CHEQUE_DUE_DATE_REQUIRED`).<br>• `{ verifyPayment: { id, status: "cleared"\|"bounced", note? } }` — تسویه/برگشت سند.<br>• `{ shipment: { method, carrier, destination, vehiclePlate?, trackingNo?, driverPhone?, cost?, dispatchTime, notes? } }` با `status: "shipped"`. `method` ∈ `van\|pickup\|courier\|freight\|customer_pickup\|other`؛ `van` نیازمند پلاک، `freight\|courier` نیازمند شمارهٔ پیگیری (`SHIPMENT_INVALID`).<br>• `{ status: "completed", delivery: { deliveredTo?, deliveredAt? } }` — فقط با تسویهٔ کامل (`SETTLEMENT_REQUIRED`؛ چک/واریز در جریان هم مانع تحویل است).<br>• `{ quotation: { days } }` — رزرو/تمدید پیش‌فاکتور (۱ تا ۹۰ روز).<br>هر گذار در `statusHistory`، Activity و (در صورت نیاز) کسر/آزادسازی موجودی ثبت می‌شود. |
| PATCH | `/orders/{id}/approve` | تأیید فقط از `pending_approval` توسط مدیر/سرپرست (`orders.approve`) → وضعیت `approved` (کسر موجودی اگر قبلاً رزرو نشده باشد) |
| PATCH | `/orders/{id}/reject` | رد فقط از `pending_approval` توسط مدیر/سرپرست؛ بدنه `{ reason }` → وضعیت `rejected` و آزادسازی موجودی رزروشده |

## ۷) محصولات (`/products`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/products` | فهرست کاتالوگ (جستجو: `name,sku,category,brand`؛ فیلترهای `category` و `brand`) |
| GET | `/products/{id}` | جزئیات محصول |
| POST | `/products` | افزودن کالا، نیازمند `products.manage` (مدیرعامل/مدیر عملیات). بدنه: `{ sku, name, category, unit, price, stock, brand?, wholesalePrice?, keyAccountPrice? }`؛ قیمت‌ها ریال صحیح و نامنفی‌اند، SKU یکتا و بدون حساسیت به بزرگی/کوچکی حروف. |
| PATCH | `/products/{id}` | ویرایش فیلدهای ارسالی کالا، نیازمند `products.manage`. قیمت‌های `wholesalePrice` و `keyAccountPrice` با `null` پاک می‌شوند. SKU تکراری ⇒ `409 SKU_TAKEN`. حذف کالا در UI ارائه نشده تا سفارش‌ها و پروموشن‌های تاریخی آسیب نبینند. |

## ۸) مسیرها (`/routes`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/routes` | لیست مسیرها (روز، ویزیتور، وضعیت `assigned|in_progress|completed`، مقاصد، فاصله/زمان) |
| POST | `/routes` | ایجاد. بدنه: `{ name, visitorId, date, startPoint?, endPoint?, stopCustomerIds: string[], distanceKm?, durationMin?, simulated? }` → مقاصد به‌صورت `stops:[{customerId,sequence,etaMinutes=45×seq}]` ساخته می‌شوند؛ وضعیت `simulated` مشخص می‌کند مسیر از fallback هندسی آمده یا از شبکهٔ جاده‌ای OSRM. |
| GET | `/routes/{id}` | جزئیات مسیر |
| PATCH | `/routes/{id}` | تغییر وضعیت (`in_progress` با «شروع مسیر»، `completed` با «تکمیل مسیر») |

 > بهینه‌سازی پیش‌فرض با سرویس عمومی و رایگان OSRM انجام می‌شود: ماتریس فاصله/زمان جاده‌ای برای مرتب‌سازی مقصدها و endpoint مسیر برای هندسه و برآورد زمان. کلید لازم نیست؛ سرویس عمومی ترافیک زنده و SLA ندارد. در صورت قطعی، مسیر هندسی دمو به‌وضوح به‌عنوان fallback علامت می‌خورد.

## ۹) قلمروها (`/territories`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/territories` | لیست (+`customerCount`، فروش/ویزیت تجمیعی و شناسهٔ ویزیتورهای اختصاص‌یافته) |
| POST | `/territories` | ایجاد. بدنه: `{ name, polygon: [lng,lat][], description?, color?, priority: 1..5 = 2 }` |
| GET/PATCH/DELETE | `/territories/{id}` | ویرایش `name/description/color/priority` (هندسه فقط در ایجاد) / حذف |

## ۱۰) حضور و غیاب (`/attendance`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/attendance` | نیازمند ورود. مدیران همهٔ رکوردها و ویزیتور فقط رکوردهای خودش را می‌بیند. فیلترها: `user_id`، `mode(fixed_staff|route_visitor)`، `status`، `date`؛ پاسخ علاوه بر فهرست و خلاصه، `self` شامل نوع حضور، شیفت، شعاع مجاز، مقصد ورود/خروج و رکورد امروز است. |
| POST | `/attendance` | ثبت ورود/خروج با موقعیت واقعی دستگاه: `{ action: "check_in"|"check_out", location: { lat, lng, accuracy } }`. شناسه از نشست گرفته می‌شود و **self-service** است (فقط `attendance.view`). مکان مجاز = **هر یک از فروشگاه‌های برنامهٔ همان روز** یا **مکان ثابت فعال** (دفتر/شعبه/انبار)؛ نزدیک‌ترین مکان پذیرفته می‌شود و شعاع هر مکان از تنظیمات می‌آید. سیاست، شعاع‌ها، دقت GPS، مهلت تأخیر و ساعت شیفت از `attendanceSettings` (قابل ویرایش در تنظیمات) خوانده می‌شود. |
| POST | `/attendance` با `action: "manual"` | اصلاح/ایجاد دستی برای **دیگری** (نه خود): `{ userId, date, checkIn, checkOut?, breakMinutes, reason }` — نیازمند `attendance.edit` و دلیل اجباری؛ رکورد با `manualBy`/`manualReason` برچسب می‌خورد. |
| GET | `/attendance/report` | گزارش مدیریتی: `month=YYYY-MM` یا `from`/`to`، `userId`، `mode`. خروجی: `rows` (ریز)، `daily` (هر روز بازه)، `people` (به تفکیک فرد)، `totals`، `issues` (احتمالات: شیفت بسته‌نشده، بدون GPS، روز بلند/کوتاه، تأخیر، بدون ثبت)، `forecast` (پیش‌بینی پایان ماه). جزئیات: `docs/ATTENDANCE.md`. |
| GET | `/attendance/settings` | سیاست حضور (`AttendanceSettings`)، مکان‌های ثابت، ویزیتورها و `canManage`. |
| POST | `/attendance/settings` | `{ action: "saveSettings" \| "saveLocation" \| "deleteLocation" }` — نیازمند `settings.manage`. سیاست شامل `graceMinutes` (مهلت تأخیر) و `earlyGraceMinutes` (مهلت مستقل خروج زودتر) است. |

## ۱۱) وظایف (`/tasks`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/tasks` | لیست. فیلترها: `status(open|in_progress|done|overdue)`، `visitor_id`، `priority(low|medium|high|urgent)`. وظایف سررسیدگذشته به‌صورت خودکار `overdue` علامت می‌خورند |
| POST | `/tasks` | ایجاد. بدنه: `{ title(≥3), description?, visitorId, customerId?, priority ∈ low|medium|high|urgent = medium, dueDate }` → `201` |
| GET/PATCH | `/tasks/{id}` | تغییر `status/progress/…` (`done` ⇒ `completedAt` ثبت می‌شود) |

## ۱۲) اعلان‌ها (`/notifications` + `/events`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/notifications` | لیست. فیلترها: `category`, `priority(low|medium|high|critical)`, `unread=1` |
| POST | `/notifications` | `{ action: "mark_all_read" }` ⇒ همه خوانده می‌شوند |
| PATCH | `/notifications/{id}` | `{ read: boolean }` |
| GET | `/events` | تایم‌لاین فعالیت‌ها (ActivityFeed) — همان منبع صفحه گزارش‌ها نیست |

**لیست قیمت مشتری‌محور:** روی `products` فیلدهای اختیاری `wholesalePrice`/`keyAccountPrice` (ریال صحیح؛ در فقدان، زنجیرهٔ fallback کلیدی→عمده→کاتالوگ اعمال می‌شود). `customers.priceTier` ∈ `retail|wholesale|key_account` (پیش‌فرض `retail`، قابل تنظیم در `POST /customers`). سرور در `POST /orders` قیمت واحد را از روی ردهٔ مشتری بازمحاسبه می‌کند (فرانت فقط پیش‌نمایش است) و `GET /orders/new`-معادل آن در UI از همان تابع `resolveUnitPrice` استفاده می‌کند.

### گزارش سفارشی — `/reports/custom` + `/report-templates`

| متد | مسیر | توضیح |
|---|---|---|
| POST | `/reports/custom` | بدنه `{ metric, dimension, days }` ⇒ `{ rows: [{ key, label, value, orders }], metricLabel, dimensionLabel }`. متریک‌ها: `sales|orders|avgOrderValue|items|visits|visitCompletionRate`؛ بعدها: `day|visitor|customer|territory|productCategory|brand|orderStatus|paymentMethod|priceTier`. محاسبهٔ زنده روی دادهٔ دمو (در production: GROUP BY در Laravel) |
| GET | `/report-templates` | الگوهای ذخیره‌شده |
| POST | `/report-templates` | ذخیرهٔ الگو `{ name, metric, dimension, days }` — نیازمند احراز هویت |
| DELETE | `/report-templates?id=…` | حذف — فقط سازندهٔ الگو یا مدیرعامل (`403` در غیر این صورت) |

## ۱۳) گزارش‌ها (`/reports`)

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/reports/sales` | `?days=7|30|90` ⇒ `{ totalSales, totalOrders, avgOrderValue, byDay[], byCategory[], byVisitor[], byCustomer[] }` |
| GET | `/reports/visitors` | عملکرد هر ویزیتور: `visits, completed, missed, conversionRate, orders, sales, avgOrderValue, distanceKm, workingHours` |
| GET | `/reports/territories` | عملکرد هر قلمرو: `customers, coveragePct, orders, sales, visits, visitCompletionRate` |

## ۱۴-مکرر) فرم گزارش ویزیت — `/visit-forms` + `/visit-form-responses`

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/visit-forms` | فهرست فرم‌ها (`?active=1` فقط فعال‌ها) — نیازمند احراز هویت |
| POST | `/visit-forms` | ایجاد — فقط مدیرعامل. بدنه: `{ name, description?, fields: [{ key, label, section?, type, required?, placeholder?, options?[{value,label}], maxRows?, displayOrder }] }`. اعتبارسنجی ساختاری سمت سرور (کلید یکتا/الگو، فرمت، گزینه‌ها برای select/table) ⇒ `422 FORM_INVALID` |
| PATCH | `/visit-forms/{id}` | ویرایش/فعال/غیرفعال — فقط مدیرعامل؛ با هر ویرایش **version +۱** (`updatedAt` به‌روز می‌شود) |
| DELETE | `/visit-forms/{id}` | حذف فقط اگر هیچ پاسخی ثبت نشده باشد؛ در غیر این صورت `409 FORM_IN_USE` (غیرفعالش کنید) |
| GET | `/visit-form-responses` | فهرست پاسخ‌ها؛ فیلترها: `visitId`, `customerId`, `formId` |
| POST | `/visit-form-responses` | ثبت پاسخ — نیازمند احراز هویت. بدنه: `{ visitId?, formId, customerId?, answers{ [key]: value } }`؛ سرور پاسخ را sanitize و طبق تعریف (همان نسخه) اعتبارسنجی می‌کند ⇒ `422 FORM_VALIDATION`؛ فرم غیرفعال ⇒ `409 FORM_INACTIVE`. پاسخ با `formVersion` ثبت می‌شود. مقادیر امضا/تصویر: data URL تصویری (سقف حجم)؛ GPS: رشتهٔ `"lat,lng"` با اعتبارسنجی برد؛ جدول: فقط ستون‌های تعریف‌شده و سقف ردیف |

انواع فیلد: `text | textarea | number | rating | select | boolean | gps | signature | photo | table` — گروه‌بندی در UI بر اساس `section`.

## ۱۴) فیلدهای سفارشی مشتری و پروموشن‌ها

### فیلدها — `/custom-fields`

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/custom-fields` | `{ groups: CustomFieldGroup[], fields: CustomFieldDefinition[] }` |
| POST | `/custom-fields` | ایجاد تعریف: `{ groupId, key (^[a-zA-Z][a-zA-Z0-9_]{1,40}$), label, type, options?, required?, placeholder?, description?, appliesTo? }` — ۲۲ نوع (`text…file`). نوع انتخابی بدون `options` ⇒ `422 OPTIONS_REQUIRED` |
| PATCH | `/custom-fields/{id}` | ویرایش `label/description/placeholder/required/active/options/displayOrder/searchable/reportable/appliesTo/groupId` (کلید `key` غیرقابل تغییر) |
| DELETE | `/custom-fields/{id}` | حذف **فقط اگر هیچ مشتری‌ای برای این کلید مقدار نداشته باشد**؛ در غیر این صورت `409 FIELD_IN_USE` (به‌جای آن غیرفعالش کنید) |

مقادیر فیلدها روی همان ریسورس مشتری‌اند: `customer.customValues = { [definitionKey]: value }`. اعتبارسنجی سمت سرور در `PATCH /customers/{id}` انجام می‌شود. تعریف فیلدها هرگز به «ستون» دیتابیس تبدیل نمی‌شود.

### پروموشن‌ها — `/promotions`

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/promotions` | فهرست پروموشن‌ها (+ نام کالای هدیه). هر آیتم: `{ id, name, description, kind, priority, active, startsAt, endsAt, productId?, category?, brand?, buyQty?, minValue?, giftProductId, giftQty, giftProductName }` |

| POST | `/promotions` | ایجاد کمپین — فقط مدیرعامل (`settings.manage`؛ در غیر این صورت `403`). اعتبارسنجی: شرط محرک متناسب با نوع (`PROMOTION_TRIGGER_REQUIRED`)، وجود کالاها، سلامت بازهٔ تاریخ (`PROMOTION_WINDOW_INVALID`) |
| PATCH | `/promotions/{id}` | ویرایش / فعال / غیرفعال — فقط مدیرعامل |
| DELETE | `/promotions/{id}` | حذف؛ اگر کمپین در سفارشی استفاده شده باشد به‌جای حذف **غیرفعال** می‌شود (`{ deactivated: true }`) |

همچنین ردهٔ‌بندی (`tiers: [{minQty?, minValue?, giftQty}]`) و `stackable: false` پشتیبانی می‌شود؛ ردهٔ عمیق‌تر برنده است.

کمپین‌های محدود و دامنه‌دار (همگی اختیاری): `usageLimitTotal` (سقف کل اعطا)، `usageLimitPerCustomer` (سقف هر مشتری)، `customerIds[]` / `territoryIds[]` / `visitorIds[]` (دامنهٔ کمپین). سرور در ثبت سفارش، اعطاهای قبلی را از روی `orders[].gifts[].promotionId` می‌شمارد و در صورت عبور از سقف/خروج از دامنه با دلیل صریح رد می‌کند (`usage_limit` / `customer_limit` / `out_of_scope`).

موتور اعمال (فرانت برای پیش‌نمایش؛ سرور مبالغ را دوباره محاسبه می‌کند): اولویت بالاتر اول اعمال می‌شود؛ هر پروموشن تعداد/مبلغ محرک را مصرف می‌کند؛ هر کالای هدیه فقط یک‌بار در سفارش اعطا می‌شود (`conflict_gift`)؛ پروموشن منقضی/غیرفعال با دلیل صریح رد می‌شود. پروموشن هرگز از مبلغ پرداختی کم نمی‌کند — اقلام هدیه جداگانه و با `reason` گزارش می‌شوند.

### پورسانت، گریدبندی و تارگت — `/commissions/*`

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/commissions/policy` | سیاست پورسانت: `{ grades[], compensation[], options{products,categories,brands,visitors}, maxRatePct }` |
| POST | `/commissions/policy` | `action` ∈ `saveGrade` / `deleteGrade` / `saveCompensation` — نیازمند `commissions.edit`؛ خطاها: `404 NOT_FOUND`، `422 UNKNOWN_TARGET|UNKNOWN_VISITOR|INVALID_DATE` |
| GET | `/commissions/targets?period=YYYY-MM` | تارگت‌های ماه: `{ period, periodLabel, previousPeriod, visitors[], customers[], summary }` — هر ردیف شامل فروش تأییدشده و درصد تحقق |
| POST | `/commissions/targets` | `action` ∈ `save` / `delete` / `copyPrevious` (کپی از ماه قبل؛ `overwrite` اختیاری) |
| GET | `/commissions/dashboard?period=YYYY-MM&visitorId=…` | داشبورد کامل: `{ summary, targets, lines, shopTargets, board, daily, meta }` — ویزیتور فقط خودش (درخواست دیگران ⇒ `403`)، سرپرست تیم خود، مدیر همه |

**قواعد محاسبه** (پیاده‌سازی مرجع: `src/lib/commissions.ts`؛ سند کامل: `docs/COMMISSIONS.md`):

1. فقط فروش **تأییدشده** (`approved`, `accounting_approved`, `warehouse_approved`, `processing`, `shipped`, `completed`) محاسبه می‌شود.
2. ترتیب تشخیص گرید: **کالا → برند → دسته‌بندی**؛ در یک سطح، گریدی که ویزیتور را صریح نام برده بر گرید عمومی، سپس `priority` بالاتر، سپس `ratePct` بالاتر.
3. بدون گرید ⇒ `baseRatePct` همان ویزیتور.
4. `ratePct = 0` گرید معتبر است: در تارگت حساب می‌شود، پورسانت پرداخت نمی‌شود (`zeroRatedSales`).
5. `commission = round(net × ratePct / 100)`؛ `net` پس از تخفیف سطری و بدون اقلام هدیه.
6. ماهِ پورسانت = ماه **تأیید** سفارش (نه ثبت)؛ سفارش منتقل‌شده با `transferred: true` علامت می‌خورد و دو بار شمرده نمی‌شود.

### قواعد و هشدارهای خودکار — `/rules`

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/rules` | فهرست قاعده‌ها (`{ id, name, trigger, enabled, threshold, severity, targetRoles[], quietHours{from,to}|null, cooldownMin, triggerLabel }`) |
| POST | `/rules` | ایجاد — فقط مدیرعامل (`settings.manage`؛ در غیر این صورت `403`). `trigger` ∈ `stale_gps|long_stop|missed_visit|pending_approval_hours|customer_inactive_days|credit_exceeded|overdue_followup_days`؛ آستانه واحدش به نوع تریگر بستگی دارد (دقیقه/ساعت/روز)؛ `quietHours` فرمت `HH:mm` (پنجرهٔ شبانه پشتیبانی می‌شود)؛ `cooldownMin` ۱ تا ۱۰۰۸۰ |
| PATCH | `/rules/{id}` | ویرایش/فعال/غیرفعال — فقط مدیرعامل |
| DELETE | `/rules/{id}` | حذف — فقط مدیرعامل |

موتور (`src/lib/rules.ts`) خالص و تست‌پذیری است؛ ارزیابی به‌صورت تنبل روی `GET /notifications` انجام می‌شود و اعلان‌های ساخته‌شده با `ruleId`+`entityId` ثبت می‌شوند تا کولداون از روی همان‌ها اعمال شود. قاعده‌ها فقط اعلان می‌سازند و دادهٔ کسب‌وکار را تغییر نمی‌دهند. **در production این ارزیابی باید در worker/زمان‌بند Laravel اجرا شود** (همین endpointها می‌توانند توسط یک صف لاراول مصرف شوند).

## ۱۵) مدیریت دمو

| متد | مسیر | توضیح |
|---|---|---|
| POST | `/demo/reset` | بازتولید قطعی (deterministic seed، نسخهٔ فعلی SEED_VERSION = 4) — همهٔ تغییرات کاربر و شبیه‌سازی پاک می‌شود |

---

## قراردادهای تولیدی که Laravel باید حفظ کند

1. همین پاکت `{ success, data, meta|error }` و کدهای خطا.
2. صفحه‌بندی مبتنی بر `page/per_page` و `meta`.
3. مبالغ به ریال و تاریخ ISO.
4. نرمال‌سازی جستجو (ارقام/ی/ک) — یا معادل آن در لایهٔ DB (مثلاً `unaccent`/تبدیل ارقام).
5. رویدادهای برخط هم‌نام با `docs/REALTIME.md`.
