// Authoritative monetary math — INTEGER Rials only, one rounding step per line.
// Frontend previews mirror this; the server always recomputes with catalog prices.
import type { Role } from "./types";

/** Maximum per-line discount a role may apply (percent). Server-enforced. */
export const DISCOUNT_LIMIT_PCT: Record<Role, number> = {
  general_manager: 100,
  sales_supervisor: 30,
  operations_manager: 0,
  visitor: 10,
};

export interface PricedLineInput {
  productId: string;
  qty: number;
  /** unit price in integer Rials — the server always overwrites this with the catalog price in the authoritative path */
  unitPrice: number;
  discountPct: number;
}
export interface OrderTotals {
  /** Σ qty × unitPrice before discount (integer Rials) */
  subtotal: number;
  /** Σ (qty × unitPrice × discountPct / 100), rounded per line (integer Rials) */
  discountTotal: number;
  /** payable amount (integer Rials) */
  total: number;
  lineTotals: number[];
}

const assertIntRials = (n: number, what: string) => {
  if (!Number.isFinite(n)) throw new Error(`${what} is not a finite number`);
};

/** Integer line total: round(qty × unitPrice × (100 − discountPct) / 100). Single rounding step. */
export function computeLineTotal(qty: number, unitPrice: number, discountPct: number): number {
  assertIntRials(qty, "qty"); assertIntRials(unitPrice, "unitPrice"); assertIntRials(discountPct, "discountPct");
  if (qty < 0 || unitPrice < 0) throw new Error("negative qty/price");
  if (discountPct < 0 || discountPct > 100) throw new Error("discountPct out of range");
  // qty*unitPrice*(100-discountPct) stays well below 2^53 for any realistic order
  return Math.round((qty * unitPrice * (100 - discountPct)) / 100);
}

export function computeLineDiscount(qty: number, unitPrice: number, discountPct: number): number {
  assertIntRials(qty, "qty"); assertIntRials(unitPrice, "unitPrice"); assertIntRials(discountPct, "discountPct");
  return Math.round((qty * unitPrice * discountPct) / 100);
}

export function computeOrderTotals(items: PricedLineInput[]): OrderTotals {
  if (items.length === 0) return { subtotal: 0, discountTotal: 0, total: 0, lineTotals: [] };
  const lineTotals = items.map(i => computeLineTotal(i.qty, i.unitPrice, i.discountPct));
  const subtotal = items.reduce((s, i) => s + Math.round(i.qty * i.unitPrice), 0);
  const discountTotal = items.reduce((s, i) => s + computeLineDiscount(i.qty, i.unitPrice, i.discountPct), 0);
  const total = lineTotals.reduce((s, n) => s + n, 0);
  return { subtotal, discountTotal, total, lineTotals };
}

export interface DiscountCheckResult { ok: boolean; maxPct: number; offending?: { productId: string; discountPct: number } }

/** Server-side discount permission gate. The UI hints, this ENFORCES. */
export function checkDiscountPermission(items: PricedLineInput[], role: Role): DiscountCheckResult {
  const maxPct = DISCOUNT_LIMIT_PCT[role] ?? 0;
  for (const i of items) {
    if (i.discountPct > maxPct) return { ok: false, maxPct, offending: { productId: i.productId, discountPct: i.discountPct } };
  }
  return { ok: true, maxPct };
}
