// Free-goods / promotion engine — pure & deterministic (unit-tested).
// Frontend uses it for previews; the server re-derives gift values at submit.
import type { Promotion, Product } from "./types";

export interface PromoCartLine { productId: string; category: string; brand: string; qty: number; unitPrice: number }
export type PromoSkipReason = "inactive" | "not_started" | "expired" | "below_threshold" | "conflict_gift" | "conflict_qty";

export interface AppliedPromotion {
  promotion: Promotion;
  giftProductId: string;
  giftQty: number;
  times: number;
  consumedQty: number;          // trigger units consumed at this priority level
  totalGiftValue: number;
}
export interface PromoHint { promotion: Promotion; remainingUnits?: number; remainingValue?: number }
export interface PromoSkipped { promotion: Promotion; reason: PromoSkipReason }
export interface PromoEvaluation {
  applied: AppliedPromotion[];
  hints: PromoHint[];
  skipped: PromoSkipped[];
  totalGiftQty: number;
  totalGiftValue: number;
}

const withinWindow = (p: Promotion, now: Date): "ok" | "not_started" | "expired" => {
  if (p.startsAt && now < new Date(p.startsAt)) return "not_started";
  if (p.endsAt && now > new Date(p.endsAt)) return "expired";
  return "ok";
};

export function evaluatePromotions(
  lines: PromoCartLine[],
  promos: Promotion[],
  productById: Map<string, Pick<Product, "id" | "price">>,
  now: Date = new Date(),
): PromoEvaluation {
  const applied: AppliedPromotion[] = [];
  const hints: PromoHint[] = [];
  const skipped: PromoSkipped[] = [];

  // Higher priority wins; stable tie-break by id for determinism
  const ordered = [...promos].sort((a, b) => (b.priority - a.priority) || a.id.localeCompare(b.id));
  // quantity pool each line offers; consumed as promotions trigger in priority order
  const remaining = new Map<string, number>(lines.map(l => [l.productId, l.qty]));
  const grantedGifts = new Set<string>(); // gift product already granted by a higher-priority promo

  const lineValue = (l: PromoCartLine) => l.qty * l.unitPrice;

  for (const p of ordered) {
    if (!p.active) { skipped.push({ promotion: p, reason: "inactive" }); continue; }
    const w = withinWindow(p, now);
    if (w !== "ok") { skipped.push({ promotion: p, reason: w }); continue; }

    let triggerQty = 0;
    let eligibleValue = 0;
    let consumedIds: string[] = [];

    if (p.kind === "buy_x_get_y" && p.productId) {
      const pool = remaining.get(p.productId) ?? 0;
      triggerQty = pool;
    } else if (p.kind === "brand_gift" && p.brand) {
      const ids = lines.filter(l => l.brand === p.brand).map(l => l.productId);
      triggerQty = ids.reduce((s, id) => s + (remaining.get(id) ?? 0), 0);
      consumedIds = ids;
    } else if (p.kind === "category_gift" && p.category) {
      const ids = lines.filter(l => l.category === p.category).map(l => l.productId);
      triggerQty = ids.reduce((s, id) => s + (remaining.get(id) ?? 0), 0);
      consumedIds = ids;
    } else if (p.kind === "buy_value_get_gift" && p.category) {
      eligibleValue = lines.filter(l => l.category === p.category).reduce((s, l) => s + lineValue(l), 0);
      triggerQty = Math.floor(eligibleValue); // value-as-units is awkward; treat separately below
    }

    // Determine grant
    let times = 0;
    let need = 0;
    if (p.kind === "buy_value_get_gift") {
      need = p.minValue ?? 0;
      times = eligibleValue >= need && need > 0 ? 1 : 0;
    } else {
      need = p.buyQty ?? 0;
      times = need > 0 ? Math.floor(triggerQty / need) : 0;
    }

    if (times <= 0) {
      const remainingUnits = p.kind === "buy_value_get_gift" ? undefined : Math.max(0, need - triggerQty);
      const remainingValue = p.kind === "buy_value_get_gift" ? Math.max(0, need - eligibleValue) : undefined;
      if (remainingUnits === 0 || remainingValue === 0) times = 1; // edge: epsilon
      else { hints.push({ promotion: p, remainingUnits, remainingValue }); continue; }
    }

    // Conflict rules: same gift already granted by higher priority → skip.
    if (grantedGifts.has(p.giftProductId)) { skipped.push({ promotion: p, reason: "conflict_gift" }); continue; }

    // Consume quantity pool (value-based rules don't consume units)
    if (p.kind !== "buy_value_get_gift") {
      let toConsume = times * need;
      if (p.kind === "buy_x_get_y" && p.productId) {
        const pool = remaining.get(p.productId) ?? 0;
        const take = Math.min(pool, toConsume);
        remaining.set(p.productId, pool - take);
        consumedIds = [p.productId];
        toConsume = take;
      } else {
        // brand/category: consume proportionally by remaining pools in priority of line order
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
    const giftProduct = productById.get(p.giftProductId);
    const giftQty = times * p.giftQty;
    applied.push({
      promotion: p, giftProductId: p.giftProductId, giftQty, times,
      consumedQty: p.kind === "buy_value_get_gift" ? 0 : times * need,
      totalGiftValue: giftQty * (giftProduct?.price ?? 0),
    });
  }

  const totalGiftQty = applied.reduce((s, a) => s + a.giftQty, 0);
  const totalGiftValue = applied.reduce((s, a) => s + a.totalGiftValue, 0);
  return { applied, hints, skipped, totalGiftQty, totalGiftValue };
}
