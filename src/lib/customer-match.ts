// ─── Customer identity matching: "is this shop already in our CRM?" ───
// Both the map and the customer profile ask the same question before creating anything:
// an old customer may already exist without a pin on the map, under a different spelling,
// with an extra phone number, or with a slightly mistyped shop name. This module is the
// single brain behind that decision — pure functions only, so API and UI agree exactly.
import { editDistance, normalizeName, toLatinDigits, tokenize } from "./catalog";

/** Normalise a phone number to `09xxxxxxxxx` for comparison (Persian/Arabic digits OK). */
export function normalizePhone(input: string): string {
  const digits = toLatinDigits(String(input ?? "")).replace(/[^\d+]/g, "");
  let value = digits.replace(/^\+/, "");
  if (value.startsWith("0098")) value = `0${value.slice(4)}`;
  else if (value.startsWith("98") && value.length === 12) value = `0${value.slice(2)}`;
  if (value.startsWith("9") && value.length === 10) value = `0${value}`;
  return value;
}

export const isValidPhone = (input: string): boolean => /^0\d{9,10}$/.test(normalizePhone(input));

/**
 * Split a free-text phone box into real numbers.
 *
 * People type «۰۹۱۳ ۱۲۳ ۴۵۶۷»، «0913-1234567، 03135550000» or «+98913… / 0313…».
 * Spaces inside one number must NOT split it, while two numbers separated only by a space
 * must still split — so each chunk is first tried whole, and only split further when the
 * whole chunk is not a valid number.
 */
export function parsePhones(input: string): { phones: string[]; invalid: string[] } {
  const phones: string[] = [];
  const invalid: string[] = [];
  const chunks = String(input ?? "").split(/[,،;\n/]+/).map(chunk => chunk.trim()).filter(Boolean);
  const accept = (raw: string) => {
    const phone = normalizePhone(raw);
    if (/^0\d{9,10}$/.test(phone)) { if (!phones.includes(phone)) phones.push(phone); }
    else invalid.push(raw.replace(/\s+/g, " ").trim());
  };
  for (const chunk of chunks) {
    if (isValidPhone(chunk) || /^0\d{9,10}$/.test(normalizePhone(chunk))) { accept(chunk); continue; }
    const pieces = chunk.split(/\s+/).filter(Boolean);
    if (pieces.length > 1) pieces.forEach(accept);
    else accept(chunk);
  }
  return { phones, invalid };
}

/** Reduce an address to comparable tokens (street names, numbers, city). */
const addressTokens = (address: string) =>
  tokenize(address).filter(token => token.length >= 2 && !["خیابان", "کوچه", "پلاک", "اصفهان", "استان"].includes(token));

export type MatchReason = "phone" | "name" | "address" | "nearby";

export interface CustomerMatchInput {
  id: string;
  name: string;
  phones: string[];
  address?: string;
  contactPerson?: string;
  lat?: number | null;
  lng?: number | null;
  category?: string;
  status?: string;
  assignedVisitorId?: string | null;
  totalPurchases?: number;
  outstandingBalance?: number;
  lastVisitAt?: string | null;
}

/** Alias kept for call sites that pass concrete customer types. */
export type CustomerCandidate = CustomerMatchInput;

export interface CustomerMatch<T extends CustomerCandidate = CustomerCandidate> {
  customer: T;
  score: number;
  reasons: MatchReason[];
  /** ready-to-render Persian explanation of *why* this row is suggested */
  why: string;
}

export interface MatchQuery {
  name?: string;
  phones?: string[];
  address?: string;
  /** a pin dropped on the map — used to find the same shop at the same place */
  lat?: number | null;
  lng?: number | null;
  /** ignore this customer id (when editing an existing profile) */
  excludeId?: string;
}

const NEARBY_METERS = 120;

/** Metres between two coordinates (haversine, small distances). */
function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Persian digits for human-readable reasons. */
const fa = (value: string | number) => String(value).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

/**
 * Rank existing customers against what someone is about to type/create.
 *
 * Scoring is deliberately weighted so the strongest evidence wins:
 *   phone (specific, hard to fake) > shop name > street/address > same pin on the map.
 * A match is *only* a suggestion — the caller decides whether to attach the new
 * location/phones to the existing record or to create a brand-new customer.
 */
export function matchCustomers<T extends CustomerCandidate>(query: MatchQuery, customers: T[], limit = 6): CustomerMatch<T>[] {
  const rawName = normalizeName(query.name ?? "");
  const nameTokens = tokenize(query.name ?? "");
  const phones = (query.phones ?? []).map(normalizePhone).filter(Boolean);
  const addrTokens = addressTokens(query.address ?? "");
  const hasPin = query.lat != null && query.lng != null;

  const results: CustomerMatch<T>[] = [];
  for (const customer of customers) {
    if (query.excludeId && customer.id === query.excludeId) continue;
    const reasons: MatchReason[] = [];
    const notes: string[] = [];
    let score = 0;

    // ── phones ──
    const sharedPhones = (customer.phones ?? []).map(normalizePhone).filter(phone => phone && phones.includes(phone));
    if (sharedPhones.length) {
      score += 1;
      reasons.push("phone");
      notes.push(`شمارهٔ تماس مشترک: ${sharedPhones.map(p => fa(p)).join("، ")}`);
    }

    // ── shop name ──
    const customerNorm = normalizeName(customer.name);
    if (rawName && customerNorm) {
      if (customerNorm === rawName) {
        score += 0.62; reasons.push("name"); notes.push("نام فروشگاه یکسان است");
      } else if (customerNorm.startsWith(rawName) || rawName.startsWith(customerNorm)) {
        score += 0.42; reasons.push("name"); notes.push("نام فروشگاه با همان عبارت شروع می‌شود");
      } else {
        const customerTokens = tokenize(customer.name);
        const hits = nameTokens.filter(token => token.length >= 2 && customerTokens.some(other => other === token || (token.length >= 4 && other.startsWith(token))));
        if (hits.length) {
          score += Math.min(0.38, 0.2 + hits.length * 0.06);
          reasons.push("name");
          notes.push(`کلمات مشترک در نام: ${hits.slice(0, 3).join("، ")}`);
        } else if (rawName.length >= 5 && customerNorm.length >= 5) {
          const allowed = Math.max(1, Math.floor(Math.max(rawName.length, customerNorm.length) / 5));
          const distance = editDistance(rawName, customerNorm);
          if (distance <= allowed) {
            score += 0.34; reasons.push("name"); notes.push("نام شبیه ثبت‌شده است (احتمال اشتباه تایپی)");
          }
        }
      }
    }

    // ── address ──
    if (addrTokens.length) {
      const customerAddress = addressTokens(customer.address ?? "");
      const shared = addrTokens.filter(token => customerAddress.includes(token));
      if (shared.length >= 1 && shared.length >= Math.ceil(addrTokens.length / 2)) {
        score += Math.min(0.24, 0.12 + shared.length * 0.04);
        reasons.push("address");
        notes.push(`نشانی نزدیک: ${shared.slice(0, 2).join("، ")}`);
      }
    }

    // ── same place on the map ──
    if (hasPin && customer.lat != null && customer.lng != null) {
      const meters = distanceMeters(query.lat!, query.lng!, customer.lat, customer.lng);
      if (meters <= NEARBY_METERS) {
        score += meters < 25 ? 0.3 : 0.18;
        reasons.push("nearby");
        notes.push(meters < 25 ? "همین نقطه روی نقشه ثبت شده است" : `در فاصلهٔ ${fa(Math.round(meters))} متری ثبت شده است`);
      }
    }

    if (score < 0.3 || reasons.length === 0) continue;
    results.push({ customer, score: Math.min(1, Number(score.toFixed(2))), reasons, why: notes.join(" · ") });
  }

  // Strongest evidence first; ties broken by who actually buys from us.
  results.sort((a, b) =>
    b.score - a.score
    || (b.customer.totalPurchases ?? 0) - (a.customer.totalPurchases ?? 0)
    || a.customer.name.localeCompare(b.customer.name, "fa"));
  return results.slice(0, limit);
}

/** True when the top match is strong enough that creating a duplicate would be a mistake. */
export function isStrongCustomerMatch(matches: CustomerMatch[]): boolean {
  const top = matches[0];
  if (!top) return false;
  return top.score >= 0.62 || top.reasons.includes("phone");
}

/** Phones the customer does not have yet (for the "add these numbers" affordance). */
export function newPhonesFor(customer: Pick<CustomerMatchInput, "phones">, phones: string[]): string[] {
  const existing = new Set((customer.phones ?? []).map(normalizePhone));
  return phones.map(normalizePhone).filter(phone => isValidPhone(phone) && !existing.has(phone));
}

/** Reasons translated for a compact badge in lists. */
export const MATCH_REASON_LABELS: Record<MatchReason, string> = {
  phone: "شمارهٔ تماس",
  name: "نام فروشگاه",
  address: "نشانی",
  nearby: "موقعیت روی نقشه",
};
