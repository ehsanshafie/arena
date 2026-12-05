// ─── Seeded compensation policy (demo only) ───
// A realistic, deliberately *uneven* commission policy so the demo actually shows the
// feature: cable is graded 0 (counts for the target, earns nothing), one brand carries a
// growth campaign, one strategic SKU is product-graded 0 even though its brand pays.
// Everything here is admin-editable from Settings → پورسانت و تارگت.
import type { CommissionGrade, Customer, SalesTarget, User, VisitorCompensation } from "@/lib/types";
import { confirmedPeriodOf, currentPeriodKey, customersOfVisitor, shiftPeriod } from "@/lib/commissions";
import { CONFIRMED_SALE_STATUSES } from "@/lib/order-workflow";
import type { Order } from "@/lib/types";

const stamp = (now: Date) => now.toISOString();

export function seedCommissionGrades(now: Date): CommissionGrade[] {
  const at = stamp(now);
  const grade = (
    id: string, scope: CommissionGrade["scope"], target: string, ratePct: number,
    note: string, priority = 10, visitorIds: string[] = [],
  ): CommissionGrade => ({
    id, scope, target, ratePct, note, priority, visitorIds,
    startsAt: null, endsAt: null, active: true, createdAt: at, updatedAt: at, demo: true,
  });

  return [
    // ── category-wide policy ──
    grade("cg-cable-zero", "category", "سیم و کابل", 0,
      "سیاست فروش: سیم و کابل کالای راهبردی است؛ در تارگت حساب می‌شود ولی پورسانت ندارد.", 50),
    grade("cg-lighting", "category", "روشنایی", 4, "دستهٔ روشنایی — گرید متوسط", 20),
    grade("cg-elevator", "category", "آسانسور و پروژه‌ای", 9,
      "پروژه‌های آسانسور — گرید بالا (فروش عمده و قرارداد پروژه‌ای).", 25),
    grade("cg-lock", "category", "قفل برقی", 6, "قفل برقی — گرید متوسط/بالا", 15),
    grade("cg-cable-accessory", "category", "لوله و حفاظ", 2, "لوله و حفاظ — گرید پایه", 10),
    grade("cg-intercom", "category", "آیفون تصویری", 8, "دستهٔ آیفون تصویری — گرید بالا (حاشیهٔ سود مناسب)", 20),
    grade("cg-accessory", "category", "کلید و پریز", 3, "کلید و پریز — گرید پایه", 10),
    grade("cg-fan", "category", "فن و تهویه", 5, "فن و تهویه — گرید متوسط", 10),
    grade("cg-safety", "category", "محافظ و حفاظت", 6, "محافظ و حفاظت — گرید متوسط/بالا", 10),

    // ── brand overrides (more specific than the category, so they win) ──
    grade("cg-brand-sohilik", "brand", "پارس‌سهیلیک", 7,
      "کمپین رشد برند پارس‌سهیلیک تا پایان فصل — یک درصد بالاتر از دسته.", 30),
    grade("cg-brand-simand", "brand", "سیمند", 1,
      "برند سیمند استثنای سیاست سیم و کابل است: ۱٪ تشویقی.", 40),
    grade("cg-brand-legrand", "brand", "لگراند", 5, "لگراند — گرید بالاتر از دستهٔ کلید و پریز", 30),

    // ── product override (most specific of all) ──
    grade("cg-product-led-line", "product", "prod-12", 0,
      "چراغ خطی LED 40 وات: کالای پروژه‌ای با حاشیهٔ کم — پورسانت صفر، ولی در تارگت محاسبه می‌شود.", 60),
  ];
}

export function seedVisitorCompensation(visitors: User[], targets?: SalesTarget[]): VisitorCompensation[] {
  const at = new Date().toISOString();
  const targetOf = (visitorId: string) => targets?.find(target => target.ownerType === "visitor" && target.ownerId === visitorId)?.amount ?? null;
  return visitors.map((visitor, index) => ({
    visitorId: visitor.id,
    // base rate for anything that matches no grade — deliberately different per person
    baseRatePct: index % 4 === 0 ? 1.5 : index % 4 === 1 ? 2 : index % 4 === 2 ? 2.5 : 3,
    // the standing fallback target: if a month has no explicit target, this one applies
    monthlyTargetAmount: targetOf(visitor.id),
    bonusTiers: [
      { minAchievedPct: 100, bonusAmount: 30_000_000, label: "پاداش تحقق ۱۰۰٪ تارگت ماه" },
      { minAchievedPct: 120, bonusAmount: 60_000_000, label: "پاداش تحقق ۱۲۰٪ تارگت ماه" },
      { minAchievedPct: 150, bonusAmount: 100_000_000, label: "پاداش تحقق ۱۵۰٪ تارگت ماه" },
    ],
    active: true,
    note: "",
    updatedAt: at,
  }));
}

/** Confirmed sales of one customer inside one `YYYY-MM` period. */
const customerPeriodSales = (orders: Order[], customerId: string, periodKey: string) =>
  orders
    .filter(order => order.customerId === customerId && CONFIRMED_SALE_STATUSES.includes(order.status) && confirmedPeriodOf(order) === periodKey)
    .reduce((sum, order) => sum + order.total, 0);

/**
 * Targets are derived from *actual* seeded sales so the demo progress bars are believable:
 * visitor targets ≈ their real monthly run-rate (±10–20%), shop targets ≈ their purchases.
 * Two visitors intentionally have no target, to show the "unassigned" state.
 */
export function seedSalesTargets(
  now: Date, visitors: User[], customers: Customer[], orders: Order[],
): SalesTarget[] {
  const at = stamp(now);
  const period = currentPeriodKey(now);
  const previous = shiftPeriod(period, -1);
  const targets: SalesTarget[] = [];
  const push = (target: Omit<SalesTarget, "createdAt" | "updatedAt" | "note"> & { note?: string }) => {
    targets.push({ note: "", createdAt: at, updatedAt: at, ...target });
  };

  visitors.forEach((visitor, index) => {
    if (index === 4 || index === 9) return; // two visitors without an assigned target
    const monthSales = orders
      .filter(order => order.visitorId === visitor.id && CONFIRMED_SALE_STATUSES.includes(order.status) && confirmedPeriodOf(order) === period)
      .reduce((sum, order) => sum + order.total, 0);
    const factor = [1.1, 0.9, 1.2, 0.85, 1.05, 1.15, 0.95, 1.25, 1.0, 0.8, 1.1, 1.15][index % 12];
    const amount = Math.max(50_000_000, Math.round((monthSales * factor) / 10_000_000) * 10_000_000);
    push({
      id: `tgt-vis-${visitor.id.replace("user-vis-", "")}`,
      ownerType: "visitor", ownerId: visitor.id, periodType: "month", periodKey: period,
      amount, qty: null, visitTarget: 120,
      createdBy: "user-gm-01",
      note: index === 0 ? "تارگت رشد ۱۵٪ نسبت به ماه قبل" : "",
    });
  });

  // Previous month's targets: same visitors, derived from that month's actual run-rate.
  // They exist so the admin can copy them forward with one click.
  visitors.forEach((visitor, index) => {
    if (index === 4 || index === 9) return;
    const monthSales = orders
      .filter(order => order.visitorId === visitor.id && CONFIRMED_SALE_STATUSES.includes(order.status) && confirmedPeriodOf(order) === previous)
      .reduce((sum, order) => sum + order.total, 0);
    if (monthSales <= 0) return;
    const factor = [1.05, 0.95, 1.1, 0.9, 1.0, 1.15, 0.9, 1.1, 1.0, 0.85, 1.05, 1.1][index % 12];
    push({
      id: `tgt-vis-${visitor.id.replace("user-vis-", "")}-${previous}`,
      ownerType: "visitor", ownerId: visitor.id, periodType: "month", periodKey: previous,
      amount: Math.max(50_000_000, Math.round((monthSales * factor) / 10_000_000) * 10_000_000),
      qty: null, visitTarget: 110,
      createdBy: "user-gm-01",
      note: "",
    });
  });

  // Shop targets: for the busiest customers of each visitor, pegged slightly above their
  // current-month purchases so the progress bars read like a live plan (not a finished one).
  visitors.forEach((visitor, index) => {
    const shops = customersOfVisitor({ customers } as never, visitor.id)
      .map(customer => ({ customer, sales: customerPeriodSales(orders, customer.id, period) }))
      .filter(entry => entry.sales > 0)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 3);
    shops.forEach((entry, shopIndex) => {
      const factor = [1.18, 1.06, 1.32][shopIndex % 3];
      push({
        id: `tgt-cus-${entry.customer.id.replace("cust-", "")}-${period}`,
        ownerType: "customer", ownerId: entry.customer.id, periodType: "month", periodKey: period,
        amount: Math.max(10_000_000, Math.round((entry.sales * factor) / 5_000_000) * 5_000_000),
        qty: null, visitTarget: index % 3 === 0 ? 4 : null,
        createdBy: "user-gm-01",
        note: shopIndex === 0 ? "مشتری کلیدی — پیگیری هفتگی" : "",
      });
    });
  });

  return targets;
}
