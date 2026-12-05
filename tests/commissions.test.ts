import { describe, it, expect } from "vitest";
import {
  buildCommissionLines, buildCommissionSummary, buildGradeCoverage, buildCustomerTargets, buildCommissionBoard,
  resolveGrade, confirmedPeriodOf, currentPeriodKey, periodLabel, shiftPeriod, periodBounds, MAX_RATE_PCT,
} from "@/lib/commissions";
import { buildCommissionDashboard } from "@/lib/commissions-dashboard";
import { defaultAttendanceSettings } from "@/lib/attendance";
import type { CommissionGrade, DemoDataset, Order, Product } from "@/lib/types";

// ─── fixtures ────────────────────────────────────────────────────────────────
// Tehran is UTC+3:30, so 09:00 UTC is safely inside the same business day.
const at = (iso: string) => iso;
const product = (id: string, over: Partial<Product> = {}): Product => ({
  id, sku: id, name: `کالای ${id}`, category: "روشنایی", unit: "عدد", price: 1_000_000, stock: 999, brand: "نوریا", ...over,
});
const order = (id: string, over: Partial<Order> = {}): Order => ({
  id, code: `CH-${id}`, customerId: "c1", visitorId: "v1", visitId: null,
  items: [{ productId: "p1", qty: 1, unitPrice: 1_000_000, discountPct: 0 }],
  total: 1_000_000, status: "completed", notes: "", gifts: [], paymentMethod: "cash",
  createdAt: at("2026-12-05T09:00:00.000Z"), approvedAt: at("2026-12-05T10:00:00.000Z"),
  rejectedReason: null, ...over,
});
const grade = (over: Partial<CommissionGrade>): CommissionGrade => ({
  id: "g", scope: "category", target: "روشنایی", ratePct: 5, priority: 10, visitorIds: [],
  startsAt: null, endsAt: null, active: true, note: "", createdAt: at("2026-01-01T00:00:00.000Z"),
  updatedAt: at("2026-01-01T00:00:00.000Z"), demo: true, ...over,
});

const ds = (over: Partial<DemoDataset> = {}): DemoDataset => ({
  users: [
    { id: "v1", role: "visitor", name: "ویزیتور یک", phone: "", email: "", title: "", supervisorId: "s1", territoryIds: [], status: "online", dailyTarget: 5, hireDate: "", avatarColor: "#000", initials: "و۱" },
    { id: "v2", role: "visitor", name: "ویزیتور دو", phone: "", email: "", title: "", supervisorId: "s1", territoryIds: [], status: "online", dailyTarget: 5, hireDate: "", avatarColor: "#111", initials: "و۲" },
    { id: "s1", role: "sales_supervisor", name: "سرپرست", phone: "", email: "", title: "", supervisorId: null, territoryIds: [], status: "online", dailyTarget: 0, hireDate: "", avatarColor: "#222", initials: "س" },
  ] as never,
  territories: [], customers: [
    { id: "c1", name: "مغازه یک", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: "v1", tags: [], status: "active", outstandingBalance: 0, creditLimit: 0, priceTier: "wholesale", createdAt: at("2026-01-01T00:00:00.000Z"), createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
    { id: "c2", name: "مغازه دو", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: "v1", tags: [], status: "active", outstandingBalance: 0, creditLimit: 0, priceTier: "wholesale", createdAt: at("2026-01-01T00:00:00.000Z"), createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
  ] as never,
  products: [product("p1"), product("p2", { brand: "لگراند" }), product("p3", { category: "سیم و کابل" })],
  visits: [], orders: [], routes: [], tasks: [], attendance: [], notifications: [], activities: [], locations: [],
  customerFieldGroups: [], customerFieldDefinitions: [], catalog: [], promotions: [], automationRules: [],
  visitFormDefinitions: [], visitFormResponses: [], stopReviews: [], reportTemplates: [],
  accessControl: { defaults: { sales_supervisor: {}, visitor: {} }, overrides: {}, updatedAt: null, updatedBy: null },
  commissionGrades: [], visitorCompensation: [
    { visitorId: "v1", baseRatePct: 2, monthlyTargetAmount: null, bonusTiers: [], active: true, note: "", updatedAt: at("2026-01-01T00:00:00.000Z") },
    { visitorId: "v2", baseRatePct: 3, monthlyTargetAmount: null, bonusTiers: [], active: true, note: "", updatedAt: at("2026-01-01T00:00:00.000Z") },
  ],
  salesTargets: [],
  attendanceSettings: defaultAttendanceSettings(), workLocations: [],
  seedVersion: 1, generatedAt: at("2026-12-05T00:00:00.000Z"), ...over,
});

const base = { productId: "p1", productCategory: "روشنایی", productBrand: "نوریا", visitorId: "v1", at: new Date("2026-12-05T10:00:00.000Z") };

describe("period helpers", () => {
  it("uses the Tehran month, not the UTC month", () => {
    // 2026-11-30T21:00Z is already 00:30 on 1 December in Tehran
    expect(currentPeriodKey(new Date("2026-11-30T21:00:00.000Z"))).toBe("2026-12");
    expect(currentPeriodKey(new Date("2026-11-30T20:00:00.000Z"))).toBe("2026-11");
  });
  it("shifts across year boundaries in both directions", () => {
    expect(shiftPeriod("2026-01", -1)).toBe("2025-12");
    expect(shiftPeriod("2026-12", 1)).toBe("2027-01");
    expect(shiftPeriod("2026-03", -14)).toBe("2025-01");
  });
  it("labels a month in Persian and knows its length", () => {
    expect(periodLabel("2026-12")).toMatch(/[۰-۹]/);
    expect(periodBounds("2026-12")).toEqual({ fromKey: "2026-12-01", toKey: "2026-12-31", days: 31 });
    expect(periodBounds("2026-02").days).toBe(28);
  });
  it("puts a sale in the month it was confirmed, flagging transfers", () => {
    const line = { createdAt: "2026-11-28T10:00:00.000Z", approvedAt: "2026-12-02T10:00:00.000Z" };
    expect(confirmedPeriodOf(line)).toBe("2026-12");
    const lines = buildCommissionLines(ds({ orders: [order("o1", { createdAt: line.createdAt, approvedAt: line.approvedAt })] }), { periodKey: "2026-12" });
    expect(lines).toHaveLength(1);
    expect(lines[0].transferred).toBe(true);
    // …and the same order is NOT counted again in November
    expect(buildCommissionLines(ds({ orders: [order("o1", { createdAt: line.createdAt, approvedAt: line.approvedAt })] }), { periodKey: "2026-11" })).toHaveLength(0);
  });
});

describe("resolveGrade", () => {
  it("prefers product over brand over category", () => {
    const grades = [
      grade({ id: "cat", scope: "category", target: "روشنایی", ratePct: 4 }),
      grade({ id: "brand", scope: "brand", target: "نوریا", ratePct: 7 }),
      grade({ id: "prod", scope: "product", target: "p1", ratePct: 9 }),
    ];
    expect(resolveGrade(grades, base, 1).ratePct).toBe(9);
    expect(resolveGrade(grades, { ...base, productId: "p9" }, 1).ratePct).toBe(7);
    expect(resolveGrade(grades, { ...base, productId: "p9", productBrand: "ناشناس" }, 1).ratePct).toBe(4);
  });

  it("falls back to the visitor base rate when nothing matches", () => {
    const match = resolveGrade([grade({ target: "قفل برقی" })], base, 2.5);
    expect(match.grade).toBeNull();
    expect(match.ratePct).toBe(2.5);
  });

  it("treats a zero grade as a real rule, not as 'no grade'", () => {
    const match = resolveGrade([grade({ scope: "category", ratePct: 0 })], base, 3);
    expect(match.grade).not.toBeNull();
    expect(match.ratePct).toBe(0);
  });

  it("lets a visitor-specific row beat the general one, then priority, then rate", () => {
    const general = grade({ id: "general", ratePct: 4, priority: 90 });
    const specific = grade({ id: "specific", ratePct: 6, priority: 1, visitorIds: ["v1"] });
    expect(resolveGrade([general, specific], base, 0).grade?.id).toBe("specific");
    expect(resolveGrade([general, specific], { ...base, visitorId: "v2" }, 0).grade?.id).toBe("general");
    const high = grade({ id: "high", ratePct: 4, priority: 20 });
    const low = grade({ id: "low", ratePct: 6, priority: 10 });
    expect(resolveGrade([low, high], base, 0).grade?.id).toBe("high");
    const samePriorityA = grade({ id: "a", ratePct: 5, priority: 10 });
    const samePriorityB = grade({ id: "b", ratePct: 8, priority: 10 });
    expect(resolveGrade([samePriorityA, samePriorityB], base, 0).ratePct).toBe(8);
  });

  it("ignores inactive and out-of-window grades", () => {
    const inactive = grade({ id: "x", active: false, ratePct: 9, priority: 99 });
    expect(resolveGrade([inactive], base, 2).ratePct).toBe(2);
    const future = grade({ id: "f", ratePct: 9, startsAt: "2027-01-01" });
    expect(resolveGrade([future], base, 2).ratePct).toBe(2);
    const expired = grade({ id: "e", ratePct: 9, endsAt: "2026-11-01" });
    expect(resolveGrade([expired], base, 2).ratePct).toBe(2);
  });

  it("exposes a sane rate ceiling for the admin UI", () => {
    expect(MAX_RATE_PCT).toBeGreaterThan(0);
    expect(MAX_RATE_PCT).toBeLessThanOrEqual(100);
  });
});

describe("commission math", () => {
  it("is a percentage of the net line total after discount", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 10 })],
      orders: [order("o1", { items: [{ productId: "p1", qty: 3, unitPrice: 1_000_000, discountPct: 10 }], total: 2_700_000 })],
    });
    const [line] = buildCommissionLines(dataset, { periodKey: "2026-12" });
    expect(line.net).toBe(2_700_000);
    expect(line.commission).toBe(270_000);
  });

  it("counts a zero-rated sale in sales but pays nothing, and reports it separately", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 0 }), grade({ id: "p2", scope: "product", target: "p2", ratePct: 10 })],
      orders: [
        order("o1", { items: [{ productId: "p1", qty: 1, unitPrice: 5_000_000, discountPct: 0 }], total: 5_000_000 }),
        order("o2", { items: [{ productId: "p2", qty: 1, unitPrice: 1_000_000, discountPct: 0 }], total: 1_000_000 }),
      ],
    });
    const summary = buildCommissionSummary(dataset, "v1", "2026-12", { trendMonths: 0 });
    expect(summary.sales).toBe(6_000_000);
    expect(summary.commission).toBe(100_000);
    expect(summary.zeroRatedSales).toBe(5_000_000);
  });

  it("ignores orders that are not confirmed sales", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 10 })],
      orders: [
        order("o1", { status: "submitted" }),
        order("o2", { status: "pending_approval" }),
        order("o3", { status: "cancelled" }),
        order("o4", { status: "approved" }),
      ],
    });
    const summary = buildCommissionSummary(dataset, "v1", "2026-12", { trendMonths: 0 });
    expect(summary.lines).toBe(1);
    expect(summary.sales).toBe(1_000_000);
  });

  it("computes target achievement, remaining, and the bonus tier", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 5 })],
      visitorCompensation: [{
        visitorId: "v1", baseRatePct: 1, monthlyTargetAmount: null, active: true, note: "", updatedAt: at("2026-01-01T00:00:00.000Z"),
        bonusTiers: [{ minAchievedPct: 100, bonusAmount: 30_000_000, label: "پاداش ۱۰۰٪" }, { minAchievedPct: 120, bonusAmount: 60_000_000, label: "پاداش ۱۲۰٪" }],
      }],
      salesTargets: [{ id: "t1", ownerType: "visitor", ownerId: "v1", periodType: "month", periodKey: "2026-12", amount: 100_000_000, qty: null, visitTarget: 100, note: "", createdBy: null, createdAt: at("2026-12-01T00:00:00.000Z"), updatedAt: at("2026-12-01T00:00:00.000Z") }],
      orders: [order("o1", { items: [{ productId: "p1", qty: 1, unitPrice: 120_000_000, discountPct: 0 }], total: 120_000_000 })],
    });
    const summary = buildCommissionSummary(dataset, "v1", "2026-12", { trendMonths: 0 });
    expect(summary.targetAchievedPct).toBe(120);
    expect(summary.targetRemaining).toBe(0);
    expect(summary.bonus.earned).toBe(60_000_000);
    expect(summary.commission).toBe(6_000_000);
  });

  it("uses the visitor fallback target when the month has no assigned target", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 5 })],
      visitorCompensation: [{ visitorId: "v1", baseRatePct: 1, monthlyTargetAmount: 50_000_000, bonusTiers: [], active: true, note: "", updatedAt: at("2026-01-01T00:00:00.000Z") }],
      orders: [order("o1", { items: [{ productId: "p1", qty: 1, unitPrice: 25_000_000, discountPct: 0 }], total: 25_000_000 })],
    });
    const summary = buildCommissionSummary(dataset, "v1", "2026-12", { trendMonths: 0 });
    expect(summary.targetAmount).toBe(50_000_000);
    expect(summary.targetAchievedPct).toBe(50);
  });

  it("never mixes visitors", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 10 })],
      orders: [order("o1"), order("o2", { visitorId: "v2", items: [{ productId: "p1", qty: 1, unitPrice: 7_000_000, discountPct: 0 }], total: 7_000_000 })],
    });
    expect(buildCommissionSummary(dataset, "v1", "2026-12", { trendMonths: 0 }).sales).toBe(1_000_000);
    expect(buildCommissionSummary(dataset, "v2", "2026-12", { trendMonths: 0 }).sales).toBe(7_000_000);
  });
});

describe("shop targets and board", () => {
  const dataset = () => ds({
    commissionGrades: [grade({ ratePct: 5 })],
    orders: [
      order("o1", { customerId: "c1", total: 40_000_000, items: [{ productId: "p1", qty: 1, unitPrice: 40_000_000, discountPct: 0 }] }),
      order("o2", { customerId: "c2", total: 10_000_000, items: [{ productId: "p1", qty: 1, unitPrice: 10_000_000, discountPct: 0 }] }),
    ],
    salesTargets: [
      { id: "t1", ownerType: "customer", ownerId: "c1", periodType: "month", periodKey: "2026-12", amount: 50_000_000, qty: null, visitTarget: 4, note: "کلیدی", createdBy: null, createdAt: at("2026-12-01T00:00:00.000Z"), updatedAt: at("2026-12-01T00:00:00.000Z") },
      { id: "t2", ownerType: "customer", ownerId: "c2", periodType: "month", periodKey: "2026-12", amount: 5_000_000, qty: null, visitTarget: null, note: "", createdBy: null, createdAt: at("2026-12-01T00:00:00.000Z"), updatedAt: at("2026-12-01T00:00:00.000Z") },
      { id: "t3", ownerType: "visitor", ownerId: "v1", periodType: "month", periodKey: "2026-12", amount: 60_000_000, qty: null, visitTarget: 100, note: "", createdBy: null, createdAt: at("2026-12-01T00:00:00.000Z"), updatedAt: at("2026-12-01T00:00:00.000Z") },
    ],
  });

  it("measures each shop against its own target", () => {
    const rows = buildCustomerTargets(dataset(), "2026-12");
    expect(rows).toHaveLength(2);
    const c1 = rows.find(row => row.target.ownerId === "c1")!;
    expect(c1.sales).toBe(40_000_000);
    expect(c1.achievedPct).toBe(80);
    expect(c1.remaining).toBe(10_000_000);
    const c2 = rows.find(row => row.target.ownerId === "c2")!;
    expect(c2.achievedPct).toBe(200);
    expect(c2.remaining).toBe(0);
  });

  it("can be limited to the shops of one visitor", () => {
    expect(buildCustomerTargets(dataset(), "2026-12", ["c2"]).map(row => row.target.ownerId)).toEqual(["c2"]);
  });

  it("builds one board row per visitor with team totals", () => {
    const board = buildCommissionBoard(dataset(), "2026-12");
    expect(board.rows).toHaveLength(2);
    const v1 = board.rows.find(row => row.visitorId === "v1")!;
    expect(v1.sales).toBe(50_000_000);
    expect(v1.commission).toBe(2_500_000);
    expect(v1.targetAchievedPct).toBe(83.3);
    expect(v1.targetSource).toBe("assigned");
    const v2 = board.rows.find(row => row.visitorId === "v2")!;
    expect(v2.targetSource).toBe("none");
    expect(board.totals.sales).toBe(50_000_000);
    expect(board.totals.commission).toBe(2_500_000);
  });
});

describe("grade coverage", () => {
  it("separates zero-rated, base-rated and graded products", () => {
    const dataset = ds({
      commissionGrades: [
        grade({ id: "zero", scope: "product", target: "p2", ratePct: 0 }),
        grade({ id: "cat", scope: "category", target: "روشنایی", ratePct: 5 }),
      ],
      orders: [order("o1", { items: [
        { productId: "p1", qty: 1, unitPrice: 1_000_000, discountPct: 0 },
        { productId: "p2", qty: 1, unitPrice: 2_000_000, discountPct: 0 },
      ], total: 3_000_000 })],
    });
    const coverage = buildGradeCoverage(dataset, "2026-12");
    expect(coverage.zeroRated.map(row => row.productId)).toEqual(["p2"]);
    expect(coverage.graded.map(row => row.productId)).toEqual(["p1"]);
    expect(coverage.baseRated).toHaveLength(0);
  });
});

describe("dashboard payload", () => {
  it("locks a visitor to their own numbers", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 5 })],
      orders: [order("o1"), order("o2", { visitorId: "v2" })],
    });
    const payload = buildCommissionDashboard(dataset, { userId: "v1", role: "visitor" }, { period: "2026-12" });
    expect(payload.visitors.map(visitor => visitor.id)).toEqual(["v1"]);
    expect(payload.summary?.sales).toBe(1_000_000);
    expect(payload.board.rows.map(row => row.visitorId)).toEqual(["v1"]);
    expect(payload.board.totals).toBeUndefined();
  });

  it("lets a manager focus any visitor and see the whole board", () => {
    const dataset = ds({
      commissionGrades: [grade({ ratePct: 5 })],
      orders: [order("o1"), order("o2", { visitorId: "v2" })],
    });
    const payload = buildCommissionDashboard(dataset, { userId: "s1", role: "sales_supervisor" }, { period: "2026-12", visitorId: "v2" });
    expect(payload.focusVisitorId).toBe("v2");
    expect(payload.summary?.sales).toBe(1_000_000);
    expect(payload.board.rows).toHaveLength(2);
    expect(payload.board.totals?.sales).toBe(2_000_000);
  });

  it("refuses a visitor asking for someone else", () => {
    const dataset = ds({ orders: [order("o1")] });
    expect(() => buildCommissionDashboard(dataset, { userId: "v1", role: "visitor" }, { period: "2026-12", visitorId: "v2" })).toThrow();
  });

  it("builds a cumulative daily series that adds up to the month's sales", () => {
    const dataset = ds({ commissionGrades: [grade({ ratePct: 5 })], orders: [order("o1"), order("o2", { createdAt: at("2026-12-20T09:00:00.000Z"), approvedAt: at("2026-12-20T10:00:00.000Z") })] });
    const payload = buildCommissionDashboard(dataset, { userId: "v1", role: "visitor" }, { period: "2026-12" });
    expect(payload.daily).toHaveLength(31);
    expect(payload.daily.at(-1)!.cumulative).toBe(payload.summary!.sales);
    expect(payload.daily.at(-1)!.cumulative).toBe(2_000_000);
  });

  it("returns shop plans for the focused visitor only", () => {
    const dataset = ds({
      salesTargets: [
        { id: "t1", ownerType: "customer", ownerId: "c1", periodType: "month", periodKey: "2026-12", amount: 30_000_000, qty: null, visitTarget: 4, note: "", createdBy: null, createdAt: at("2026-12-01T00:00:00.000Z"), updatedAt: at("2026-12-01T00:00:00.000Z") },
        { id: "t2", ownerType: "customer", ownerId: "c2", periodType: "month", periodKey: "2026-12", amount: 10_000_000, qty: null, visitTarget: null, note: "", createdBy: null, createdAt: at("2026-12-01T00:00:00.000Z"), updatedAt: at("2026-12-01T00:00:00.000Z") },
      ],
    });
    const payload = buildCommissionDashboard(dataset, { userId: "v1", role: "visitor" }, { period: "2026-12" });
    expect(payload.shopTargets.map(row => row.target.ownerId).sort()).toEqual(["c1", "c2"]);
  });
});
