import { describe, it, expect } from "vitest";
import { validateCustomValues, mergeCustomValues, coerceFieldValue, filledFieldCount } from "@/lib/field-defs";
import type { CustomFieldDefinition } from "@/lib/types";

const def = (over: Partial<CustomFieldDefinition>): CustomFieldDefinition => ({
  id: "f1", groupId: "g1", key: "k", label: "فیلد", description: "", placeholder: "",
  type: "text", required: false, active: true, options: [],
  displayOrder: 1, searchable: true, reportable: true, appliesTo: "all", ...over,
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
