// Deterministic demo dataset generator — Isfahan, Iran.
// Same seed ⇒ same baseline dataset. Persisted mutations are layered on top (see store.ts).
import { mulberry32 } from "@/lib/format";
import type {
  DemoDataset, User, Territory, Customer, Product, Visit, Order, SalesRoute, Task,
  Attendance, AppNotification, ActivityEvent, LocationRecord, VisitStatus, OrderStatus, TaskPriority,
  AttendanceSettings, WorkLocation,
  CustomFieldValue, AutomationRule, VisitFormDefinition, OrderStatusHistoryEntry,
} from "@/lib/types";
import { DEMO_SEED_VERSION } from "./seed-version";
import { tehranDateKey } from "@/lib/attendance";
import { haversineM } from "@/infrastructure/maps/geo";
import {
  ISFAHAN_DISTRICTS, TERRITORY_DEFS, FIRST_NAMES, LAST_NAMES, SHOP_PREFIXES, SHOP_SUFFIXES,
  CUSTOMER_CATEGORIES, PRODUCT_DEFS, VISIT_PURPOSES, VISIT_RESULTS, TASK_TITLES, NOTIF_DEFS, HQ,
  brandFor, CUSTOMER_FIELD_GROUPS, CUSTOMER_FIELD_DEFINITIONS, PROMOTIONS, BRAND_POOL, DEFAULT_AUTOMATION_RULES, DEFAULT_VISIT_FORM,
  MARKET_BRANDS, MARKET_ONLY_PRODUCTS,
} from "./reference-data";
import { defaultAccessControlState } from "@/lib/access-control";
import { seedCommissionGrades, seedSalesTargets, seedVisitorCompensation } from "./compensation-seed";
import { normalizeName } from "@/lib/catalog";
import type { CatalogEntity, CustomerMarketLine, PaymentDocument } from "@/lib/types";
const BRAND_POOL_SAFE = BRAND_POOL;

const SEED = 20261202;
const pick = <T,>(rnd: () => number, arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const pad = (n: number, len = 2) => String(n).padStart(len, "0");
const iso = (d: Date) => d.toISOString();
const daysAgo = (now: Date, days: number, hour = 9, minute = 0) => {
  const d = new Date(now); d.setDate(d.getDate() - days); d.setHours(hour, minute, 0, 0); return d;
};
const districtTerritory: Record<string, string> = {
  "ملک‌شهر": "terr-01", "مارنان": "terr-01", "کاوه": "terr-01",
  "مرداویج": "terr-02", "آبشار": "terr-02", "تختی": "terr-02",
  "میدان امام علی": "terr-03", "نقش‌جهان": "terr-03", "عبدالرزاق": "terr-03",
  "سپاهان‌شهر": "terr-04", "کوی امیر": "terr-04",
  "جلفا": "terr-05", "زاینده‌رود": "terr-05",
  "جی (خیابان جی)": "terr-06", "خواجو": "terr-06",
  "حسن‌آباد": "terr-07",
  "شهرک صنعتی دولت‌آباد": "terr-08", "شهرک صنعتی محمودآباد": "terr-08",
};

const AVATAR_COLORS = ["#276e54","#1d6fb8","#c97f10","#7c3aed","#be123d","#0e7490","#4d7c0f","#b45309","#0369a1","#a21caf","#166534","#9f1239"];

/** Deterministic 5–9 digit suffix for plates/tracking numbers (seeded). */
const fallbackDigits = (rnd: () => number) => String(10000 + Math.floor(rnd() * 89999)).slice(0, 5);

const octagon = (cx: number, cy: number, rLng: number, rLat: number, rnd: () => number): [number, number][] => {
  const pts: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * 2 * i) / 8 + 0.2;
    const j = 0.75 + rnd() * 0.5;
    pts.push([
      +(cx + Math.cos(angle) * rLng * j).toFixed(6),
      +(cy + Math.sin(angle) * rLat * j).toFixed(6),
    ]);
  }
  return pts;
};

export function generateDataset(now: Date = new Date()): DemoDataset {
  const rnd = mulberry32(SEED);

  // ─── Territories ───
  const territories: Territory[] = TERRITORY_DEFS.map((t) => ({
    id: t.id, name: t.name, description: t.description,
    polygon: octagon(t.center[0], t.center[1], t.id === "terr-08" ? 0.075 : 0.032, t.id === "terr-08" ? 0.035 : 0.026, rnd),
    color: t.color, priority: t.priority, status: "active",
    supervisorId: `user-sup-0${t.supervisorIdx + 1}`,
  }));

  // ─── Users: GM, Ops Manager, 3 supervisors, 12 visitors ───
  const users: User[] = [];
  const mkUser = (id: string, role: User["role"], name: string, phone: string, title: string,
    supervisorId: string | null, territoryIds: string[], idx: number, status: User["status"]): User => {
    const parts = name.split(" ");
    return {
      id, role, name, phone, title, supervisorId, territoryIds, status,
      email: `${id.replace(/[^a-z]/g, "") || "user"}@cheraghestan.ir`,
      dailyTarget: role === "visitor" ? 8 + (idx % 5) : 0,
      hireDate: iso(daysAgo(now, 300 + idx * 97, 8, 0)),
      avatarColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
      initials: (parts[0]?.[0] ?? "چ") + (parts[1]?.[0] ?? ""),
    };
  };
  users.push(mkUser("user-gm-01", "general_manager", "کاظم نادری", "09131110001", "مدیر عامل", null, territories.map(t => t.id), 0, "online"));
  users.push(mkUser("user-ops-01", "operations_manager", "بهرام فتاحی", "09131110002", "مدیر عملیات", "user-gm-01", territories.map(t => t.id), 1, "online"));
  const supNames = ["امیرحسین کریمی", "سعید مرادی", "یاشار سلطانی"];
  supNames.forEach((n, i) =>
    users.push(mkUser(`user-sup-0${i + 1}`, "sales_supervisor", n, `0913111001${i + 1}`, "سرپرست فروش", "user-gm-01", territories.filter(t => TERRITORY_DEFS[Number(t.id.split("-")[1]) - 1]?.supervisorIdx === i).map(t => t.id) as string[], i + 2, "online")));

  const visitorNames = [
    "رضا احمدی", "علی محمدی", "حسین رضایی", "محمد جعفری", "امیر حسینی", "مهدی صادقی",
    "جواد طاهری", "حمید باقری", "بهنام نجفی", "کاوه کاظمی", "پویا موسوی", "شایان عباسی",
  ];
  // Visitor → territory assignment (spread across 8 territories, 1-2 each)
  const visitorTerritory: Record<string, string[]> = {
    "user-vis-01": ["terr-01"], "user-vis-02": ["terr-01", "terr-08"],
    "user-vis-03": ["terr-02"], "user-vis-04": ["terr-02"],
    "user-vis-05": ["terr-03"], "user-vis-06": ["terr-03", "terr-05"],
    "user-vis-07": ["terr-04"], "user-vis-08": ["terr-04"],
    "user-vis-09": ["terr-05"], "user-vis-10": ["terr-06"],
    "user-vis-11": ["terr-06", "terr-07"], "user-vis-12": ["terr-07", "terr-08"],
  };
  const visitorStatus: User["status"][] = ["moving", "moving", "at_customer", "moving", "at_customer", "moving", "moving", "on_break", "offline", "not_started", "shift_completed", "offline"];
  visitorNames.forEach((n, i) => {
    const id = `user-vis-${pad(i + 1)}`;
    const supIdx = Math.floor(i / 4);
    users.push(mkUser(id, "visitor", n, `091322200${pad(i + 1)}`, "ویزیتور فروش", `user-sup-0${supIdx + 1}`, visitorTerritory[id], i + 3, visitorStatus[i]));
  });

  const visitors = users.filter(u => u.role === "visitor");

  // ─── Customers (150) ───
  const customers: Customer[] = [];
  const usedPhones = new Set<string>();
  for (let i = 0; i < 150; i++) {
    const district = ISFAHAN_DISTRICTS[Math.floor(rnd() * ISFAHAN_DISTRICTS.length)];
    const territoryId = districtTerritory[district.name] ?? "terr-03";
    const tVisitors = visitors.filter(v => v.territoryIds.includes(territoryId));
    const visitor = tVisitors.length ? tVisitors[Math.floor(rnd() * tVisitors.length)] : visitors[i % visitors.length];
    let phone = `09${Math.floor(100000000 + rnd() * 899999999)}`;
    while (usedPhones.has(phone)) phone = `09${Math.floor(100000000 + rnd() * 899999999)}`;
    usedPhones.add(phone);
    const isCompany = rnd() < 0.22;
    const name = isCompany
      ? `شرکت ${pick(rnd, ["ساختمانی", "توسعه", "مهندسین مشاور", "پیمانکاری", "انبوه‌سازی"])} ${pick(rnd, LAST_NAMES)}`
      : `${pick(rnd, SHOP_PREFIXES)} ${pick(rnd, SHOP_SUFFIXES)}`;
    const createdDaysAgo = Math.floor(rnd() * 720) + 30;
    const id = `cust-${pad(i + 1, 4)}`;
    const hasCoords = rnd() > 0.06; // ~6% without a known location
    customers.push({
      id, name,
      category: district.kind === "industrial" ? pick(rnd, ["پروژه و ساختمانی", "عمده‌فروشی الکتریکی", "تأسیسات و برق‌کشی"]) : pick(rnd, CUSTOMER_CATEGORIES),
      contactPerson: `${pick(rnd, FIRST_NAMES)} ${pick(rnd, LAST_NAMES)}`,
      phones: [phone, ...(rnd() < 0.4 ? [`031${Math.floor(30000000 + rnd() * 69999999)}`] : [])],
      address: `اصفهان، ${district.name}، خیابان ${pick(rnd, ["شهید بهشتی", "آیت‌الله کاشانی", "خاقانی", "شریعتی", "توحید", "گلدشت", "امام خمینی", "سعدی"])}، پلاک ${Math.floor(rnd() * 280) + 1}`,
      lat: hasCoords ? +(district.lat + (rnd() - 0.5) * 0.018).toFixed(6) : null,
      lng: hasCoords ? +(district.lng + (rnd() - 0.5) * 0.024).toFixed(6) : null,
      territoryId,
      assignedVisitorId: visitor.id,
      tags: rnd() < 0.35 ? [pick(rnd, ["خوش‌حساب", "پروژه‌ای", "عمده", "جدید", "وفادار", "نیازمند پیگیری"])] : [],
      status: rnd() < 0.08 ? "prospect" : rnd() < 0.06 ? "inactive" : "active",
      outstandingBalance: rnd() < 0.28 ? Math.floor(rnd() * 900) * 100000 : 0,
      creditLimit: Math.floor(rnd() * 46 + 8) * 100_000_000,
      priceTier: (rnd() < 0.2 ? "key_account" : rnd() < 0.55 ? "wholesale" : "retail") as Customer["priceTier"],
      createdAt: iso(daysAgo(now, createdDaysAgo, 9 + Math.floor(rnd() * 8), Math.floor(rnd() * 60))),
      createdBy: visitor.id,
      notes: rnd() < 0.3 ? ["مشتری علاقه‌مند به محصولات سیماران است."] : [],
      totalPurchases: 0, // filled after orders
      lastVisitAt: null,
      nextVisitAt: null,
      customValues: ((): Record<string, CustomFieldValue> => {
        if (rnd() < 0.55) return {}; // not every customer is fully profiled — progressive collection
        const pickN = <T,>(arr: T[], n: number) => { const c = [...arr]; const out: T[] = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return out; };
        const brands = [...new Set(Object.values(BRAND_POOL_SAFE).flat())];
        const cv: Record<string, CustomFieldValue> = {
          storeCategories: pickN(CUSTOMER_CATEGORIES, 2 + Math.floor(rnd() * 3)),
          brandsHandled: pickN(brands, 3 + Math.floor(rnd() * 4)),
          keyBrands: pickN(brands, 1 + Math.floor(rnd() * 2)),
          brandShareEstimate: 20 + Math.floor(rnd() * 50),
          purchaseFrequency: pick(rnd, ["weekly", "biweekly", "monthly", "quarterly", "project"]),
          monthlyDemand: Math.floor(rnd() * 480 + 20) * 10,
          customerSegment: pick(rnd, ["residential", "building", "projects", "industrial", "retail"]),
          seasonalDemand: pick(rnd, ["spring", "summer", "autumn", "winter", "none"]),
          relationshipRating: 2 + Math.floor(rnd() * 4),
        };
        return cv;
      })(),
    });
  }

  // ─── Products ───
  const products: Product[] = PRODUCT_DEFS.map((p, i) => ({
    id: `prod-${pad(i + 1)}`,
    sku: `CH-${pad(Math.floor(i / 6) + 1)}${pad((i % 6) + 1)}-${100 + i}`,
    brand: brandFor(p.category, i),
    wholesalePrice: Math.round(p.price * 0.92),
    keyAccountPrice: Math.round(p.price * 0.85),
    ...p,
  }));


  // ─── Market catalog: our products + market-only goods, one shared vocabulary ───
  const catalog: CatalogEntity[] = [];
  const pushEntity = (entity: Omit<CatalogEntity, "norm" | "createdAt" | "updatedAt" | "aliases" | "usageCount"> & { aliases?: string[]; usageCount?: number }) => {
    const name = entity.name;
    catalog.push({
      ...entity, name,
      norm: normalizeName(name),
      aliases: entity.aliases ?? [],
      usageCount: entity.usageCount ?? 0,
      createdAt: iso(now), updatedAt: iso(now),
    });
    return catalog[catalog.length - 1];
  };

  // brands (ours + the ones we do not carry)
  for (const brand of MARKET_BRANDS) {
    pushEntity({
      id: `cat-brand-${normalizeName(brand.name).slice(0, 18) || catalog.length}`,
      kind: "brand", name: brand.name, category: brand.category, owner: brand.owner ?? null,
      productId: null, source: "seed", demo: true, createdBy: null,
    });
  }
  // categories as catalog entities too (so free-text categories converge)
  for (const category of [...new Set([...CUSTOMER_CATEGORIES, ...PRODUCT_DEFS.map(p => p.category), ...MARKET_ONLY_PRODUCTS.map(p => p.category)])]) {
    pushEntity({ id: `cat-category-${normalizeName(category).slice(0, 18) || catalog.length}`, kind: "category", name: category, productId: null, source: "seed", demo: true, createdBy: null });
  }
  // our own products
  for (const product of products) {
    const brandEntity = catalog.find(entity => entity.kind === "brand" && normalizeName(entity.name) === normalizeName(product.brand));
    pushEntity({
      id: `cat-product-${product.id}`, kind: "product", name: product.name,
      category: product.category, brand: product.brand, unit: product.unit,
      productId: product.id, source: "product", demo: true, createdBy: null,
      aliases: brandEntity ? [] : [],
    });
  }
  // goods the market sells that we do not stock
  MARKET_ONLY_PRODUCTS.forEach((product, index) => {
    pushEntity({
      id: `cat-product-market-${pad(index + 1, 2)}`, kind: "product", name: product.name,
      category: product.category, brand: product.brand, unit: product.unit,
      productId: null, source: "seed", demo: true, createdBy: null,
    });
  });

  // ─── «سبد برند و کالا» per customer: what each shop actually sells ───
  const brandEntities = catalog.filter(entity => entity.kind === "brand");
  const productEntities = catalog.filter(entity => entity.kind === "product");
  const LINE_NOTES = ["قفسهٔ پر", "تازه وارد شده", "فقط سفارشی", "پرفروش محله", "قیمت رقابتی", ""];
  for (const customer of customers) {
    if (rnd() < 0.12) continue; // ~12% not surveyed yet — the report must show gaps
    const brandCount = 1 + Math.floor(rnd() * 5); // 1..5 brand rows
    const chosenBrands = new Set<string>();
    // Weight the demo market so the report is readable: two top brands dominate,
    // long-tail brands appear everywhere — not a uniform random sprinkle.
    const rndBrand = () => {
      const roll = rnd();
      if (roll < 0.26) return brandEntities.find(entity => entity.name === "پارس‌سهیلیک") ?? pick(rnd, brandEntities);
      if (roll < 0.48) return brandEntities.find(entity => entity.name === "فیلوکس") ?? pick(rnd, brandEntities);
      if (roll < 0.62) return brandEntities.find(entity => entity.name === "اوپل") ?? pick(rnd, brandEntities);
      return pick(rnd, brandEntities);
    };
    const lines: CustomerMarketLine[] = [];
    for (let b = 0; b < brandCount; b++) {
      const brand = rndBrand();
      if (chosenBrands.has(brand.id)) continue;
      chosenBrands.add(brand.id);
      const variants = productEntities.filter(product => product.brand === brand.name);
      const variantCount = 1 + Math.floor(rnd() * 3); // 1..3 goods under that brand
      for (let v = 0; v < variantCount; v++) {
        const product = variants.length ? variants[Math.floor(rnd() * variants.length)] : null;
        const monthlyQty = Math.floor(rnd() * 40) + 2;
        lines.push({
          id: `ml-${customer.id}-${lines.length + 1}`,
          brandId: brand.id, brandName: brand.name,
          productId: product?.id ?? null,
          productName: product ? product.name : `${brand.category} ${pick(rnd, ["۱۰ وات", "۱۲ وات", "متفرقه", "سری اقتصادی"])}`,
          variant: product?.unit ?? pick(rnd, ["۱۰ وات", "۱۲ وات", "سری اقتصادی"]),
          monthlyQty,
          price: (product ? products.find(row => row.id === product.productId)?.price : null) ?? Math.floor(rnd() * 60) * 10000 + 50000,
          presence: 1 + Math.floor(rnd() * 5),
          note: pick(rnd, LINE_NOTES),
          updatedAt: iso(daysAgo(now, Math.floor(rnd() * 60) + 1, 10 + Math.floor(rnd() * 7))),
          updatedBy: customer.assignedVisitorId ?? "user-vis-01",
        });
      }
    }
    customer.marketLines = lines;
    customer.marketUpdatedAt = lines.length ? lines.map(line => line.updatedAt).sort().at(-1) ?? null : null;
    customer.marketUpdatedBy = customer.assignedVisitorId ?? null;
    // popularity signal: one bump per shop mentioning the entity
    for (const id of new Set(lines.flatMap(line => [line.brandId, line.productId]))) {
      const entity = id ? catalog.find(candidate => candidate.id === id) : undefined;
      if (entity) entity.usageCount += 1;
    }
  }

  // ─── Visits ───
  const visits: Visit[] = [];
  let visitSeq = 0;
  const mkVisit = (visitorId: string, customerId: string, date: Date, status: VisitStatus, purpose: string): Visit => {
    visitSeq += 1;
    const c = customers.find(c => c.id === customerId)!;
    const done = status === "completed";
    const started = done || status === "in_progress" ? new Date(date) : null;
    const completedAt = done ? new Date(date.getTime() + (25 + Math.floor(rnd() * 35)) * 60000) : null;
    return {
      id: `visit-${pad(visitSeq, 4)}`, visitorId, customerId,
      plannedAt: iso(date), startedAt: started ? iso(started) : null, completedAt: completedAt ? iso(completedAt) : null,
      status, purpose,
      result: done ? pick(rnd, VISIT_RESULTS) : null,
      notes: done ? "ویزیت طبق برنامه انجام شد." : "",
      checkIn: started && c.lat != null ? { lat: c.lat + 0.0004, lng: (c.lng ?? 0) + 0.0003 } : null,
      checkOut: completedAt && c.lat != null ? { lat: c.lat - 0.0002, lng: (c.lng ?? 0) - 0.0002 } : null,
      orderId: null, followUpRequired: done && rnd() < 0.3,
    };
  };
  // Workdays backwards from today
  for (const v of visitors) {
    const myCustomers = customers.filter(c => c.assignedVisitorId === v.id);
    if (!myCustomers.length) continue;
    for (let d = 13; d >= 0; d--) {
      if (d === 0) {
        // Today: 2 visits — one done/in-progress, one upcoming planned
        const c1 = myCustomers[Math.floor(rnd() * myCustomers.length)];
        const c2 = myCustomers[Math.floor(rnd() * myCustomers.length)];
        const morning = new Date(now); morning.setHours(9, 30 + Math.floor(rnd() * 60), 0, 0);
        visits.push(mkVisit(v.id, c1.id, morning, rnd() < 0.5 ? "completed" : "in_progress", pick(rnd, VISIT_PURPOSES)));
        const afternoon = new Date(now); afternoon.setHours(13 + Math.floor(rnd() * 3), Math.floor(rnd() * 60), 0, 0);
        visits.push(mkVisit(v.id, c2.id, afternoon, "planned", pick(rnd, VISIT_PURPOSES)));
        continue;
      }
      const count = rnd() < 0.72 ? 1 : 2;
      for (let k = 0; k < count; k++) {
        const c = myCustomers[Math.floor(rnd() * myCustomers.length)];
        const r = rnd();
        const status: VisitStatus = r < 0.74 ? "completed" : r < 0.86 ? "missed" : r < 0.93 ? "cancelled" : "completed";
        visits.push(mkVisit(v.id, c.id, daysAgo(now, d, 9 + Math.floor(rnd() * 7), Math.floor(rnd() * 60)), status, pick(rnd, VISIT_PURPOSES)));
      }
    }
  }
  // The first customer is left without future stops so the visit planner always has a
  // conflict-free customer to schedule in tests and demos.
  const plannerCustomer = customers[0];
  // Historical visits (15–89 days back) so 30/60/90-day reports and period-over-period
  // comparisons have real depth instead of an empty previous window.
  for (const v of visitors) {
    const myCustomers = customers.filter(c => c.assignedVisitorId === v.id);
    if (!myCustomers.length) continue;
    for (let d = 14; d <= 89; d++) {
      if (rnd() > 0.62) continue;
      const count = rnd() < 0.3 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const c = myCustomers[Math.floor(rnd() * myCustomers.length)];
        const r = rnd();
        const status: VisitStatus = r < 0.8 ? "completed" : r < 0.9 ? "missed" : "cancelled";
        visits.push(mkVisit(v.id, c.id, daysAgo(now, d, 9 + Math.floor(rnd() * 7), Math.floor(rnd() * 60)), status, pick(rnd, VISIT_PURPOSES)));
      }
    }
  }

  // Upcoming planned visits (next 3 days). Some customers are deliberately kept
  // unplanned so the planner has room to create/ move visits without conflicts.
  for (const v of visitors) {
    const myCustomers = customers.filter(c => c.assignedVisitorId === v.id && c.id !== plannerCustomer.id && !c.nextVisitAt);
    for (let d = 1; d <= 3; d++) {
      const dtm = new Date(now); dtm.setDate(dtm.getDate() + d); dtm.setHours(9 + Math.floor(rnd() * 6), Math.floor(rnd() * 60), 0, 0);
      for (let k = 0; k < 2; k++) {
        const c = myCustomers[Math.floor(rnd() * myCustomers.length)];
        if (c) visits.push(mkVisit(v.id, c.id, new Date(dtm), "assigned", pick(rnd, VISIT_PURPOSES)));
      }
    }
  }

  // ─── Orders (target ~40 recent + today's) ───
  const completedVisits = visits.filter(v => v.status === "completed");
  const orders: Order[] = [];
  let orderSeq = 0;
  const SHIP_METHODS = ["van", "pickup", "courier", "freight", "customer_pickup"] as const;
  const mkOrder = (visitorId: string, customerId: string, visitId: string | null, daysBack: number, hour: number, status?: OrderStatus): Order => {
    orderSeq += 1;
    const itemCount = 2 + Math.floor(rnd() * 4);
    const items = Array.from({ length: itemCount }, () => {
      const p = products[Math.floor(rnd() * products.length)];
      // Realistic order sizes: project/industrial goods are bought in tiny quantities,
      // consumables (cable, lamps, sockets) in bulk. Keeps revenue magnitudes sane.
      const maxQty = p.price > 100_000_000 ? 1 : p.price > 10_000_000 ? 3 : p.price > 1_000_000 ? 6 : 40;
      const qty = 1 + Math.floor(rnd() * maxQty);
      const discountPct = rnd() < 0.3 ? (rnd() < 0.5 ? 2.5 : 5) : 0;
      return { productId: p.id, qty, unitPrice: p.price, discountPct };
    });
    const total = Math.round(items.reduce((s, it) => s + it.qty * it.unitPrice * (1 - it.discountPct / 100), 0));
    const created = daysAgo(now, daysBack, hour, Math.floor(rnd() * 60));
    const createdAt = iso(created);
    let st: OrderStatus = status ?? (daysBack === 0 ? "pending_approval" : "completed");
    if (!status && daysBack > 0) {
      const roll = rnd();
      // Older orders are mostly closed; some rest at each desk so every queue has work.
      if (roll < 0.16) st = "approved";
      else if (roll < 0.24) st = "accounting_approved";
      else if (roll < 0.30) st = "warehouse_approved";
      else if (roll < 0.36) st = "processing";
      else if (roll < 0.46) st = "shipped";
    }
    // Approvals happen during business hours, so a 22:30 visit doesn't produce a 23:30 order.
    // Never before the order itself: a 21:00 order is approved later that night, not at 18:00.
    const approvalTime = new Date(Math.max(
      created.getTime() + 20 * 60_000,
      Math.min(created.getTime() + 3600_000, daysAgo(now, daysBack, 18, 0).getTime()),
    ));
    const approvedAt = ["approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed"].includes(st) ? iso(approvalTime) : null;
    const firstStatus: OrderStatus = st === "submitted" ? "submitted" : "pending_approval";
    const statusHistory: OrderStatusHistoryEntry[] = [{ status: firstStatus, at: createdAt, userId: visitorId, userName: "ویزیتور" }];
    const refused = st === "rejected" || st === "cancelled";
    if (refused) {
      // declined at the sales desk: history stops there, nothing was ever shipped or paid
      const refusalAt = new Date(created.getTime() + 30 * 60_000);
      statusHistory.push({
        status: st, at: iso(refusalAt),
        userId: st === "cancelled" ? visitorId : "user-gm-01",
        userName: st === "cancelled" ? "ویزیتور" : "مدیر عامل",
        note: st === "cancelled" ? "انصراف مشتری پیش از تأیید" : "موجودی انبار کافی نیست",
      });
    }

    let cursor = approvalTime.getTime();
    const step = (status: OrderStatus, minutes: number, userId: string, userName: string, note?: string | null) => {
      cursor += minutes * 60_000;
      statusHistory.push({ status, at: iso(new Date(cursor)), userId, userName, note: note ?? null });
    };
    if (approvedAt) step("approved", 40, "user-gm-01", "مدیر عامل");
    const financeDone = ["accounting_approved", "warehouse_approved", "processing", "shipped", "completed"].includes(st);
    const warehouseDone = ["warehouse_approved", "processing", "shipped", "completed"].includes(st);
    if (financeDone) step("accounting_approved", 60, "user-gm-01", "مدیر عامل", rnd() < 0.3 ? "چک تضمین شد" : null);
    if (warehouseDone) step("warehouse_approved", 90, "user-ops-01", "مدیر عملیات");
    const processingDone = ["processing", "shipped", "completed"].includes(st);
    if (processingDone) step("processing", 30, "user-ops-01", "مدیر عملیات");
    const shippedDone = ["shipped", "completed"].includes(st);
    if (shippedDone) step("shipped", 120, "user-ops-01", "مدیر عملیات");
    if (st === "completed") step("completed", 90 + Math.floor(rnd() * 900), "user-ops-01", "مدیر عملیات", "تحویل با امضای مشتری");

    // Shipping instruction — every shipped order must carry one.
    const shippedAt = statusHistory.find(entry => entry.status === "shipped")?.at ?? null;
    const method = SHIP_METHODS[Math.floor(rnd() * SHIP_METHODS.length)];
    const carrierByMethod: Record<string, string[]> = {
      van: ["وانت شرکت — راننده محمدی", "وانت شرکت — راننده کاظمی", "ماشین شرکت ۳"],
      pickup: ["پیک موتوری آریا", "پیک موتوری سپاهان", "پیک موتوری نور"],
      courier: ["پیک شهری تیپاکس", "پیک شهری چابک"],
      freight: ["باربری جی", "باربری سپاهانبار", "باربری امام‌رضا"],
      customer_pickup: ["تحویل حضوری در انبار مرکزی"],
    };
    const shipment = shippedAt ? {
      method,
      carrier: pick(rnd, carrierByMethod[method]),
      destination: customers.find(c => c.id === customerId)?.address ?? "اصفهان",
      vehiclePlate: method === "van" ? `اصفهان ${fallbackDigits(rnd)}` : null,
      trackingNo: method === "freight" ? `BP-${fallbackDigits(rnd)}` : method === "courier" ? `TR-${fallbackDigits(rnd)}` : null,
      driverPhone: method === "van" || method === "pickup" ? `0913123${fallbackDigits(rnd).slice(0, 4)}` : null,
      cost: ["van", "freight", "customer_pickup"].includes(method) ? 0 : 150_000 + Math.floor(rnd() * 10) * 30_000,
      notes: "",
      dispatchTime: `${pad(8 + Math.floor(rnd() * 9))}:${pick(rnd, ["00", "15", "30", "45"])}`,
      shippedAt,
      deliveredAt: st === "completed" ? statusHistory.find(entry => entry.status === "completed")?.at ?? null : null,
      deliveredTo: st === "completed" ? pick(rnd, ["مسئول فروشگاه", "خود مشتری", "انباردار مشتری"]) : null,
      shippedBy: "user-ops-01",
      updatedAt: shippedAt,
    } : null;

    // Money documents: closed orders are settled, in-progress ones carry a cheque or a balance.
    const payments: PaymentDocument[] = [];
    const docAt = (offsetMinutes: number) => iso(new Date(cursor + offsetMinutes * 60_000));
    if (st === "completed") {
      if (rnd() < 0.42) {
        payments.push({ id: `pay-${orderSeq}-cash`, kind: "receipt", amount: total, receivedAt: docAt(10), status: "cleared", reference: null, notes: "نقدی هنگام تحویل", dueDate: null, registeredBy: "user-ops-01", registeredAt: docAt(10), verifiedBy: "user-ops-01", verifiedAt: docAt(10) });
      } else if (rnd() < 0.55) {
        payments.push({ id: `pay-${orderSeq}-tr`, kind: "deposit", amount: total, receivedAt: docAt(30), status: "cleared", reference: `شبا ${fallbackDigits(rnd)}`, notes: "واریز به حساب شرکت", dueDate: null, registeredBy: "user-gm-01", registeredAt: docAt(30), verifiedBy: "user-gm-01", verifiedAt: docAt(45) });
      } else {
        const chequePart = Math.round(total * 0.6);
        payments.push({ id: `pay-${orderSeq}-ch`, kind: "cheque", amount: chequePart, receivedAt: docAt(20), dueDate: iso(new Date(cursor + 21 * 86_400_000)), status: "cleared", reference: `چک بانک ملت ${fallbackDigits(rnd)}`, notes: "", registeredBy: "user-gm-01", registeredAt: docAt(20), verifiedBy: "user-gm-01", verifiedAt: docAt(60) });
        payments.push({ id: `pay-${orderSeq}-rest`, kind: "receipt", amount: total - chequePart, receivedAt: docAt(25), status: "cleared", reference: null, notes: "مانده نقدی", dueDate: null, registeredBy: "user-ops-01", registeredAt: docAt(25), verifiedBy: "user-ops-01", verifiedAt: docAt(25) });
      }
    } else if (st === "shipped") {
      if (rnd() < 0.6) {
        const chequeAmount = Math.round(total * (0.4 + rnd() * 0.4));
        payments.push({ id: `pay-${orderSeq}-ch`, kind: "cheque", amount: chequeAmount, receivedAt: docAt(15), dueDate: iso(new Date(cursor + (7 + Math.floor(rnd() * 20)) * 86_400_000)), status: "pending", reference: `چک بانک صادرات ${fallbackDigits(rnd)}`, notes: "", registeredBy: "user-gm-01", registeredAt: docAt(15), verifiedBy: null, verifiedAt: null });
      }
    } else if (["processing", "warehouse_approved", "accounting_approved"].includes(st) && rnd() < 0.45) {
      payments.push({ id: `pay-${orderSeq}-dep`, kind: "deposit", amount: total, receivedAt: docAt(5), status: "pending", reference: `فیش واریزی ${fallbackDigits(rnd)}`, notes: "در انتظار تأیید مالی", dueDate: null, registeredBy: "user-gm-01", registeredAt: docAt(5), verifiedBy: null, verifiedAt: null });
    }

    // Quotations: a few recent orders are pre-invoices with a hold window.
    const quotation = st !== "completed" && daysBack <= 12 && rnd() < 0.35
      ? { days: pick(rnd, [3, 5, 7, 7, 10, 14]), expiresAt: iso(new Date(approvalTime.getTime() + pick(rnd, [3, 5, 7, 10, 14]) * 86_400_000)), createdBy: visitorId, createdAt, note: "قیمت‌ها تا پایان مهلت ثابت است" }
      : null;

    return {
      id: `order-${pad(orderSeq, 4)}`, code: `CH-${pad(10000 + orderSeq, 5)}`,
      customerId, visitorId, visitId, items, total, status: st,
      notes: "",
      createdAt,
      gifts: [],
      paymentMethod: pick(rnd, ["cash", "card", "transfer", "credit", "transfer", "card"] as const),
      clientRequestId: null, statusHistory,
      approvedAt, rejectedReason: st === "rejected" ? "موجودی انبار کافی نیست" : null,
      accountingApprovedAt: financeDone ? statusHistory.find(entry => entry.status === "accounting_approved")?.at ?? null : null,
      accountingApprovedBy: financeDone ? "user-gm-01" : null,
      accountingNote: financeDone ? "بررسی مالی انجام شد" : null,
      warehouseApprovedAt: warehouseDone ? statusHistory.find(entry => entry.status === "warehouse_approved")?.at ?? null : null,
      warehouseApprovedBy: warehouseDone ? "user-ops-01" : null,
      warehouseNote: null,
      shipment: refused ? null : shipment,
      payments: refused ? [] : payments,
      quotation: refused ? null : quotation,
      isQuotation: !refused && !!quotation,
    };
  };
  // Orders derived from completed visits across the whole history (~90 days) so that
  // 7/30/60/90-day reports and period-over-period comparisons all have real depth.
  for (const v of completedVisits) {
    const age = Math.max(0, Math.floor((now.getTime() - new Date(v.completedAt ?? v.plannedAt).getTime()) / 86400000));
    const probability = age === 0 ? 0.45 : age <= 30 ? 0.5 : 0.22;
    if (rnd() > probability) continue;
    orders.push(mkOrder(v.visitorId, v.customerId, v.id, age, 10 + Math.floor(rnd() * 7), age > 30 && rnd() < 0.1 ? "rejected" : undefined));
    v.orderId = orders[orders.length - 1].id;
  }
  // Today's queue: one order parked at each desk so every screen has live work.
  const deskStatuses: OrderStatus[] = ["pending_approval", "approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "rejected", "cancelled"];
  deskStatuses.forEach((status, i) => {
    const v = visitors[(i * 2) % visitors.length];
    const myCustomers = customers.filter(c => c.assignedVisitorId === v.id);
    const c = myCustomers[Math.floor(rnd() * myCustomers.length)] ?? customers[0];
    orders.push(mkOrder(v.id, c.id, null, 0, 9 + Math.floor(rnd() * 8), status));
  });

  const routes: SalesRoute[] = visitors.map((v, i) => {
    const myCustomers = customers.filter(c => c.assignedVisitorId === v.id && c.lat != null);
    const stops = myCustomers.slice(0, 6).map((c, j) => ({ customerId: c.id, sequence: j + 1, etaMinutes: (j + 1) * 45 }));
    let dist = 0;
    let prev = { lat: HQ.lat, lng: HQ.lng };
    for (const s of stops) {
      const c = customers.find(c => c.id === s.customerId)!;
      dist += Math.hypot(((c.lng ?? 0) - prev.lng) * 92, ((c.lat ?? 0) - prev.lat) * 111);
      prev = { lat: c.lat ?? 0, lng: c.lng ?? 0 };
    }
    return {
      id: `route-${pad(i + 1)}`, name: `مسیر ${pad(i + 1)} — ${v.name.split(" ")[0]}`,
      visitorId: v.id, date: tehranDateKey(now),
      startPoint: HQ.name, endPoint: "انبار مرکزی چراغستان",
      stops, status: v.status === "shift_completed" ? "completed" : v.status === "not_started" ? "assigned" : "in_progress",
      distanceKm: Math.round(dist * 10) / 10, durationMin: Math.round(stops.length * 48 + dist * 2.2),
      simulated: true, createdAt: iso(daysAgo(now, 1, 17, 30)),
    };
  });

  // ─── Tasks (20) ───
  const tasks: Task[] = [];
  for (let i = 0; i < 20; i++) {
    const v = visitors[Math.floor(rnd() * visitors.length)];
    const c = customers[Math.floor(rnd() * customers.length)];
    const overdue = i < 4;
    const done = i >= 14;
    const due = overdue ? daysAgo(now, 1 + Math.floor(rnd() * 3), 12, 0) : new Date(now.getTime() + (Math.floor(rnd() * 5) + (done ? -2 : 0)) * 86400000);
    tasks.push({
      id: `task-${pad(i + 1, 4)}`,
      title: `${pick(rnd, TASK_TITLES)} «${c.name}»`,
      description: "طبق برنامه عملیات فروش پیگیری شود.",
      visitorId: v.id, customerId: c.id,
      priority: (["low", "medium", "high", "urgent"] as TaskPriority[])[Math.floor(rnd() * 4)],
      dueDate: iso(due), status: done ? "done" : overdue ? "overdue" : rnd() < 0.3 ? "in_progress" : "open",
      createdAt: iso(daysAgo(now, 6, 10, 0)), completedAt: done ? iso(daysAgo(now, 1, 15, 0)) : null,
    });
  }

  // ─── Attendance policy + punchable locations ───
  // The office is a real, configurable place: a visitor standing there may punch instead of
  // at a shop, and the report shows which one was used.
  const attendanceSettings: AttendanceSettings = {
    allowVisitPunch: true,
    allowOfficePunch: true,
    fixedStaffUseOffice: true,
    visitRadiusM: 150,
    officeRadiusM: 200,
    maxAccuracyM: 150,
    graceMinutes: 15,
    earlyGraceMinutes: 15,
    allowWithoutGps: false,
    overtimeAfterMinutes: 9 * 60,
    standardDailyMinutes: 8 * 60,
    shiftStart: "08:30",
    shiftEnd: "17:00",
    minWorkMinutesForPresent: 180,
    absenceCountsWhenNoPunch: true,
    weekendDays: ["Fri"],
    shifts: {
      fixed_staff: { workingDay: true, start: "08:00", end: "17:00", graceMinutes: 15 },
      route_visitor: { workingDay: true, start: "08:30", end: "17:00", graceMinutes: 15 },
    },
    updatedAt: iso(new Date(now.getTime() - 9 * 86400000)),
    updatedBy: "user-gm-01",
  };
  const workLocations: WorkLocation[] = [
    {
      id: "loc-hq", name: "دفتر فروش و انبار مرکزی", address: "اصفهان، خیابان جی، مجتمع تجاری الکتریک",
      lat: HQ.lat, lng: HQ.lng, radiusM: 200, active: true, visitorIds: [],
      note: "مبدأ تحویل کالا و مراجعات اداری ویزیتورها", demo: true,
    },
    {
      id: "loc-branch", name: "شعبهٔ شمال شهر", address: "اصفهان، خیابان توحید، نبش کوچه ۱۴",
      lat: 32.6412, lng: 51.6678, radiusM: 150, active: true, visitorIds: [],
      note: "برای ویزیتورهای منطقهٔ شمالی — حضور در روزهای مراجعه به شعبه", demo: true,
    },
    {
      id: "loc-warehouse", name: "انبار شرق", address: "اصفهان، شهرک صنعتی جی، فاز ۲",
      lat: 32.6105, lng: 51.7623, radiusM: 250, active: false, visitorIds: [],
      note: "غیرفعال نمونه — برای وقتی که انبار جابه‌جا می‌شود", demo: true,
    },
  ];

  // ─── Attendance (fixed staff + route visitors, historical days only) ───
  // 30 days of history so the manager report has a full month to total up: late arrivals,
  // early departures, a few absences and one shift left open on purpose.
  // Today stays clear so the signed-in demo user can exercise real browser-GPS check-in/out.
  const attendance: Attendance[] = [];
  let attSeq = 0;
  const jitter = () => (rnd() - 0.5) * 0.0004;
  const visitTargetOf = (personId: string, stopIndex: "first" | "last") => {
    const route = routes.find(r => r.visitorId === personId);
    const stops = route?.stops.slice().sort((a, b) => a.sequence - b.sequence) ?? [];
    const ordered = stopIndex === "first" ? stops : [...stops].reverse();
    const customer = ordered.map(stop => customers.find(c => c.id === stop.customerId)).find(c => c?.lat != null && c.lng != null);
    return customer
      ? { kind: "visit" as const, label: `ویزیت: ${customer.name}`, lat: customer.lat!, lng: customer.lng!, customerId: customer.id, radiusM: 150 }
      : { kind: "office" as const, label: `دفتر / محل ثابت: ${workLocations[0].name}`, lat: HQ.lat, lng: HQ.lng, customerId: null, radiusM: 200 };
  };
  for (const person of users) {
    const isVisitor = person.role === "visitor";
    for (let d = 30; d >= 1; d--) {
      const dayKey = tehranDateKey(daysAgo(now, d, 12, 0));
      const weekdayIndex = new Date(`${dayKey}T00:00:00Z`).getUTCDay(); // 5 = Friday
      if (weekdayIndex === 5) continue;                                 // Friday is the weekend
      const roll = rnd();
      // ~8% absence, useful for the report instead of 30 perfect records
      if (roll < 0.08) {
        attSeq += 1;
        attendance.push({
          id: `att-${pad(attSeq, 4)}`, userId: person.id, visitorId: isVisitor ? person.id : null,
          mode: isVisitor ? "route_visitor" : "fixed_staff", date: dayKey,
          checkIn: null, checkOut: null, breakMinutes: 0, status: "absent", gpsVerified: false,
          checkInLocation: null, checkOutLocation: null, checkInAccuracyM: null, checkOutAccuracyM: null,
          lateMinutes: 0, earlyDepartureMinutes: 0, simulated: true,
        });
        continue;
      }
      attSeq += 1;
      const late = roll < 0.28;
      const early = !late && rnd() < 0.12;
      const checkIn = daysAgo(now, d, late ? 9 : 8, late ? 20 + Math.floor(rnd() * 35) : Math.floor(rnd() * 30));
      const shiftMinutes = early ? 6 * 60 + Math.floor(rnd() * 60) : 8 * 60 + Math.floor(rnd() * 90);
      const checkOut = new Date(checkIn.getTime() + shiftMinutes * 60000);
      const lunchBreak = 30 + Math.floor(rnd() * 30);
      const target = isVisitor ? visitTargetOf(person.id, "first") : {
        kind: "office" as const, label: `دفتر / محل ثابت: ${workLocations[0].name}`,
        lat: HQ.lat, lng: HQ.lng, customerId: null, radiusM: 200,
      };
      // One shift is left open on purpose (oldest day of one visitor) → shows up as an anomaly.
      const openShift = isVisitor && d === 30 && person.id.endsWith("03");
      attendance.push({
        id: `att-${pad(attSeq, 4)}`, userId: person.id, visitorId: isVisitor ? person.id : null,
        mode: isVisitor ? "route_visitor" : "fixed_staff", date: dayKey,
        checkIn: iso(checkIn), checkOut: openShift ? null : iso(checkOut), breakMinutes: openShift ? 0 : lunchBreak,
        status: late ? "late" : early ? "early_departure" : "present", gpsVerified: rnd() > 0.04,
        checkInLocation: { lat: target.lat + jitter(), lng: target.lng + jitter() },
        checkOutLocation: openShift ? null : { lat: target.lat + jitter(), lng: target.lng + jitter() },
        checkInAccuracyM: 8 + Math.floor(rnd() * 32), checkOutAccuracyM: openShift ? null : 8 + Math.floor(rnd() * 32),
        checkInTarget: target,
        checkOutTarget: openShift ? null : (isVisitor ? visitTargetOf(person.id, "last") : target),
        lateMinutes: late ? 15 + Math.floor(rnd() * 30) : 0,
        earlyDepartureMinutes: early ? 30 + Math.floor(rnd() * 45) : 0,
        simulated: true,
      });
    }
  }

  // ─── Notifications (15) ───
  const notifications: AppNotification[] = [];
  for (let i = 0; i < 15; i++) {
    const def = NOTIF_DEFS[i % NOTIF_DEFS.length];
    notifications.push({
      id: `notif-${pad(i + 1, 4)}`, category: def.category as AppNotification["category"],
      title: def.title, body: def.body, priority: def.priority,
      createdAt: iso(new Date(now.getTime() - (i * 37 + 12) * 60000)),
      read: i >= 6, demo: true,
      entityType: def.category.includes("order") ? "order" : def.category.includes("visitor") ? "visitor" : def.category.includes("customer") ? "customer" : undefined,
    });
  }

  // ─── Activity feed (seeded recent events) ───
  const activities: ActivityEvent[] = [];
  const recentDone = completedVisits.slice(-6);
  recentDone.forEach((v, i) => {
    activities.push({ id: `act-${pad(i + 1, 4)}`, type: "visit.completed", message: `ویزیت مشتری توسط ویزیتور تکمیل شد`, visitorId: v.visitorId, customerId: v.customerId, createdAt: v.completedAt ?? v.plannedAt, demo: true });
  });
  orders.slice(-4).forEach((o, i) => {
    activities.push({ id: `act-o${pad(i + 1, 3)}`, type: "order.created", message: `سفارش ${o.code} ثبت شد`, visitorId: o.visitorId, customerId: o.customerId, createdAt: o.createdAt, demo: true });
  });
  activities.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // ─── Historical location records (~150) ───
  const locations: LocationRecord[] = [];
  const bearingDeg = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
    const toRad = (d: number) => (d * Math.PI) / 180, toDeg = (r: number) => (r * 180) / Math.PI;
    const dLng = toRad(b.lng - a.lng);
    const y = Math.sin(dLng) * Math.cos(toRad(b.lat));
    const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLng);
    return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
  };
  for (const v of visitors) {
    // Anchors: depot → today's route stops with coordinates (fallback: 4 assigned customers)
    const myRoute = routes.find(r => r.visitorId === v.id);
    const anchors: Array<{ lat: number; lng: number }> = [{ lat: HQ.lat, lng: HQ.lng }];
    if (myRoute) {
      for (const s of myRoute.stops) {
        const c = customers.find(c => c.id === s.customerId);
        if (c?.lat != null && c?.lng != null) anchors.push({ lat: c.lat, lng: c.lng });
      }
    } else {
      const myCustomers = customers.filter(c => c.assignedVisitorId === v.id && c.lat != null).slice(0, 4);
      for (const c of myCustomers) anchors.push({ lat: c.lat!, lng: c.lng! });
    }
    // Walk the day starting ~07:45 local; GPS every ~1–2 min, dwell stops at customers
    let t = new Date(now); t.setHours(7, 45, Math.floor(rnd() * 60), 0);
    for (let a = 0; a < anchors.length - 1; a++) {
      const from = anchors[a], to = anchors[a + 1];
      const distM = haversineM([from.lng, from.lat], [to.lng, to.lat]);
      const avgMps = (19 + rnd() * 9) / 3.6; // 19–28 km/h urban
      const segSec = distM / avgMps;
      const bearing = bearingDeg(from, to);
      const steps = Math.min(9, Math.max(4, Math.floor(segSec / 100)));
      for (let sIdx = 1; sIdx <= steps; sIdx++) {
        const f = sIdx / steps;
        const jitter = () => (rnd() - 0.5) * 0.0011; // ~60 m corridor noise
        locations.push({
          visitorId: v.id,
          ts: iso(new Date(t.getTime() + (segSec * f) * 1000)),
          lat: +(from.lat + (to.lat - from.lat) * f + jitter()).toFixed(6),
          lng: +(from.lng + (to.lng - from.lng) * f + jitter()).toFixed(6),
          speed: Math.round((avgMps * (0.7 + rnd() * 0.7)) * 10) / 10,
          heading: (bearing + Math.round((rnd() - 0.5) * 25) + 360) % 360,
          accuracyMeters: Math.round(8 + rnd() * 32),
          source: "gps",
        });
      }
      t = new Date(t.getTime() + segSec * 1000);
      // Dwell at the stop: 5–9 samples within ~12 m over 6–19 minutes
      const dwellSec = (6 + rnd() * 13) * 60;
      const dwellPts = 5 + Math.floor(rnd() * 4);
      for (let d = 1; d <= dwellPts; d++) {
        locations.push({
          visitorId: v.id,
          ts: iso(new Date(t.getTime() + (dwellSec * d / dwellPts) * 1000)),
          lat: +(to.lat + (rnd() - 0.5) * 0.00022).toFixed(6),
          lng: +(to.lng + (rnd() - 0.5) * 0.00022).toFixed(6),
          speed: 0, heading: bearing,
          accuracyMeters: Math.round(4 + rnd() * 11),
          source: "gps",
        });
      }
      t = new Date(t.getTime() + dwellSec * 1000);
    }
  }

  const visitFormDefinitions: VisitFormDefinition[] = [{
    id: "vform-default", name: DEFAULT_VISIT_FORM.name, description: DEFAULT_VISIT_FORM.description,
    active: true, version: 1, createdAt: iso(now), updatedAt: iso(now),
    fields: DEFAULT_VISIT_FORM.fields.map(f => ({ ...f, options: f.options.map(o => ({ ...o })) } as VisitFormDefinition["fields"][number])),
    demo: true,
  }];

  const automationRules: AutomationRule[] = DEFAULT_AUTOMATION_RULES.map((r, i) => ({
    id: `rule-${pad(i + 1, 2)}`, name: r.name, trigger: r.trigger as AutomationRule["trigger"], enabled: true,
    threshold: r.threshold, severity: r.severity as AutomationRule["severity"],
    targetRoles: [...r.targetRoles] as AutomationRule["targetRoles"],
    quietHours: null, cooldownMin: r.cooldownMin,
    createdAt: iso(now), updatedAt: iso(now), demo: true,
  }));

  // Stock must never go negative: every approved-or-later order holds its goods, so the
  // seeded warehouse has to physically contain all of them. Top the shelves up first, then
  // mark those orders as already committed (the approve endpoint would otherwise deduct twice).
  const held = new Map<string, number>();
  const HOLDING: OrderStatus[] = ["approved", "accounting_approved", "warehouse_approved", "processing", "shipped", "completed"];
  for (const order of orders) {
    order.stockCommitted = HOLDING.includes(order.status);
    if (!order.stockCommitted) continue;
    for (const item of order.items) held.set(item.productId, (held.get(item.productId) ?? 0) + item.qty);
    for (const gift of order.gifts ?? []) held.set(gift.productId, (held.get(gift.productId) ?? 0) + gift.qty);
  }
  for (const [productId, qty] of held) {
    const product = products.find(candidate => candidate.id === productId);
    if (product && product.stock < qty) product.stock = qty + Math.max(20, Math.round(qty * 0.25));
  }

  // Compensation policy is seeded *after* the orders so targets can be derived from real run-rate.
  const salesTargets = seedSalesTargets(now, visitors, customers, orders);

  return {
    users, territories, customers, products, visits, orders, routes, tasks,
    attendance, notifications, activities, locations,
    attendanceSettings, workLocations,
    customerFieldGroups: CUSTOMER_FIELD_GROUPS,
    customerFieldDefinitions: CUSTOMER_FIELD_DEFINITIONS,
    catalog,
    promotions: PROMOTIONS,
    automationRules,
    visitFormDefinitions,
    visitFormResponses: [],
    stopReviews: [],
    reportTemplates: [],
    accessControl: defaultAccessControlState(),
    commissionGrades: seedCommissionGrades(now),
    visitorCompensation: seedVisitorCompensation(visitors, salesTargets),
    salesTargets,
    seedVersion: DEMO_SEED_VERSION, generatedAt: iso(now),
  };
}
