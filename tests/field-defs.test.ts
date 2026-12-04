import { describe, it, expect } from "vitest";
import { validateCustomValues, mergeCustomValues, coerceFieldValue, filledFieldCount } from "@/lib/field-defs";
import type { CustomFieldDefinition } from "@/lib/types";

const def = (over: Partial<CustomFieldDefinition>): CustomFieldDefinition => ({
  id: "f1", groupId: "g1", key: "k", label: "فیلد", description: "", placeholder: "",
  type: "text", required: false, active: true, options: [],
  displayOrder: 1, searchable: true, reportable: true, appliesTo: "all", version: 1, ...over,
});

describe("custom field validation", () => {
  it("requires values only for active+required fields", () => {
    const defs = [def({ key: "a", label: "الزامی", required: true }), def({ key: "b", label: "غیرفعالی", required: true, active: false })];
    const errs = validateCustomValues(defs, {});
    expect(errs).toHaveLength(1);
    expect(errs[0].key).toBe("a");
  });

  it("coerces numbers and rejects non-numeric input for percent/currency", () => {
    expect(coerceFieldValue(def({ type: "percent" }), "42")).toBe(42);
    expect(coerceFieldValue(def({ type: "percent" }), "abc")).toBeNull();
    const errs = validateCustomValues([def({ type: "percent", key: "share", label: "سهم" })], { share: 140 });
    expect(errs).toHaveLength(1);
  });

  it("enforces select membership for single and multi select", () => {
    const d = def({ type: "multiSelect", key: "brands", label: "برندها", options: [{ value: "x", label: "ایکس" }, { value: "y", label: "ایگرگ" }] });
    expect(validateCustomValues([d], { brands: ["x", "z"] })).toHaveLength(1);
    expect(validateCustomValues([d], { brands: ["x", "y"] })).toHaveLength(0);
    const s = def({ type: "select", key: "freq", label: "تناوب", options: [{ value: "weekly", label: "هفتگی" }] });
    expect(validateCustomValues([s], { freq: "daily" })).toHaveLength(1);
    expect(coerceFieldValue(s, "daily")).toBeNull();
  });

  it("mergeCustomValues drops unknown keys and empty values, keeps untouched ones", () => {
    const d = def({ key: "keep" });
    const merged = mergeCustomValues([d, def({ key: "dropme" })], { keep: "a", dropme: "b" }, { dropme: "", other: "zzz" });
    expect(merged).toEqual({ keep: "a" });
  });

  it("filledFieldCount counts only active, non-empty values", () => {
    const defs = [def({ key: "a" }), def({ key: "b" }), def({ key: "c", active: false })];
    expect(filledFieldCount(defs, { a: "x", b: "", c: "y" })).toBe(1);
  });
});

describe("field rules (P8 advanced)", () => {
  it("min/max numeric bounds are enforced", () => {
    const d = def({ key: "n", label: "عدد", type: "number", min: 10, max: 99 });
    expect(validateCustomValues([d], { n: 5 })).toHaveLength(1);
    expect(validateCustomValues([d], { n: 55 })).toHaveLength(0);
    expect(validateCustomValues([d], { n: 100 })).toHaveLength(1);
  });
  it("minLength/maxLength/pattern on strings", () => {
    const d = def({ key: "p", label: "تلفن", pattern: "^09\\d{9}$", minLength: 11, maxLength: 11 });
    expect(validateCustomValues([d], { p: "09123456789" })).toHaveLength(0);
    expect(validateCustomValues([d], { p: "0912" })).toHaveLength(2); // pattern + minLength
    expect(validateCustomValues([d], { p: "12345678901" })).toHaveLength(1); // pattern only
  });
  it("invalid stored regex never crashes validation", () => {
    const d = def({ key: "x", label: "x", pattern: "([" });
    expect(() => validateCustomValues([d], { x: "abc" })).not.toThrow();
  });
  it("visibleIf hides the field and its required-ness", () => {
    const cond = { key: "seg", op: "equals" as const, value: "retail" };
    const d = def({ key: "proj", label: "پروژه", required: true, visibleIf: cond });
    // condition not met ⇒ hidden ⇒ not required ⇒ valid
    expect(validateCustomValues([def({ key: "seg", type: "select", options: [{ value: "retail", label: "x" }, { value: "project", label: "y" }] }), d], { seg: "project" })).toHaveLength(0);
    // condition met ⇒ required
    expect(validateCustomValues([def({ key: "seg", type: "select", options: [{ value: "retail", label: "x" }, { value: "project", label: "y" }] }), d], { seg: "retail" })).toHaveLength(1);
  });
  it("requiredIf makes the field conditionally required", () => {
    const cond = { key: "seg", op: "equals" as const, value: "project" };
    const d = def({ key: "detail", label: "جزئیات", requiredIf: cond });
    const seg = def({ key: "seg", type: "select", options: [{ value: "retail", label: "x" }, { value: "project", label: "y" }] });
    expect(validateCustomValues([seg, d], { seg: "retail" })).toHaveLength(0);
    expect(validateCustomValues([seg, d], { seg: "project" })).toHaveLength(1);
    expect(validateCustomValues([seg, d], { seg: "project", detail: "فلان" })).toHaveLength(0);
  });
  it("table coercion keeps only declared columns and caps rows", () => {
    const d = def({ key: "t", label: "جدول", type: "table", maxRows: 2, options: [{ value: "c1", label: "ستون ۱" }, { value: "c2", label: "ستون ۲" }] });
    const v = coerceFieldValue(d, [
      { c1: "a", c2: 5, evil: "drop me" },
      { c1: true },
      { c1: "row3" },
    ]);
    expect(v).toEqual([{ c1: "a", c2: 5 }, { c1: true }]); // row 3 dropped, unknown key dropped
    expect(validateCustomValues([d], { t: [{ c1: "a" }, { c1: "b" }, { c1: "c" }] })).toHaveLength(1);
  });
});
