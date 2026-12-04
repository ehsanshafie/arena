// ─── Market catalog: normalization, fuzzy matching, dedupe and aggregation ───
// Pure functions only (no React, no fetch) so both the API and the UI can use them,
// and so they stay unit-testable. This is the anti-duplication brain of the catalog:
// a visitor typing «پارس سهیلیک», «پارس‌سهیلیک» or «Pars Sohilik» must land on ONE brand.
import type { CatalogEntity, CatalogKind, Customer, CustomerMarketLine } from "./types";

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/g;
const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

/** Persian digits → Latin digits. */
export function toLatinDigits(input: string): string {
  return input.replace(ARABIC_INDIC, ch => String(ch.charCodeAt(0) - (ch >= "\u06F0" ? 0x06f0 : 0x0660)));
}

/**
 * Comparison key for catalog names. Deliberately aggressive:
 *  - Persian/Arabic letter unification (ي→ی، ك→ک، ة→ه، أإآ→ا)
 *  - ZWNJ, tatweel, diacritics and all whitespace/punctuation removed
 *  - digits converted to Latin
 *  - Latin input lower-cased
 * so «پارس‌سهیلیک», «پارس سهیلیک» and «پارس-سهیلیک» share a key.
 */
export function normalizeName(input: string): string {
  return toLatinDigits(String(input ?? ""))
    .replace(DIACRITICS, "")
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ی")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const SEPARATORS = /[\s\u200c\-_.,،؛;:()/\\«»"'#*+]+/g;

/** Word tokens used for fuzzy suggestion; keeps digits so «لامپ 10 وات» ≠ «لامپ 9 وات». */
export function tokenize(input: string): string[] {
  return toLatinDigits(String(input ?? ""))
    .replace(DIACRITICS, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .toLowerCase()
    .split(SEPARATORS)
    .map(token => token.trim())
    .filter(Boolean);
}

/** Optimal-string-alignment distance — small, dependency-free, good for Persian names. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(row[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, prev[j - 2] + 1);
      row[j] = value;
    }
    prev = row;
  }
  return prev[b.length];
}

export interface CatalogInput {
  kind: CatalogKind;
  name: string;
  category?: string | null;
  brand?: string | null;
  unit?: string | null;
  owner?: string | null;
  aliases?: string[];
}

export interface CatalogMatch {
  entity: CatalogEntity;
  /** 0..1 — 1 means "same normalized name" */
  score: number;
  reason: "exact" | "alias" | "prefix" | "tokens" | "typo";
}

/**
 * Rank catalog entities for a free-text query — the "don't type it twice" engine.
 * Exact and alias hits come first, then prefix, then token overlap, then near-miss typos.
 * A two-letter query still matches by prefix so the visitor sees something immediately.
 */
export function matchCatalog(query: string, entities: CatalogEntity[], options: { kind?: CatalogKind; limit?: number } = {}): CatalogMatch[] {
  const raw = normalizeName(query);
  if (!raw) return [];
  const tokens = tokenize(query);
  const pool = options.kind ? entities.filter(entity => entity.kind === options.kind) : entities;
  const matches: CatalogMatch[] = [];

  for (const entity of pool) {
    const candidates = [entity.norm, ...entity.aliases.map(normalizeName)];
    let best: CatalogMatch | null = null;
    for (const norm of candidates) {
      if (!norm) continue;
      if (norm === raw) { best = { entity, score: 1, reason: "exact" }; break; }
      if (norm.startsWith(raw) || (raw.length >= 3 && raw.startsWith(norm))) {
        const score = 0.72 + Math.min(0.24, (Math.min(norm.length, raw.length) / Math.max(norm.length, raw.length)) * 0.24);
        if (!best || score > best.score) best = { entity, score, reason: "prefix" };
        continue;
      }
      // token overlap: «لامپ حبابی ۱۰ وات» vs «لامپ LED حبابی ۱۰ وات»
      const entityTokens = tokenize(entity.name);
      if (tokens.length && entityTokens.length) {
        const hits = tokens.filter(token => entityTokens.some(candidateToken => candidateToken === token || (token.length >= 3 && candidateToken.startsWith(token)))).length;
        if (hits > 0) {
          const score = 0.45 + 0.4 * (hits / Math.max(tokens.length, entityTokens.length));
          if (score > 0.5 && (!best || score > best.score)) best = { entity, score, reason: "tokens" };
        }
      }
      // typo tolerance — only for reasonably long names, so short SKUs stay exact
      if (norm.length >= 5 && raw.length >= 4) {
        const distance = editDistance(norm, raw);
        const allowed = Math.max(1, Math.floor(Math.max(norm.length, raw.length) / 4));
        if (distance <= allowed) {
          const score = Math.max(0.4, 0.85 - distance * 0.1);
          if (!best || score > best.score) best = { entity, score, reason: "typo" };
        }
      }
    }
    if (best) matches.push(best);
  }

  return matches
    .sort((a, b) => b.score - a.score || b.entity.usageCount - a.entity.usageCount || a.entity.name.localeCompare(b.entity.name, "fa"))
    .slice(0, options.limit ?? 8);
}

/** Best single match with a confidence gate — used for "did they mean the existing one?" */
export function bestCatalogMatch(query: string, entities: CatalogEntity[], kind?: CatalogKind): CatalogMatch | null {
  const [first] = matchCatalog(query, entities, { kind, limit: 1 });
  return first && first.score >= 0.6 ? first : null;
}

/** True when the two names should be considered the same catalog entry. */
export function sameEntityName(a: string, b: string): boolean {
  return !!normalizeName(a) && normalizeName(a) === normalizeName(b);
}

const stamp = () => new Date().toISOString();
const slug = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 12) : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);

/**
 * Appends a catalog entity unless an equivalent one already exists.
 * Returns the existing entity (and records the new spelling as an alias) when it does —
 * so a visitor's variant spelling makes the catalog smarter instead of duplicated.
 */
export function ensureCatalogEntity(
  catalog: CatalogEntity[],
  input: CatalogInput,
  actor: string | null,
): { entity: CatalogEntity; created: boolean; mergedInto?: CatalogEntity } {
  const name = input.name.trim().replace(/\s+/g, " ");
  const norm = normalizeName(name);
  if (!norm) throw new Error("نام خالی است");

  const existing = catalog.find(entity => entity.kind === input.kind && (entity.norm === norm || entity.aliases.some(alias => normalizeName(alias) === norm)));
  if (existing) {
    if (name !== existing.name && !existing.aliases.includes(name)) existing.aliases = [...existing.aliases, name].slice(-8);
    return { entity: existing, created: false };
  }

  // Same normalized name but different kind is NOT a duplicate (a brand and a product may share a name)
  const entity: CatalogEntity = {
    id: `cat-${input.kind}-${slug()}`,
    kind: input.kind,
    name,
    norm,
    category: input.category?.trim() || null,
    brand: input.brand?.trim() || null,
    unit: input.unit?.trim() || null,
    owner: input.owner?.trim() || null,
    aliases: [],
    usageCount: 0,
    productId: null,
    source: "field",
    demo: true,
    createdBy: actor,
    createdAt: stamp(),
    updatedAt: stamp(),
  };
  catalog.push(entity);
  return { entity, created: true };
}

/** Increment popularity once per (customer, entity) — used for "most common in the market". */
export function bumpUsage(catalog: CatalogEntity[], ids: Array<string | null | undefined>): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const entity = catalog.find(candidate => candidate.id === id);
    if (entity) { entity.usageCount += 1; entity.updatedAt = stamp(); }
  }
}

// ─── Aggregation for the market report ───
export interface MarketBrandRow {
  brandId: string | null;
  name: string;
  category: string | null;
  shops: number;
  lines: number;
  monthlyQty: number;
  /** share of all shops (0..1) */
  penetration: number;
  territories: Record<string, number>;
  visitors: Record<string, number>;
  inOurPortfolio: boolean;
  productCount: number;
}

export interface MarketProductRow {
  productId: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  shops: number;
  monthlyQty: number;
  inOurPortfolio: boolean;
  territories: Record<string, number>;
}

export interface MarketReportInput {
  customers: Array<Pick<Customer, "id" | "name" | "territoryId" | "assignedVisitorId" | "marketLines">>;
  catalog: CatalogEntity[];
  territoryNames?: Record<string, string>;
  visitorNames?: Record<string, string>;
}

const tally = (bucket: Record<string, number>, key: string | null | undefined) => {
  if (!key) return bucket;
  bucket[key] = (bucket[key] ?? 0) + 1;
  return bucket;
};

/** Brands across the whole market, biased by how many shops carry each one. */
export function aggregateMarketBrands({ customers, catalog }: MarketReportInput): MarketBrandRow[] {
  const brandById = new Map(catalog.filter(entity => entity.kind === "brand").map(entity => [entity.id, entity]));
  const rows = new Map<string, MarketBrandRow & { shopIds: Set<string> }>();

  for (const customer of customers) {
    for (const line of customer.marketLines ?? []) {
      const key = line.brandId ?? `name:${normalizeName(line.brandName)}`;
      if (!normalizeName(line.brandName) && !line.brandId) continue;
      let row = rows.get(key);
      if (!row) {
        const entity = line.brandId ? brandById.get(line.brandId) : undefined;
        row = {
          brandId: line.brandId ?? null,
          name: entity?.name ?? line.brandName,
          category: entity?.category ?? null,
          shops: 0, lines: 0, monthlyQty: 0, penetration: 0,
          territories: {}, visitors: {},
          inOurPortfolio: catalog.some(entity2 => entity2.kind === "product" && entity2.brand === (entity?.name ?? line.brandName)),
          productCount: 0,
          shopIds: new Set<string>(),
        };
        rows.set(key, row);
      }
      row.lines += 1;
      row.monthlyQty += line.monthlyQty ?? 0;
      row.shopIds.add(customer.id);
      tally(row.territories, customer.territoryId);
      tally(row.visitors, customer.assignedVisitorId);
    }
  }

  const totalShops = new Set(customers.filter(customer => (customer.marketLines ?? []).length > 0).map(customer => customer.id)).size || 1;
  return [...rows.values()]
    .map(({ shopIds, ...row }) => ({ ...row, shops: shopIds.size, penetration: shopIds.size / totalShops }))
    .sort((a, b) => b.shops - a.shops || b.monthlyQty - a.monthlyQty || a.name.localeCompare(b.name, "fa"));
}

/** Products (incl. the variants a shop sells) across the market. */
export function aggregateMarketProducts({ customers, catalog }: MarketReportInput): MarketProductRow[] {
  const productById = new Map(catalog.filter(entity => entity.kind === "product").map(entity => [entity.id, entity]));
  const rows = new Map<string, MarketProductRow & { shopIds: Set<string> }>();

  for (const customer of customers) {
    for (const line of customer.marketLines ?? []) {
      const name = line.productName?.trim();
      if (!name) continue;
      const key = line.productId ?? `name:${normalizeName(name)}`;
      let row = rows.get(key);
      if (!row) {
        const entity = line.productId ? productById.get(line.productId) : undefined;
        row = {
          productId: line.productId ?? null,
          name: entity?.name ?? name,
          brand: entity?.brand ?? line.brandName ?? null,
          category: entity?.category ?? null,
          shops: 0, monthlyQty: 0,
          inOurPortfolio: !!(entity?.productId || (entity && catalog.some(candidate => candidate.kind === "product" && candidate.norm === entity.norm && candidate.source === "product"))),
          territories: {},
          shopIds: new Set<string>(),
        };
        rows.set(key, row);
      }
      row.monthlyQty += line.monthlyQty ?? 0;
      row.shopIds.add(customer.id);
      tally(row.territories, customer.territoryId);
    }
  }

  return [...rows.values()]
    .map(({ shopIds, ...row }) => ({ ...row, shops: shopIds.size }))
    .sort((a, b) => b.shops - a.shops || b.monthlyQty - a.monthlyQty || a.name.localeCompare(b.name, "fa"));
}

/** Territory leaderboard: for each territory, the top brands and how many shops were surveyed. */
export function marketByTerritory(input: MarketReportInput & { territoryNames: Record<string, string> }) {
  const { customers, territoryNames } = input;
  const brands = aggregateMarketBrands(input);
  const groups = new Map<string, { territoryId: string; name: string; shops: number; lines: number; topBrands: Array<{ name: string; shops: number }> }>();
  for (const customer of customers) {
    const id = customer.territoryId ?? "none";
    let group = groups.get(id);
    if (!group) {
      group = { territoryId: id, name: territoryNames[id] ?? "بدون قلمرو", shops: 0, lines: 0, topBrands: [] };
      groups.set(id, group);
    }
    if ((customer.marketLines ?? []).length) group.shops += 1;
    group.lines += customer.marketLines?.length ?? 0;
  }
  return [...groups.values()].map(group => ({
    ...group,
    topBrands: brands
      .filter(brand => (brand.territories[group.territoryId] ?? 0) > 0)
      .slice(0, 5)
      .map(brand => ({ name: brand.name, shops: brand.territories[group.territoryId] })),
  })).sort((a, b) => b.shops - a.shops);
}

/** Lines that are NOT in our product list — the "opportunity" list for the sales team. */
export function marketGaps({ customers, catalog }: MarketReportInput) {
  const products = aggregateMarketProducts({ customers, catalog });
  return products.filter(row => !row.inOurPortfolio).slice(0, 40);
}

/** One customer's basket, grouped by brand (for the profile screen). */
export function groupMarketLines(lines: CustomerMarketLine[] | undefined) {
  const groups = new Map<string, { key: string; brandName: string; brandId: string | null; lines: CustomerMarketLine[] }>();
  for (const line of lines ?? []) {
    const key = line.brandId ?? `name:${normalizeName(line.brandName) || "unknown"}`;
    const group = groups.get(key) ?? { key, brandName: line.brandName || "بدون برند", brandId: line.brandId ?? null, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.lines.length - a.lines.length || a.brandName.localeCompare(b.brandName, "fa"));
}

export interface MarketHeadline {
  shopsSurveyed: number;
  shopsTotal: number;
  coverage: number;
  brandsSeen: number;
  productsSeen: number;
  linesTotal: number;
  monthlyUnits: number;
  oursShare: number;
  gaps: number;
}

/** Top-of-report numbers: how much of the market we have actually seen. */
export function marketHeadline({ customers, catalog }: MarketReportInput): MarketHeadline {
  const lines = customers.flatMap(customer => customer.marketLines ?? []);
  const shopsSurveyed = new Set(customers.filter(customer => (customer.marketLines ?? []).length > 0).map(customer => customer.id)).size;
  const brands = aggregateMarketBrands({ customers, catalog });
  const products = aggregateMarketProducts({ customers, catalog });
  const ourLines = lines.filter(line => {
    if (line.productId) {
      const entity = catalog.find(candidate => candidate.id === line.productId);
      if (entity?.source === "product" || entity?.productId) return true;
    }
    return false;
  }).length;
  return {
    shopsSurveyed,
    shopsTotal: customers.length,
    coverage: customers.length ? shopsSurveyed / customers.length : 0,
    brandsSeen: brands.length,
    productsSeen: products.length,
    linesTotal: lines.length,
    monthlyUnits: lines.reduce((sum, line) => sum + (line.monthlyQty ?? 0), 0),
    oursShare: lines.length ? ourLines / lines.length : 0,
    gaps: products.filter(product => !product.inOurPortfolio).length,
  };
}

/** Which visitor covers which brands — coaching and territory insight. */
export function marketByVisitor({ customers, catalog, visitorNames = {} }: MarketReportInput) {
  const brands = aggregateMarketBrands({ customers, catalog });
  const perVisitor = new Map<string, { visitorId: string; name: string; shops: number; brands: Array<{ name: string; shops: number; monthlyQty: number }> }>();
  for (const customer of customers) {
    const id = customer.assignedVisitorId ?? "none";
    const row = perVisitor.get(id) ?? { visitorId: id, name: visitorNames[id] ?? "بدون ویزیتور", shops: 0, brands: [] };
    if ((customer.marketLines ?? []).length) row.shops += 1;
    perVisitor.set(id, row);
  }
  for (const row of perVisitor.values()) {
    row.brands = brands
      .map(brand => ({ name: brand.name, shops: brand.visitors[row.visitorId] ?? 0, monthlyQty: 0 }))
      .filter(brand => brand.shops > 0)
      .slice(0, 6);
  }
  return [...perVisitor.values()].sort((a, b) => b.shops - a.shops);
}
