import { describe, it, expect } from "vitest";
import { buildCustomReport } from "@/lib/report-builder";
import { defaultAttendanceSettings } from "@/lib/attendance";
import type { DemoDataset } from "@/lib/types";

const NOW = new Date("2026-12-02T12:00:00.000Z");
const iso = (daysAgo: number, h = 10) => new Date(NOW.getTime() - daysAgo * 86400000 - (12 - h) * 3600000).toISOString();

const ds = (over: Partial<DemoDataset>): DemoDataset => ({
  users: [{ id: "u1", role: "visitor", name: "ویزیتور یک", phone: "", email: "", title: "", supervisorId: null, territoryIds: [], status: "online", dailyTarget: 0, hireDate: "", avatarColor: "", initials: "و" } as never],
  territories: [{ id: "t1", name: "قلمرو شمال", description: "", polygon: [], color: "#000", priority: 1, status: "active", supervisorId: null }],
  customers: [
    { id: "c1", name: "مشتری الف", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: "t1", assignedVisitorId: "u1", tags: [], status: "active", outstandingBalance: 0, creditLimit: 0, priceTier: "wholesale", createdAt: iso(400), createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
  ],
  products: [
    { id: "p1", sku: "S1", name: "سیم", category: "سیم و کابل", unit: "بسته", price: 1000, stock: 100, brand: "سیمند" },
    { id: "p2", sku: "S2", name: "پریز", category: "تجهیزات نصب", unit: "عدد", price: 500, stock: 100, brand: "لگراند" },
  ],
  visits: [], orders: [
    { id: "o1", code: "CH-1", customerId: "c1", visitorId: "u1", visitId: null, items: [{ productId: "p1", qty: 2, unitPrice: 1000, discountPct: 0 }], total: 2000, status: "approved", notes: "", gifts: [], paymentMethod: "cash", createdAt: iso(2), approvedAt: null, rejectedReason: null },
    { id: "o2", code: "CH-2", customerId: "c1", visitorId: "u1", visitId: null, items: [{ productId: "p2", qty: 4, unitPrice: 500, discountPct: 10 }, { productId: "p1", qty: 1, unitPrice: 1000, discountPct: 0 }], total: 2800, status: "approved", notes: "", gifts: [], paymentMethod: "card", createdAt: iso(3), approvedAt: null, rejectedReason: null },
    { id: "o3", code: "CH-3", customerId: "c1", visitorId: "u1", visitId: null, items: [{ productId: "p1", qty: 1, unitPrice: 1000, discountPct: 0 }], total: 999000, status: "approved", notes: "", gifts: [], paymentMethod: "cash", createdAt: iso(90), approvedAt: null, rejectedReason: null }, // خارج از پنجره ۳۰ روزه
  ], routes: [], tasks: [], attendance: [], notifications: [], activities: [], locations: [],
  customerFieldGroups: [], customerFieldDefinitions: [], catalog: [], promotions: [], automationRules: [],
  visitFormDefinitions: [], visitFormResponses: [], stopReviews: [], reportTemplates: [],
  accessControl: { defaults: { sales_supervisor: {}, visitor: {} }, overrides: {}, updatedAt: null, updatedBy: null },
  commissionGrades: [], visitorCompensation: [], salesTargets: [],
  attendanceSettings: defaultAttendanceSettings(), workLocations: [],
  seedVersion: 8, generatedAt: iso(0),
  ...over,
});

describe("report builder", () => {
  it("sales by day within the window excludes orders outside it", () => {
    const rows = buildCustomReport(ds({}), { metric: "sales", dimension: "day", days: 30 }, NOW);
    const total = rows.reduce((s, r) => s + r.value, 0);
    expect(total).toBe(2000 + 2800); // o3 (90 days ago) excluded
    expect(rows.map(r => r.key)).toEqual([...rows].sort((a, b) => a.key.localeCompare(b.key)).map(r => r.key));
  });
  it("orders metric counts distinct orders per product category with discount math", () => {
    const rows = buildCustomReport(ds({}), { metric: "orders", dimension: "productCategory", days: 30 }, NOW);
    const wire = rows.find(r => r.key === "سیم و کابل")!;
    const install = rows.find(r => r.key === "تجهیزات نصب")!;
    expect(wire.orders).toBe(2);   // o1 and o2 both contain p1
    expect(install.orders).toBe(1); // only o2 contains p2
    const salesRows = buildCustomReport(ds({}), { metric: "sales", dimension: "productCategory", days: 30 }, NOW);
    expect(salesRows.find(r => r.key === "تجهیزات نصب")!.value).toBe(1800); // 4×500×0.9
  });
  it("avgOrderValue and items metrics behave", () => {
    const avg = buildCustomReport(ds({}), { metric: "avgOrderValue", dimension: "visitor", days: 30 }, NOW);
    expect(avg[0].value).toBe(Math.round(4800 / 2));
    const items = buildCustomReport(ds({}), { metric: "items", dimension: "brand", days: 30 }, NOW);
    expect(items.find(r => r.key === "سیمند")!.value).toBe(3); // 2 + 1
  });
  it("visit metrics with completion rate", () => {
    const withVisits = ds({
      visits: [
        { id: "v1", visitorId: "u1", customerId: "c1", plannedAt: iso(1), startedAt: null, completedAt: null, status: "completed", purpose: "", result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false },
        { id: "v2", visitorId: "u1", customerId: "c1", plannedAt: iso(2), startedAt: null, completedAt: null, status: "missed", purpose: "", result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false },
      ],
    });
    const rate = buildCustomReport(withVisits, { metric: "visitCompletionRate", dimension: "visitor", days: 30 }, NOW);
    expect(rate[0].value).toBe(50);
    const count = buildCustomReport(withVisits, { metric: "visits", dimension: "visitor", days: 30 }, NOW);
    expect(count[0].value).toBe(2);
  });
  it("counts every order but sales exclude unconfirmed and future orders", () => {
    const base=ds({}); const draft={...base.orders[0],id:"draft",status:"draft" as const,total:99999};
    const future={...base.orders[0],id:"future",createdAt:new Date(NOW.getTime()+86400000).toISOString(),total:88888};
    const data=ds({orders:[...base.orders,draft,future]});
    expect(buildCustomReport(data,{metric:"sales",dimension:"visitor",days:30},NOW)[0].value).toBe(4800);
    expect(buildCustomReport(data,{metric:"orders",dimension:"visitor",days:30},NOW)[0].value).toBe(3);
  });
  it("paymentMethod and priceTier groupings work", () => {
    const byMethod = buildCustomReport(ds({}), { metric: "orders", dimension: "paymentMethod", days: 30 }, NOW);
    expect(byMethod.find(r => r.key === "cash")!.value).toBe(1);
    expect(byMethod.find(r => r.key === "card")!.value).toBe(1);
    const byTier = buildCustomReport(ds({}), { metric: "sales", dimension: "priceTier", days: 30 }, NOW);
    expect(byTier[0].key).toBe("wholesale");
    expect(byTier[0].value).toBe(4800);
  });
});
