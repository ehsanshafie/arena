// Free-goods / promotion engine — pure & deterministic (unit-tested).
// The frontend uses it for previews; the server re-runs it at submit to validate claimed gifts.
//
// Deterministic evaluation model (documented in docs/API.md):
//  1. Promotions are evaluated in `priority` order (desc), ties broken by `id` (asc).
//  2. Quantity triggers draw from a per-product pool; each trigger consumes units from that pool
//     (an order quantity is never double-counted across promotions).
//  3. Value triggers use Σ qty × unitPrice (pre-discount, catalog price at the server).
//  4. Tiered thresholds (`tiers`): quantity kinds pick the DEEPEST qualified quantity tier;
//     buy_value_get_gift picks the deepest qualified VALUE tier. Tiers grant a single gift block —
//     they are alternatives, never additive with each other.
//  5. Non-tiered buy_x_get_y grants floor(eligibleQty / buyQty) blocks of giftQty.
//  6. Each gift PRODUCT is granted at most once per order (conflict_gift from the lower-priority promo).
//  7. `stackable: false` promo, once applied, blocks every later promo (reason stacking_blocked).
//  8. Expired / not-yet-active / inactive promos are skipped with an explicit reason — never silently ignored.
import type { Promotion, PromotionTier, Product } from "./types";

export interface PromoCartLine { productId: string; category: string; brand: string; qty: number; unitPrice: number }
export type PromoSkipReason = "inactive" | "not_started" | "expired" | "conflict_gift" | "stacking_blocked" | "usage_limit" | "customer_limit" | "out_of_scope";

export interface AppliedPromotion {
  promotion: Promotion;
  giftProductId: string;
  giftQty: number;
  times: number;
  consumedQty: number;          // trigger units consumed at this priority level
  totalGiftValue: number;
  explanation: string;          // human-readable, Persian — why it applied
}
export interface PromoHint { promotion: Promotion; remainingUnits?: number; remainingValue?: number; explanation: string }
/** evaluation context — who is buying, where, and how often this campaign already granted */
export interface PromoContext {
  customerId?: string | null;
  territoryId?: string | null;
  visitorId?: string | null;
  /** total grants per promotionId across all orders */
  usageByPromotionId?: Map<string, number>;
  /** grants per promotionId for THIS customer only */
  customerUsageByPromotionId?: Map<string, number>;
}
export interface PromoSkipped { promotion: Promotion; reason: PromoSkipReason; explanation: string }
export interface PromoEvaluation {
  applied: AppliedPromotion[];
  hints: PromoHint[];
  skipped: PromoSkipped[];
  totalGiftQty: number;
  totalGiftValue: number;
}

const withinWindow = (p: Promotion, now: Date): "ok" | "not_started" | "expired" => {
  if (p.startsAt && now.getTime() < Date.parse(p.startsAt)) return "not_started";
  if (p.endsAt && now.getTime() > Date.parse(p.endsAt)) return "expired";
  return "ok";
};

const deepestQtyTier = (tiers: PromotionTier[] | null | undefined, eligibleQty: number): PromotionTier | null => {
  if (!tiers?.length) return null;
  let best: PromotionTier | null = null;
  for (const t of tiers) {
    const need = t.minQty ?? 0;
    if (need > 0 && eligibleQty >= need && (!best || (t.minQty ?? 0) > (best.minQty ?? 0))) best = t;
  }
  return best;
};
const deepestValueTier = (tiers: PromotionTier[] | null | undefined, eligibleValue: number): PromotionTier | null => {
  if (!tiers?.length) return null;
  let best: PromotionTier | null = null;
  for (const t of tiers) {
    const need = t.minValue ?? 0;
    if (need > 0 && eligibleValue >= need && (!best || (t.minValue ?? 0) > (best.minValue ?? 0))) best = t;
  }
  return best;
};

const inactiveReason = (r: Exclude<PromoSkipReason, "conflict_gift" | "stacking_blocked">): string =>
  r === "inactive" ? "پروموشن غیرفعال است" : r === "not_started" ? "پروموشن هنوز شروع نشده" : "پروموشن منقضی شده";

export function evaluatePromotions(
  lines: PromoCartLine[],
  promos: Promotion[],
  productById: Map<string, Pick<Product, "id" | "price">>,
  now: Date = new Date(),
  context?: PromoContext,
): PromoEvaluation {
  const applied: AppliedPromotion[] = [];
  const hints: PromoHint[] = [];
  const skipped: PromoSkipped[] = [];

  const ordered = [...promos].sort((a, b) => (b.priority - a.priority) || a.id.localeCompare(b.id));
  const remaining = new Map<string, number>(lines.map(l => [l.productId, l.qty]));
  const grantedGifts = new Set<string>();
  let stackingBlocker: Promotion | null = null;

  const lineValue = (l: PromoCartLine) => Math.round(l.qty * l.unitPrice);

  for (const p of ordered) {
    if (!p.active) { skipped.push({ promotion: p, reason: "inactive", explanation: inactiveReason("inactive") }); continue; }
    const w = withinWindow(p, now);
    if (w !== "ok") { skipped.push({ promotion: p, reason: w, explanation: inactiveReason(w) }); continue; }
    if (stackingBlocker) {
      skipped.push({ promotion: p, reason: "stacking_blocked", explanation: `با اعمال «${stackingBlocker.name}» قابل تجمیع نیست` });
      continue;
    }
    // ── Scope & campaign limits ──
    if (p.customerIds?.length && (!context?.customerId || !p.customerIds.includes(context.customerId))) {
      skipped.push({ promotion: p, reason: "out_of_scope", explanation: "این کمپین به مشتریان مشخصی محدود است" });
      continue;
    }
    if (p.territoryIds?.length && (!context?.territoryId || !p.territoryIds.includes(context.territoryId))) {
      skipped.push({ promotion: p, reason: "out_of_scope", explanation: "این کمپین به قلمروهای مشخصی محدود است" });
      continue;
    }
    if (p.visitorIds?.length && (!context?.visitorId || !p.visitorIds.includes(context.visitorId))) {
      skipped.push({ promotion: p, reason: "out_of_scope", explanation: "این کمپین به ویزیتورهای مشخصی محدود است" });
      continue;
    }
    if (p.usageLimitTotal != null && (context?.usageByPromotionId?.get(p.id) ?? 0) >= p.usageLimitTotal) {
      skipped.push({ promotion: p, reason: "usage_limit", explanation: "سقف تعداد اعطای کمپین تکمیل شده است" });
      continue;
    }
    if (p.usageLimitPerCustomer != null && (context?.customerUsageByPromotionId?.get(p.id) ?? 0) >= p.usageLimitPerCustomer) {
      skipped.push({ promotion: p, reason: "customer_limit", explanation: "سقف اعطای این کمپین برای این مشتری تکمیل شده است" });
      continue;
    }

    // ── Trigger eligibility ──
    let triggerQty = 0;   // units available in the consumed pool
    let eligibleValue = 0; // Σ qty×unitPrice across eligible lines (pre-discount)
    let consumedIds: string[] = [];

    if (p.kind === "buy_x_get_y" && p.productId) {
      triggerQty = remaining.get(p.productId) ?? 0;
      consumedIds = [p.productId];
    } else if (p.kind === "brand_gift" && p.brand) {
      consumedIds = lines.filter(l => l.brand === p.brand).map(l => l.productId);
      triggerQty = consumedIds.reduce((s, id) => s + (remaining.get(id) ?? 0), 0);
    } else if (p.kind === "category_gift" && p.category) {
      consumedIds = lines.filter(l => l.category === p.category).map(l => l.productId);
      triggerQty = consumedIds.reduce((s, id) => s + (remaining.get(id) ?? 0), 0);
    } else if (p.kind === "buy_value_get_gift") {
      eligibleValue = p.category
        ? lines.filter(l => l.category === p.category).reduce((s, l) => s + lineValue(l), 0)
        : lines.reduce((s, l) => s + lineValue(l), 0);
    } else {
      skipped.push({ promotion: p, reason: "inactive", explanation: "پیکربندی پروموشن نامعتبر است (نوع/شرط محرک تعریف نشده)" });
      continue;
    }

    // ── Grant decision (tiers first) ──
    let times = 0;
    let grantQty = 0;
    let need = 0; // units to consume per grant (0 for value-based)
    let tierGiftQty: number | null = null;
    const isValue = p.kind === "buy_value_get_gift";
    if (isValue) {
      const tier = deepestValueTier(p.tiers, eligibleValue);
      if (tier) { times = 1; tierGiftQty = tier.giftQty; }
      else if (!p.tiers?.length && (p.minValue ?? 0) > 0 && eligibleValue >= (p.minValue ?? 0)) { times = 1; tierGiftQty = p.giftQty; }
    } else {
      const tier = deepestQtyTier(p.tiers, triggerQty);
      if (tier) { times = 1; need = tier.minQty ?? 0; tierGiftQty = tier.giftQty; }
      else if (!p.tiers?.length) {
        need = p.buyQty ?? 0;
        if (need > 0) times = Math.floor(triggerQty / need);
      }
    }

    if (times <= 0) {
      let remainingUnits: number | undefined;
      let remainingValue: number | undefined;
      if (isValue) {
        // smallest unsatisfied value threshold
        const needs = p.tiers?.length
          ? p.tiers.map(t => t.minValue ?? Infinity).filter(v => Number.isFinite(v) && v > eligibleValue)
          : [Math.max(0, p.minValue ?? 0)];
        const next = needs.length ? Math.min(...needs) : undefined;
        remainingValue = next != null && next > eligibleValue ? Math.round(next - eligibleValue) : undefined;
      } else {
        const needs = p.tiers?.length
          ? p.tiers.map(t => t.minQty ?? Infinity).filter(v => Number.isFinite(v) && v > triggerQty)
          : [Math.max(0, (p.buyQty ?? 0) - triggerQty) + triggerQty * 0]; // plain threshold
        const next = p.tiers?.length
          ? (needs.length ? Math.min(...needs) : undefined)
          : (p.buyQty ?? 0);
        remainingUnits = next != null && next > triggerQty ? Math.round(next - triggerQty) : undefined;
      }
      const parts: string[] = [];
      if (remainingUnits != null && remainingUnits > 0) parts.push(`${remainingUnits} عدد تا هدیه فاصله دارید`);
      if (remainingValue != null && remainingValue > 0) parts.push(`${remainingValue} ریال تا هدیه فاصله دارید`);
      hints.push({ promotion: p, remainingUnits, remainingValue, explanation: parts.join(" — ") || "به شرط لازم نرسیده‌اید" });
      continue;
    }

    // ── Gift conflict (same gift product already granted by a higher-priority promo) ──
    if (grantedGifts.has(p.giftProductId)) {
      skipped.push({ promotion: p, reason: "conflict_gift", explanation: "کالای هدیه این پروموشن قبلاً توسط پروموشن اولویت‌دارتر اعطا شده" });
      continue;
    }

    // ── Consume the quantity pool ──
    if (!isValue) {
      let toConsume = times * need;
      if (p.kind === "buy_x_get_y" && p.productId) {
        const pool = remaining.get(p.productId) ?? 0;
        const take = Math.min(pool, toConsume);
        remaining.set(p.productId, pool - take);
        toConsume = take;
      } else {
        for (const id of consumedIds) {
          if (toConsume <= 0) break;
          const pool = remaining.get(id) ?? 0;
          const take = Math.min(pool, toConsume);
          remaining.set(id, pool - take);
          toConsume -= take;
        }
      }
    }

    grantedGifts.add(p.giftProductId);
    if (p.stackable === false) stackingBlocker = p;
    grantQty = times * (tierGiftQty ?? p.giftQty);
    const giftProduct = productById.get(p.giftProductId);
    applied.push({
      promotion: p, giftProductId: p.giftProductId, giftQty: grantQty, times,
      consumedQty: isValue ? 0 : times * need,
      totalGiftValue: grantQty * (giftProduct?.price ?? 0),
      explanation: p.tiers?.length
        ? `آستانهٔ ردهٔ عمیق‌تر را پاس کرد — ${grantQty} عدد هدیه`
        : `شرط پروموشن برقرار شد (${times > 1 ? `${times} دوره` : "۱ دوره"}) — ${grantQty} عدد هدیه`,
    });
  }

  const totalGiftQty = applied.reduce((s, a) => s + a.giftQty, 0);
  const totalGiftValue = applied.reduce((s, a) => s + a.totalGiftValue, 0);
  return { applied, hints, skipped, totalGiftQty, totalGiftValue };
}
