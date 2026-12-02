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
