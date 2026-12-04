// Static reference data for the Isfahan demo dataset (realistic, internally consistent)

export const ISFAHAN_DISTRICTS: Array<{ name: string; lat: number; lng: number; kind: "commercial" | "residential" | "industrial" }> = [
  { name: "ملک‌شهر", lat: 32.6305, lng: 51.5960, kind: "residential" },
  { name: "مرداویج", lat: 32.6640, lng: 51.6360, kind: "residential" },
  { name: "سپاهان‌شهر", lat: 32.6550, lng: 51.6480, kind: "residential" },
  { name: "آبشار", lat: 32.6790, lng: 51.6620, kind: "residential" },
  { name: "جی (خیابان جی)", lat: 32.6720, lng: 51.7010, kind: "commercial" },
  { name: "جلفا", lat: 32.6330, lng: 51.6600, kind: "commercial" },
  { name: "خواجو", lat: 32.6550, lng: 51.6900, kind: "commercial" },
  { name: "حسن‌آباد", lat: 32.6450, lng: 51.7220, kind: "residential" },
  { name: "عبدالرزاق", lat: 32.6650, lng: 51.6740, kind: "commercial" },
  { name: "میدان امام علی", lat: 32.6546, lng: 51.6760, kind: "commercial" },
  { name: "نقش‌جهان", lat: 32.6575, lng: 51.6777, kind: "commercial" },
  { name: "مارنان", lat: 32.6320, lng: 51.5850, kind: "residential" },
  { name: "تختی", lat: 32.6910, lng: 51.6320, kind: "residential" },
  { name: "کوی امیر", lat: 32.6080, lng: 51.6180, kind: "residential" },
  { name: "شهرک صنعتی دولت‌آباد", lat: 32.6170, lng: 51.5520, kind: "industrial" },
  { name: "شهرک صنعتی محمودآباد", lat: 32.5980, lng: 51.7520, kind: "industrial" },
  { name: "زاینده‌رود", lat: 32.6290, lng: 51.6950, kind: "commercial" },
  { name: "کاوه", lat: 32.6710, lng: 51.5930, kind: "residential" },
];

export const TERRITORY_DEFS: Array<{ id: string; name: string; description: string; center: [number, number]; color: string; priority: number; supervisorIdx: number }> = [
  { id: "terr-01", name: "غرب (ملک‌شهر – مارنان)", description: "پوشش غرب اصفهان شامل ملک‌شهر، مارنان و کاوه", center: [51.59, 32.63], color: "#276e54", priority: 2, supervisorIdx: 0 },
  { id: "terr-02", name: "شمال‌غرب (مرداویج – آبشار)", description: "مرداویج، آبشار و تختی", center: [51.645, 32.675], color: "#1d6fb8", priority: 1, supervisorIdx: 0 },
  { id: "terr-03", name: "مرکز (میدان امام – عبدالرزاق)", description: "هسته تجاری مرکز شهر اصفهان", center: [51.675, 32.66], color: "#c97f10", priority: 1, supervisorIdx: 1 },
  { id: "terr-04", name: "سپاهان‌شهر و کوی امیر", description: "سپاهان‌شهر، کوی امیر و حومه غربی", center: [51.635, 32.63], color: "#7c3aed", priority: 2, supervisorIdx: 1 },
  { id: "terr-05", name: "جنوب (جلفا – زاینده‌رود)", description: "جلفا، زاینده‌رود و خواجوی جنوبی", center: [51.672, 32.631], color: "#0e7490", priority: 2, supervisorIdx: 1 },
  { id: "terr-06", name: "شرق (جی – خواجو)", description: "خیابان جی، خواجو و عبدالرزاق شرقی", center: [51.697, 32.668], color: "#be123d", priority: 1, supervisorIdx: 2 },
  { id: "terr-07", name: "شرق‌جنوب (حسن‌آباد – زاینده‌رود شرقی)", description: "حسن‌آباد و شرق زاینده‌رود", center: [51.718, 32.643], color: "#4d7c0f", priority: 3, supervisorIdx: 2 },
  { id: "terr-08", name: "شهرک‌های صنعتی (دولت‌آباد – محمودآباد)", description: "مشتریان پروژه‌ای و صنعتی دو شهرک صنعتی", center: [51.6, 32.605], color: "#334155", priority: 2, supervisorIdx: 2 },
];

export const FIRST_NAMES = ["رضا","علی","حسین","محمد","امیر","مهدی","جواد","سعید","حمید","بهنام","کاوه","پویا","آرمان","شایان","نیما","میلاد","فرهاد","داود","مجید","بابک","سجاد","یاشار","بهروز","کاظم","قاسم","ناصر","فرشاد","احسان","کیوان","ارشیا"];
export const LAST_NAMES = ["احمدی","محمدی","رضایی","کریمی","جعفری","حسینی","صادقی","طاهری","مرادی","قاسمی","باقری","نجفی","موسوی","کاظمی","شریفی","عباسی","صالحی","رحمانی","رستمی","فتحی","نیک‌روش","سلطانی","بهرامی","اسدی","مرتضوی","حیدری","هاشمی","زارعی","تقوی","فروغی"];

export const SHOP_PREFIXES = ["فروشگاه برق","لوازم برقی","الکتریکی","برق و روشنایی","فروشگاه تأسیسات","مرکز برق","الکترو","پخش الکتریک"];
export const SHOP_SUFFIXES = ["رفیعی","آریا","پارسه","آریانا","البرز","زرین","بهار","نور","کیهانی","توسکا","رامش","امید","سروش","پل‌زرین","جهان‌برق","توان‌الکتریک","مهر","ستاره","نگین","آذین"];

export const CUSTOMER_CATEGORIES = [
  "فروشگاه سیم و کابل",
  "فروشگاه روشنایی و لامپ",
  "فروشگاه لوازم برقی خانگی",
  "عمده‌فروشی الکتریکی",
  "تأسیسات و برق‌کشی",
  "پروژه و ساختمانی",
  "آیفون تصویری و قفل برقی",
  "سیم و کابل ساختمانی",
  "فن و تهویه",
];

export const PRODUCT_DEFS: Array<{ name: string; category: string; unit: string; price: number; stock: number }> = [
  { name: "سیم افشان 2.5×1 میلی‌متر", category: "سیم و کابل", unit: "متر", price: 38500, stock: 8200 },
  { name: "سیم افشان 1.5×1 میلی‌متر", category: "سیم و کابل", unit: "متر", price: 24800, stock: 11400 },
  { name: "سیم نایلاستیک NYAF 4 میلی‌متر", category: "سیم و کابل", unit: "متر", price: 96000, stock: 3500 },
  { name: "کابل زمینی NYY 3×2.5", category: "سیم و کابل", unit: "متر", price: 178000, stock: 2700 },
  { name: "کابل زمینی NYY 4×2.5", category: "سیم و کابل", unit: "متر", price: 245000, stock: 1900 },
  { name: "کابل مفتولی NYY 2×1.5", category: "سیم و کابل", unit: "متر", price: 89000, stock: 5200 },
  { name: "کابل آیفون 6 زوج", category: "سیم و کابل", unit: "متر", price: 34000, stock: 4800 },
  { name: "کابل شبکه Cat6 لگراند", category: "سیم و کابل", unit: "متر", price: 42000, stock: 6100 },
  { name: "لامپ LED حبابی 9 وات پارس‌سهیلیک", category: "روشنایی", unit: "عدد", price: 98000, stock: 2400 },
  { name: "لامپ LED حبابی 15 وات پارس‌سهیلیک", category: "روشنایی", unit: "عدد", price: 142000, stock: 2100 },
  { name: "پنل LED توکار 18 وات پارس‌شعاع", category: "روشنایی", unit: "عدد", price: 385000, stock: 950 },
  { name: "چراغ خطی LED 40 وات", category: "روشنایی", unit: "عدد", price: 1250000, stock: 320 },
  { name: "چراغ سقفی LED 30 وات", category: "روشنایی", unit: "عدد", price: 780000, stock: 540 },
  { name: "چراغ دیواری دکوراتیو 12 وات", category: "روشنایی", unit: "عدد", price: 640000, stock: 410 },
  { name: "آیفون تصویری سیماران 4.3 اینچ تک‌واحدی", category: "آیفون تصویری", unit: "دستگاه", price: 7850000, stock: 180 },
  { name: "آیفون تصویری سیماران 7 اینچ هوشمند", category: "آیفون تصویری", unit: "دستگاه", price: 14200000, stock: 120 },
  { name: "پنل در بازکن هوک باصفحه کلید", category: "آیفون تصویری", unit: "عدد", price: 2350000, stock: 260 },
  { name: "قفل برقی هوک زبانه‌بلند", category: "قفل برقی", unit: "عدد", price: 3400000, stock: 220 },
  { name: "قفل برقی یوتاب زبانه‌کوتاه", category: "قفل برقی", unit: "عدد", price: 2950000, stock: 190 },
  { name: "فن سایلنت سپهر الکتریک 25 سانت", category: "فن و تهویه", unit: "عدد", price: 1850000, stock: 340 },
  { name: "فن سایلنت 15 سانت با تایمر", category: "فن و تهویه", unit: "عدد", price: 1250000, stock: 480 },
  { name: "فن سقفی رنگی 56 اینچ", category: "فن و تهویه", unit: "عدد", price: 4200000, stock: 150 },
  { name: "پریز توکار دوتایی با ارت", category: "کلید و پریز", unit: "عدد", price: 96000, stock: 3800 },
  { name: "کلید تبدیل یک‌پل", category: "کلید و پریز", unit: "عدد", price: 58000, stock: 5400 },
  { name: "محافظ برق یخچال", category: "محافظ و حفاظت", unit: "عدد", price: 680000, stock: 750 },
  { name: "مینی‌پکیج محافظ تلویزیون", category: "محافظ و حفاظت", unit: "عدد", price: 890000, stock: 620 },
  { name: "موتور آسانسور 9.6 آلمانی (دم)", category: "آسانسور و پروژه‌ای", unit: "دستگاه", price: 385000000, stock: 8 },
  { name: "تابلو توزیع برق 12 فیوزه", category: "آسانسور و پروژه‌ای", unit: "عدد", price: 18500000, stock: 60 },
  { name: "جعبه فیوز مینیاتوری 4 عددی", category: "آسانسور و پروژه‌ای", unit: "عدد", price: 950000, stock: 380 },
  { name: "لوله خرطومی برق 20 میلی‌متر", category: "لوله و حفاظ", unit: "حلقه", price: 285000, stock: 1600 },
];

export const VISIT_PURPOSES = ["بازدید روزانه", "پیگیری سفارش", "معرفی محصول جدید", "تسویه حساب", "نمونه‌گذاری کالا", "بررسی موجودی", "ثبت سفارش پروژه"];
export const VISIT_RESULTS = ["سفارش ثبت شد", "مشتری سفارش نداشت", "نیاز به پیگیری دارد", "مشکل فنی گزارش شد", "قرارداد پروژه امضا شد", "مشتری غایب بود"];
export const TASK_TITLES = ["پیگیری سفارش شماره", "تماس با مشتری", "ارسال پیش‌فاکتور", "بررسی موجودی انبار", "بازدید مجدد از", "دریافت چک از", "تحویل نمونه کالا به"];
export const NOTIF_DEFS: Array<{ category: string; title: string; body: string; priority: "low" | "medium" | "high" }> = [
  { category: "order_approval", title: "سفارش در انتظار تأیید", body: "سفارش جدید نیاز به تأیید مدیر دارد", priority: "high" },
  { category: "visitor_offline", title: "قطعی ارتباط ویزیتور", body: "ویزیتور بیش از ۱۵ دقیقه آفلاین بوده است", priority: "high" },
  { category: "late_arrival", title: "تأخیر در شروع شیفت", body: "ویزیتور دیرتر از ساعت مقرر چک‌این کرده است", priority: "medium" },
  { category: "new_order", title: "سفارش جدید ثبت شد", body: "سفارش جدید توسط ویزیتور ثبت شد", priority: "medium" },
  { category: "missed_visit", title: "ویزیت از دست رفته", body: "ویزیت برنامه‌ریزی‌شده انجام نشد", priority: "medium" },
  { category: "route_deviation", title: "انحراف از مسیر", body: "ویزیتور از مسیر تخصیص‌یافته فاصله گرفته است", priority: "high" },
  { category: "new_customer", title: "مشتری جدید ثبت شد", body: "مشتری جدید توسط ویزیتور در سیستم ثبت شد", priority: "low" },
  { category: "task_overdue", title: "وظیفه سررسید گذشته", body: "وظیفه تخصیص‌یافته از موعد مقرر گذشته است", priority: "medium" },
  { category: "attendance_issue", title: "مشکل حضور و غیاب", body: "چک‌اوت برای امروز ثبت نشده است", priority: "low" },
  { category: "gps_unavailable", title: "عدم دسترسی GPS", body: "موقعیت مکانی ویزیتور در دسترس نیست", priority: "high" },
];

// Isfahan HQ / central warehouse (خیابان جی)
export const HQ = { lat: 32.6721, lng: 51.7005, name: "انبار مرکزی چراغستان — خیابان جی" };

// ── Brands (demo catalog) ──
export const BRAND_POOL: Record<string, string[]> = {
  "سیم و کابل": ["سیمند", "رامسینه", "آرین کابل"],
  "روشنایی": ["پارس‌سهیلیک", "پارس‌شعاع", "نوریا"],
  "آیفون تصویری": ["سیماران", "تابا"],
  "قفل برقی": ["هوک", "یوتاب"],
  "فن و تهویه": ["سپهر الکتریک", "پلار"],
  "کلید و پریز": ["لگراند", "سیما"],
  "محافظ و حفاظت": ["هیوندای الکتریک", "پارس‌اتوماسیون"],
  "آسانسور و پروژه‌ای": ["زیمنس", "برزیلیان"],
  "لوله و حفاظ": ["تهران‌لوله", "پلی‌تودی"],
};
// ── Market vocabulary: brands and goods the *whole market* sells ──
// Includes brands we do not stock — the point is to see the market, not our catalog.
export const MARKET_BRANDS: Array<{ name: string; category: string; owner?: string; ours: boolean }> = [
  { name: "پارس‌سهیلیک", category: "روشنایی", owner: "پارس‌سهیلیک", ours: true },
  { name: "پارس‌شعاع", category: "روشنایی", owner: "پارس‌شعاع", ours: true },
  { name: "نوریا", category: "روشنایی", ours: true },
  { name: "فیلوکس", category: "روشنایی", owner: "پخش نورآوران", ours: false },
  { name: "اوپل", category: "روشنایی", ours: false },
  { name: "ویتابل", category: "روشنایی", ours: false },
  { name: "لایت‌تک", category: "روشنایی", ours: false },
  { name: "سیمند", category: "سیم و کابل", ours: true },
  { name: "رامسینه", category: "سیم و کابل", ours: true },
  { name: "آرین کابل", category: "سیم و کابل", ours: true },
  { name: "کابل البرز", category: "سیم و کابل", ours: false },
  { name: "سیمکو", category: "سیم و کابل", ours: false },
  { name: "سیماران", category: "آیفون تصویری", ours: true },
  { name: "تابا", category: "آیفون تصویری", ours: true },
  { name: "ایمن‌گستر", category: "آیفون تصویری", ours: false },
  { name: "هوک", category: "قفل برقی", ours: true },
  { name: "یوتاب", category: "قفل برقی", ours: true },
  { name: "آنتا", category: "قفل برقی", ours: false },
  { name: "سپهر الکتریک", category: "فن و تهویه", ours: true },
  { name: "پلار", category: "فن و تهویه", ours: true },
  { name: "وینتک", category: "فن و تهویه", ours: false },
  { name: "لگراند", category: "کلید و پریز", ours: true },
  { name: "سیما", category: "کلید و پریز", ours: true },
  { name: "شنایدر", category: "کلید و پریز", ours: false },
  { name: "ویکو", category: "کلید و پریز", ours: false },
  { name: "هیوندای الکتریک", category: "محافظ و حفاظت", ours: true },
  { name: "پارس‌اتوماسیون", category: "محافظ و حفاظت", ours: true },
  { name: "زیمنس", category: "آسانسور و پروژه‌ای", ours: true },
  { name: "برزیلیان", category: "آسانسور و پروژه‌ای", ours: true },
  { name: "تهران‌لوله", category: "لوله و حفاظ", ours: true },
  { name: "پلی‌تودی", category: "لوله و حفاظ", ours: true },
];

/** Goods commonly seen on shelves that are NOT in our product list (market-only). */
export const MARKET_ONLY_PRODUCTS: Array<{ name: string; category: string; brand: string; unit: string }> = [
  { name: "لامپ LED حبابی ۱۰ وات فیلوکس", category: "روشنایی", brand: "فیلوکس", unit: "عدد" },
  { name: "لامپ LED حبابی ۱۰ وات اوپل", category: "روشنایی", brand: "اوپل", unit: "عدد" },
  { name: "لامپ LED حبابی ۱۰ وات پارس‌سهیلیک", category: "روشنایی", brand: "پارس‌سهیلیک", unit: "عدد" },
  { name: "لامپ LED حبابی ۱۰ وات نوریا", category: "روشنایی", brand: "نوریا", unit: "عدد" },
  { name: "لامپ LED حبابی ۱۰ وات لایت‌تک", category: "روشنایی", brand: "لایت‌تک", unit: "عدد" },
  { name: "لامپ LED حبابی ۱۲ وات ویتابل", category: "روشنایی", brand: "ویتابل", unit: "عدد" },
  { name: "پنل LED توکار ۲۴ وات فیلوکس", category: "روشنایی", brand: "فیلوکس", unit: "عدد" },
  { name: "نوار LED ۵ متری اوپل", category: "روشنایی", brand: "اوپل", unit: "رول" },
  { name: "پروژکتور LED ۱۰۰ وات لایت‌تک", category: "روشنایی", brand: "لایت‌تک", unit: "عدد" },
  { name: "سیم افشان ۲.۵ کابل البرز", category: "سیم و کابل", brand: "کابل البرز", unit: "متر" },
  { name: "سیم افشان ۱.۵ سیمکو", category: "سیم و کابل", brand: "سیمکو", unit: "متر" },
  { name: "کابل زمینی ۳×۲.۵ کابل البرز", category: "سیم و کابل", brand: "کابل البرز", unit: "متر" },
  { name: "آیفون تصویری ۷ اینچ ایمن‌گستر", category: "آیفون تصویری", brand: "ایمن‌گستر", unit: "دستگاه" },
  { name: "قفل برقی زبانه‌کوتاه آنتا", category: "قفل برقی", brand: "آنتا", unit: "عدد" },
  { name: "فن سایلنت ۲۵ سانت وینتک", category: "فن و تهویه", brand: "وینتک", unit: "عدد" },
  { name: "کلید تک‌پل شنایدر", category: "کلید و پریز", brand: "شنایدر", unit: "عدد" },
  { name: "پریز ارت‌دار ویکو", category: "کلید و پریز", brand: "ویکو", unit: "عدد" },
];

// Stable brand per product index (deterministic)
export const brandFor = (category: string, index: number): string =>
  (BRAND_POOL[category] ?? ["متفرقه"])[index % (BRAND_POOL[category] ?? ["متفرقه"]).length];

// ── Seeded custom customer fields (electrical shop profile) ──
import type { CustomFieldGroup, CustomFieldDefinition, Promotion } from "@/lib/types";

export const CUSTOMER_FIELD_GROUPS: CustomFieldGroup[] = [
  { id: "grp-shop", name: "پروفایل فروشگاه الکتریکی", description: "دسته‌بندی‌ها، برندها و تقاضای این فروشگاه", displayOrder: 1 },
  { id: "grp-competition", name: "ترجیحات و رقابت", description: "تأمین‌کنندگان، رقبا و موقعیت تقاضای فصلی", displayOrder: 2 },
];

export const CUSTOMER_FIELD_DEFINITIONS: CustomFieldDefinition[] = [
  { id: "fld-cats", groupId: "grp-shop", key: "storeCategories", label: "دسته‌بندی‌های فروخته‌شده", description: "دسته‌بندی‌های کالایی که فروشگاه عرضه می‌کند", placeholder: "انتخاب کنید", type: "multiSelect", required: false, active: true, displayOrder: 1, searchable: true, reportable: true, appliesTo: "all", version: 1,
    options: CUSTOMER_CATEGORIES.map(c => ({ value: c, label: c })) },
  { id: "fld-brands", groupId: "grp-shop", key: "brandsHandled", label: "برندهای تحت پوشش", description: "برندهایی که فروشگاه با آن‌ها کار می‌کند", placeholder: "انتخاب برندها", type: "multiSelect", required: false, active: true, displayOrder: 2, searchable: true, reportable: true, appliesTo: "all", version: 1,
    options: [...new Set(Object.values(BRAND_POOL).flat())].map(b => ({ value: b, label: b })) },
  { id: "fld-keybrands", groupId: "grp-shop", key: "keyBrands", label: "برندهای کلیدی (پرفروش)", description: "برندهایی که بیشترین گردش فروشگاه را دارند", placeholder: "انتخاب برندها", type: "multiSelect", required: false, active: true, displayOrder: 3, searchable: true, reportable: true, appliesTo: "all", version: 1,
    options: [...new Set(Object.values(BRAND_POOL).flat())].map(b => ({ value: b, label: b })) },
  { id: "fld-share", groupId: "grp-shop", key: "brandShareEstimate", label: "سهم تقریبی برند پرفروش (٪)", description: "درصد تقریبی فروش برند پرفروش از کل فروش فروشگاه", placeholder: "مثلاً ۴۰", type: "percent", required: false, active: true, displayOrder: 4, searchable: false, reportable: true, appliesTo: "all", version: 1, options: [] },
  { id: "fld-freq", groupId: "grp-shop", key: "purchaseFrequency", label: "تناوب خرید معمول", description: "هر چند وقت یک‌بار سفارش می‌دهد", placeholder: "انتخاب کنید", type: "select", required: false, active: true, displayOrder: 5, searchable: true, reportable: true, appliesTo: "all", version: 1,
    options: [{ value: "weekly", label: "هفتگی" }, { value: "biweekly", label: "دو هفته یک‌بار" }, { value: "monthly", label: "ماهانه" }, { value: "quarterly", label: "فصلی" }, { value: "project", label: "پروژه‌ای/موردی" }] },
  { id: "fld-monthly", groupId: "grp-shop", key: "monthlyDemand", label: "تقاضای ماهانه تقریبی (میلیون ریال)", description: "میانگین خرید ماهانه فروشگاه", placeholder: "مثلاً ۱۲٬۰۰۰", type: "number", required: false, active: true, displayOrder: 6, searchable: false, reportable: true, appliesTo: "all", version: 1, options: [] },
  { id: "fld-segment", groupId: "grp-shop", key: "customerSegment", label: "بخش عمده مشتریان فروشگاه", description: "مشتریان نهایی فروشگاه معمولاً چه‌کسانی هستند", placeholder: "انتخاب کنید", type: "select", required: false, active: true, displayOrder: 7, searchable: false, reportable: true, appliesTo: "all", version: 1,
    options: [{ value: "residential", label: "مصارف خانگی" }, { value: "building", label: "ساختمان‌سازی" }, { value: "projects", label: "پروژه/پیمانکاری" }, { value: "industrial", label: "صنعتی" }, { value: "retail", label: "فروش آنلاین/خرده" }] },
  { id: "fld-season", groupId: "grp-shop", key: "seasonalDemand", label: "اوج تقاضای فصلی", description: "فصل پرترافیک فروشگاه", placeholder: "انتخاب کنید", type: "select", required: false, active: true, displayOrder: 8, searchable: false, reportable: true, appliesTo: "all", version: 1,
    options: [{ value: "spring", label: "بهار" }, { value: "summer", label: "تابستان" }, { value: "autumn", label: "پاییز" }, { value: "winter", label: "زمستان" }, { value: "none", label: "بدون الگوی فصلی" }] },
  { id: "fld-new", groupId: "grp-shop", key: "interestedNewCategories", label: "دسته‌بندی‌های مورد علاقهٔ جدید", description: "دسته‌هایی که فروشگاه می‌خواهد به سبد اضافه کند", placeholder: "انتخاب کنید", type: "multiSelect", required: false, active: true, displayOrder: 9, searchable: true, reportable: true, appliesTo: "all", version: 1,
    options: CUSTOMER_CATEGORIES.map(c => ({ value: c, label: c })) },
  { id: "fld-sup", groupId: "grp-competition", key: "preferredSuppliers", label: "تأمین‌کنندگان اصلی", description: "فعلاً از کجا خرید می‌کند (برند/پخش)", placeholder: "مثلاً: پخش سراسری", type: "text", required: false, active: true, displayOrder: 1, searchable: true, reportable: false, appliesTo: "all", version: 1, options: [] },
  { id: "fld-comp", groupId: "grp-competition", key: "competitorSuppliers", label: "رقبای تأمین", description: "تأمین‌کنندگانی که مشتری را می‌ربایند", placeholder: "مثلاً: پخش آریا", type: "text", required: false, active: true, displayOrder: 2, searchable: true, reportable: false, appliesTo: "all", version: 1, options: [] },
  { id: "fld-rating", groupId: "grp-competition", key: "relationshipRating", label: "کیفیت رابطه (امتیاز)", description: "ارزیابی ویزیتور از کیفیت رابطه با مشتری", placeholder: "۱ تا ۵", type: "rating", required: false, active: true, displayOrder: 3, searchable: false, reportable: true, appliesTo: "all", version: 1, options: [] },
];

// ── Seeded promotions (free goods) — one already expired to demo expiry handling ──
export const PROMOTIONS: Array<Promotion & { id: string }> = [
  {
    id: "promo-sim-10-1", name: "خرید ۱۰ سیم افشان ۲.۵ → ۱ لامپ LED هدیه",
    description: "به‌ازای هر ۱۰ حلقه/۱ متر سیم افشان ۲.۵×۱، یک عدد لامپ LED حبابی ۹ وات پارس‌سهیلیک رایگان",
    kind: "buy_x_get_y", priority: 20, active: true,
    startsAt: null, endsAt: null,
    productId: "prod-01", category: null, brand: null,
    buyQty: 10, minValue: null,
    giftProductId: "prod-09", giftQty: 1,
  },
  {
    id: "promo-lighting-value", name: "خرید روشنایی بالای ۱۰۰ میلیون ریال → چراغ دیواری هدیه",
    description: "مجموع خرید دسته روشنایی در یک سفارش از ۱۰۰٬۰۰۰٬۰۰۰ ریال بیشتر باشد: چراغ دیواری دکوراتیو ۱۲ وات رایگان",
    kind: "buy_value_get_gift", priority: 10, active: true,
    startsAt: null, endsAt: null,
    productId: null, category: "روشنایی", brand: null,
    buyQty: null, minValue: 100_000_000,
    giftProductId: "prod-14", giftQty: 1,
  },
  {
    id: "promo-pars-sohilik", name: "کمپین پارس‌سهیلیک: خرید ۵ کالای روشنایی → ۱ پنل توکار",
    description: "مخصوص اقلام برند پارس‌سهیلیک؛ به‌ازای هر ۵ عدد از هرکالای این برند، یک پنل LED توکار ۱۸ وات هدیه",
    kind: "brand_gift", priority: 15, active: true,
    startsAt: null, endsAt: null,
    productId: null, category: null, brand: "پارس‌سهیلیک",
    buyQty: 5, minValue: null,
    giftProductId: "prod-11", giftQty: 1,
  },
  {
    id: "promo-summer-expired", name: "کمپین تابستانه سیماران (منقضی‌شده)",
    description: "کمپین قبلی — فقط برای نمایش رفتار سیستم در برابر پروموشن منقضی‌شده",
    kind: "buy_x_get_y", priority: 5, active: true,
    startsAt: "2025-06-01T00:00:00.000Z", endsAt: "2025-09-01T00:00:00.000Z",
    productId: "prod-15", category: null, brand: null,
    buyQty: 2, minValue: null,
    giftProductId: "prod-17", giftQty: 1,
  },
];

// ─── Built-in automation rules (editable in Settings) ───
export const DEFAULT_AUTOMATION_RULES = [
  { name: "GPS بی‌داده بیش از ۱۵ دقیقه", trigger: "stale_gps", threshold: 15, severity: "high", targetRoles: ["general_manager", "sales_supervisor", "operations_manager"], cooldownMin: 30 },
  { name: "توقف طولانی بیش از ۶۰ دقیقه", trigger: "long_stop", threshold: 60, severity: "medium", targetRoles: ["general_manager", "sales_supervisor", "operations_manager"], cooldownMin: 60 },
  { name: "ویزیت از دست رفته", trigger: "missed_visit", threshold: 30, severity: "medium", targetRoles: ["general_manager", "sales_supervisor"], cooldownMin: 120 },
  { name: "سفارش منتظر تأیید بیش از ۴ ساعت", trigger: "pending_approval_hours", threshold: 4, severity: "high", targetRoles: ["general_manager", "sales_supervisor"], cooldownMin: 240 },
  { name: "مشتری بدون خرید ۴۵ روز", trigger: "customer_inactive_days", threshold: 45, severity: "low", targetRoles: ["general_manager", "sales_supervisor"], cooldownMin: 10080 },
] as const;

// ─── Default visit report form (editable in Settings → «فرم گزارش ویزیت») ───
export const DEFAULT_VISIT_FORM = {
  name: "گزارش استاندارد ویزیت",
  description: "فرم پیش‌فرض: جمع‌بندی ویزیت، موجودی قفسه، رقبا و شواهد (امضا + GPS)",
  fields: [
    { id: "vf-result", key: "visitResult", label: "جمع‌بندی ویزیت (نتیجه و مذاکرات)", section: "جمع‌بندی ویزیت", type: "textarea", required: true, placeholder: "خلاصهٔ گفتگو و تصمیم مشتری…", options: [], displayOrder: 1 },
    { id: "vf-interest", key: "interestLevel", label: "سطح علاقهٔ مشتری", section: "جمع‌بندی ویزیت", type: "rating", required: true, placeholder: "", options: [], displayOrder: 2 },
    { id: "vf-followup", key: "needsFollowUp", label: "نیاز به پیگیری دارد؟", section: "جمع‌بندی ویزیت", type: "boolean", required: false, placeholder: "", options: [], displayOrder: 3 },
    { id: "vf-shelf", key: "shelfStock", label: "موجودی قفسهٔ اقلام کلیدی", section: "قفسه و کالاها", type: "table", required: false, placeholder: "", displayOrder: 4,
      options: [{ value: "product", label: "کالا" }, { value: "brand", label: "برند" }, { value: "stock", label: "موجودی (عدد)" }, { value: "facings", label: "فیسینگ" }], maxRows: 20 },
    { id: "vf-competitors", key: "competitorActivity", label: "فعالیت رقبا", section: "رقبا و قیمت", type: "table", required: false, placeholder: "", displayOrder: 5,
      options: [{ value: "competitor", label: "رقیب" }, { value: "brand", label: "برند" }, { value: "price", label: "قیمت (ریال)" }, { value: "activity", label: "تحرک/پیشنهاد" }], maxRows: 20 },
    { id: "vf-signature", key: "customerSignature", label: "امضای مشتری / مسئول فروشگاه", section: "شواهد ویزیت", type: "signature", required: true, placeholder: "", options: [], displayOrder: 6 },
    { id: "vf-gps", key: "visitGps", label: "موقعیت GPS ثبت‌شده", section: "شواهد ویزیت", type: "gps", required: true, placeholder: "", options: [], displayOrder: 7 },
    { id: "vf-photo", key: "shelfPhoto", label: "تصویر قفسه (اختیاری)", section: "شواهد ویزیت", type: "photo", required: false, placeholder: "", options: [], displayOrder: 8 },
  ],
} as const;
