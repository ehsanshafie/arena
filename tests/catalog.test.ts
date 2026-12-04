import { describe, expect, it } from "vitest";
import {
  aggregateMarketBrands, aggregateMarketProducts, bestCatalogMatch, bumpUsage, editDistance,
  ensureCatalogEntity, groupMarketLines, marketByTerritory, marketGaps, marketHeadline, matchCatalog,
  normalizeName, sameEntityName, tokenize,
} from "@/lib/catalog";
import type { CatalogEntity, Customer } from "@/lib/types";

const entity = (kind: CatalogEntity["kind"], name: string, extra: Partial<CatalogEntity> = {}): CatalogEntity => ({
  id: `cat-${kind}-${normalizeName(name)}`, kind, name, norm: normalizeName(name), aliases: [],
  usageCount: 0, productId: null, source: "field", demo: true, createdBy: null,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ...extra,
});

const catalog = [
  entity("brand", "پارس‌سهیلیک", { category: "روشنایی", usageCount: 12 }),
  entity("brand", "فیلوکس", { category: "روشنایی", usageCount: 8 }),
  entity("brand", "لگراند", { category: "کلید و پریز" }),
  entity("product", "لامپ LED حبابی ۱۰ وات فیلوکس", { brand: "فیلوکس", category: "روشنایی" }),
  entity("product", "لامپ LED حبابی ۱۰ وات پارس‌سهیلیک", { brand: "پارس‌سهیلیک", category: "روشنایی", source: "product", productId: "prod-09" }),
  entity("product", "سیم افشان ۲.۵ رامسینه", { brand: "رامسینه", category: "سیم و کابل" }),
  entity("category", "روشنایی"),
];

describe("catalog normalization", () => {
  it("treats Persian spelling variants as one name", () => {
    expect(normalizeName("پارس‌سهیلیک")).toBe(normalizeName("پارس سهیلیک"));
    expect(normalizeName("پارس-سهیلیک")).toBe(normalizeName("پارسسهیلیک"));
    expect(sameEntityName("علي كريمي", "علی کریمی")).toBe(true); // Arabic yeh/kaf
    expect(sameEntityName("لامپ ۱۰ وات", "لامپ 10 وات")).toBe(true); // Persian digits
    expect(sameEntityName("Pars Sohilik", "pars sohilik")).toBe(true);
  });

  it("keeps the numbers that distinguish a product", () => {
    expect(normalizeName("لامپ ۱۰ وات")).not.toBe(normalizeName("لامپ ۹ وات"));
    expect(tokenize("لامپ LED حبابی ۱۰ وات")).toEqual(["لامپ", "led", "حبابی", "10", "وات"]);
  });

  it("computes a small edit distance for near-miss typos", () => {
    expect(editDistance("فیلوکس", "فیلکس")).toBe(1);
    expect(editDistance("لگراند", "لگراند")).toBe(0);
  });
});

describe("catalog suggestions (the anti-duplicate engine)", () => {
  it("puts an exact match first and flags it", () => {
    const [first] = matchCatalog("پارس‌سهیلیک", catalog, { kind: "brand" });
    expect(first.entity.name).toBe("پارس‌سهیلیک");
    expect(first.reason).toBe("exact");
    expect(first.score).toBe(1);
  });

  it("finds a missing-space or differently-spaced brand as a prefix/exact hit", () => {
    const [first] = matchCatalog("پارس سهیلیک", catalog, { kind: "brand" });
    expect(first.entity.name).toBe("پارس‌سهیلیک");
  });

  it("suggests by two letters so the field user sees something immediately", () => {
    const hits = matchCatalog("فی", catalog, { kind: "brand" });
    expect(hits.map(hit => hit.entity.name)).toContain("فیلوکس");
  });

  it("matches by shared words across a longer product name", () => {
    const hits = matchCatalog("لامپ حبابی", catalog, { kind: "product" });
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.every(hit => hit.entity.kind === "product")).toBe(true);
  });

  it("tolerates a one-letter typo in a long brand name", () => {
    const best = bestCatalogMatch("فيلوكس", catalog, "brand");
    expect(best?.entity.name).toBe("فیلوکس");
  });

  it("does not match an unrelated name", () => {
    expect(bestCatalogMatch("زیمنس", catalog, "brand")).toBeNull();
  });

  it("never mixes kinds", () => {
    expect(matchCatalog("روشنایی", catalog, { kind: "brand" })).toEqual([]);
  });
});

describe("ensureCatalogEntity", () => {
  it("creates once and reuses afterwards, remembering the new spelling as an alias", () => {
    const list: CatalogEntity[] = [];
    const first = ensureCatalogEntity(list, { kind: "brand", name: "ویتابل" }, "user-vis-01");
    expect(first.created).toBe(true);
    expect(list).toHaveLength(1);

    const second = ensureCatalogEntity(list, { kind: "brand", name: "ويتابل" }, "user-vis-02"); // Arabic yeh
    expect(second.created).toBe(false);
    expect(second.entity.id).toBe(first.entity.id);
    expect(list).toHaveLength(1);
    expect(list[0].aliases).toContain("ويتابل");
  });

  it("allows a brand and a product to share a name", () => {
    const list: CatalogEntity[] = [];
    ensureCatalogEntity(list, { kind: "brand", name: "لگراند" }, null);
    ensureCatalogEntity(list, { kind: "product", name: "لگراند" }, null);
    expect(list).toHaveLength(2);
  });

  it("counts each shop only once in usage", () => {
    const list = [entity("brand", "فیلوکس")];
    bumpUsage(list, ["cat-brand-فیلوکس", "cat-brand-فیلوکس", null, undefined]);
    expect(list[0].usageCount).toBe(1);
  });
});

const customer = (id: string, territoryId: string, visitorId: string, lines: Array<[string, string, number]>): Pick<Customer, "id" | "name" | "territoryId" | "assignedVisitorId" | "marketLines"> => ({
  id, name: `فروشگاه ${id}`, territoryId, assignedVisitorId: visitorId,
  marketLines: lines.map(([brandName, productName, monthlyQty], index) => ({
    id: `${id}-${index}`, brandId: `cat-brand-${normalizeName(brandName)}`, brandName,
    productId: `cat-product-${normalizeName(productName)}`, productName, monthlyQty,
    updatedAt: "2026-12-01T00:00:00.000Z", updatedBy: visitorId,
  })),
});

const customers = [
  customer("c1", "t1", "v1", [["فیلوکس", "لامپ LED حبابی ۱۰ وات فیلوکس", 20], ["پارس‌سهیلیک", "لامپ LED حبابی ۱۰ وات پارس‌سهیلیک", 10]]),
  customer("c2", "t1", "v1", [["فیلوکس", "لامپ LED حبابی ۱۰ وات فیلوکس", 5]]),
  customer("c3", "t2", "v2", [["پارس‌سهیلیک", "لامپ LED حبابی ۱۰ وات پارس‌سهیلیک", 30]]),
  customer("c4", "t2", "v2", []),
];

describe("market aggregation", () => {
  const input = { customers, catalog, territoryNames: { t1: "قلمرو یک", t2: "قلمرو دو" }, visitorNames: { v1: "ویزیتور یک", v2: "ویزیتور دو" } };

  it("ranks brands by how many shops carry them, not by rows", () => {
    const brands = aggregateMarketBrands(input);
    // both brands are in 2 shops; the tie is broken by monthly volume
    expect(brands.map(row => row.name)).toEqual(["پارس‌سهیلیک", "فیلوکس"]);
    expect(brands[0].shops).toBe(2);
    expect(brands[1].shops).toBe(2);
    expect(brands.find(row => row.name === "فیلوکس")?.monthlyQty).toBe(25);
  });

  it("computes penetration against surveyed shops only", () => {
    const brands = aggregateMarketBrands(input);
    expect(brands[0].penetration).toBeCloseTo(2 / 3, 5);
  });

  it("separates what we stock from what we do not", () => {
    const products = aggregateMarketProducts(input);
    const filler = products.find(row => row.name.includes("فیلوکس"))!;
    const ours = products.find(row => row.name.includes("پارس‌سهیلیک"))!;
    expect(filler.inOurPortfolio).toBe(false);
    expect(ours.inOurPortfolio).toBe(true);
    expect(marketGaps(input).map(row => row.name)).toEqual([filler.name]);
  });

  it("rolls brands up per territory", () => {
    const territories = marketByTerritory(input);
    expect(territories.find(row => row.territoryId === "t1")?.shops).toBe(2);
    expect(territories.find(row => row.territoryId === "t2")?.topBrands[0].name).toBe("پارس‌سهیلیک");
  });

  it("summarises coverage and share for the report header", () => {
    const headline = marketHeadline(input);
    expect(headline.shopsSurveyed).toBe(3);
    expect(headline.shopsTotal).toBe(4);
    expect(headline.coverage).toBeCloseTo(0.75, 5);
    expect(headline.linesTotal).toBe(4);
    expect(headline.monthlyUnits).toBe(65);
    expect(headline.brandsSeen).toBe(2);
  });

  it("groups one shop's basket by brand for the profile", () => {
    const groups = groupMarketLines(customers[0].marketLines);
    expect(groups).toHaveLength(2);
    expect(groups.map(group => group.brandName).sort()).toEqual(["فیلوکس", "پارس‌سهیلیک"].sort());
  });
});
