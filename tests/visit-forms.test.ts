import { describe, it, expect } from "vitest";
import { validateVisitFormAnswers, sanitizeAnswers, isValidGpsString, isValidSignature, isValidImageDataUrl, validateFormDefinition, groupBySection } from "@/lib/visit-forms";
import type { VisitFormDefinition, VisitFormField } from "@/lib/types";

const field = (over: Partial<VisitFormField> & { key: string; type: VisitFormField["type"] }): VisitFormField => ({
  id: over.key, label: "برچسب فیلد", section: "بخش", required: false, placeholder: "",
  options: [], displayOrder: 1, ...over,
});
const def = (fields: VisitFormField[], over: Partial<VisitFormDefinition> = {}): VisitFormDefinition => ({
  id: "f1", name: "فرم", description: "", active: true, version: 3,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  fields, demo: true, ...over,
});

describe("visit form engine", () => {
  it("gps strings are range-checked", () => {
    expect(isValidGpsString("32.65,51.66")).toBe(true);
    expect(isValidGpsString("91,51.66")).toBe(false);
    expect(isValidGpsString("32.65")).toBe(false);
    expect(isValidGpsString("abc")).toBe(false);
  });
  it("signature and photo require image data urls under the size cap", () => {
    expect(isValidSignature("data:image/png;base64," + "a".repeat(500))).toBe(true);
    expect(isValidSignature("data:text/html;base64," + "a".repeat(500))).toBe(false);
    expect(isValidImageDataUrl("data:image/jpeg;base64,zzzz")).toBe(true);
    expect(isValidImageDataUrl("https://example.com/x.png")).toBe(false);
  });
  it("required fields (incl. gps/signature) are enforced server-side", () => {
    const d = def([
      field({ key: "result", type: "textarea", required: true }),
      field({ key: "gps", type: "gps", required: true }),
      field({ key: "sig", type: "signature", required: true }),
    ]);
    expect(validateVisitFormAnswers(d, {})).toHaveLength(3);
    expect(validateVisitFormAnswers(d, { result: "انجام شد", gps: "32.6,51.6", sig: "data:image/png;base64," + "a".repeat(500) })).toHaveLength(0);
  });
  it("select membership and rating bounds are enforced", () => {
    const d = def([
      field({ key: "sel", type: "select", options: [{ value: "a", label: "الف" }] }),
      field({ key: "score", type: "rating" }),
    ]);
    expect(validateVisitFormAnswers(d, { sel: "nope" })).toHaveLength(1);
    expect(validateVisitFormAnswers(d, { score: 9 })).toHaveLength(1);
    expect(validateVisitFormAnswers(d, { score: 4 })).toHaveLength(0);
  });
  it("table sanitize drops unknown columns and extra rows", () => {
    const d = def([field({ key: "t", type: "table", maxRows: 2, options: [{ value: "a", label: "آ" }] })]);
    const clean = sanitizeAnswers(d, { t: [{ a: "x", evil: "y" }, { a: 1 }, { a: "dropped" }] });
    expect(clean.t).toEqual([{ a: "x" }, { a: 1 }]);
  });
  it("definition validation catches duplicate keys and option-less selects", () => {
    expect(validateFormDefinition("فرم", [field({ key: "a", type: "text" }), field({ key: "a", type: "text" })])).toContain("تکراری");
    expect(validateFormDefinition("فرم", [field({ key: "s", type: "select" })])).toContain("گزینه");
    expect(validateFormDefinition("", [field({ key: "t", type: "text" })])).toBeTruthy();
    expect(validateFormDefinition("فرم خوب", [field({ key: "t", type: "text" })])).toBeNull();
  });
  it("sections group fields preserving display order", () => {
    const groups = groupBySection([
      field({ key: "b", type: "text", section: "ب", displayOrder: 2 }),
      field({ key: "a", type: "text", section: "الف", displayOrder: 1 }),
      field({ key: "c", type: "text", section: "ب", displayOrder: 1 }),
    ]);
    expect(groups.map(g => g.section)).toEqual(["الف", "ب"]);
    expect(groups[1].fields.map(f => f.key)).toEqual(["c", "b"]);
  });
});
