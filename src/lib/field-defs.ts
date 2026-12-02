// Validation & helpers for admin-defined customer fields (pure, unit-tested).
import type { CustomFieldDefinition, CustomFieldValue, FieldCondition } from "./types";

export interface FieldValidationError { key: string; label: string; message: string }

const isEmpty = (v: CustomFieldValue | undefined): boolean =>
  v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** Render a value to comparable text (booleans → «true»/«false», arrays → comma-joined). */
export const renderFieldValue = (v: CustomFieldValue | undefined): string => {
  if (v == null) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return v.every(x => x && typeof x === "object")
    ? JSON.stringify(v) // table value — compare structurally, rarely used in conditions
    : (v as string[]).join(",");
  return String(v);
};

/** Evaluate a visibility / conditional-required condition against the sibling values map. */
export function evalCondition(cond: FieldCondition, values: Record<string, CustomFieldValue>): boolean {
  const target = values[cond.key];
  switch (cond.op) {
    case "filled": return !isEmpty(target ?? undefined);
    case "equals": return renderFieldValue(target) === (cond.value ?? "");
    case "not_equals": return renderFieldValue(target) !== (cond.value ?? "");
  }
}

/** Hidden fields (visibleIf not met) are excluded from the form entirely. */
export const isFieldVisible = (def: CustomFieldDefinition, values: Record<string, CustomFieldValue>): boolean =>
  !def.visibleIf || evalCondition(def.visibleIf, values);

/** required = static flag OR requiredIf condition holds. */
export const effectiveRequired = (def: CustomFieldDefinition, values: Record<string, CustomFieldValue>): boolean =>
  def.required || (!!def.requiredIf && evalCondition(def.requiredIf, values));

/** Coerce a raw input to the declared field type (best effort, safe) */
export function coerceFieldValue(def: CustomFieldDefinition, raw: unknown): CustomFieldValue {
  if (raw == null) return null;
  switch (def.type) {
    case "number": {
      const n = Number(raw); return Number.isFinite(n) ? Math.trunc(n) : null;
    }
    case "decimal": case "currency": case "percent": {
      const n = Number(raw); return Number.isFinite(n) ? n : null;
    }
    case "rating": {
      const n = Number(raw); return Number.isFinite(n) ? Math.min(5, Math.max(1, Math.trunc(n))) : null;
    }
    case "boolean":
      return raw === true || raw === "true" || raw === "1" || raw === 1;
    case "multiSelect":
      if (Array.isArray(raw)) return raw.map(String).filter(v => def.options.some(o => o.value === v));
      return String(raw).split(",").map(s => s.trim()).filter(v => def.options.some(o => o.value === v));
    case "select": case "brand": case "productCategory": {
      const v = String(raw);
      return def.options.length === 0 || def.options.some(o => o.value === v) ? v : null;
    }
    case "table": {
      if (!Array.isArray(raw)) return null;
      const cols = new Set(def.options.map(o => o.value));
      const cap = Math.min(def.maxRows ?? 40, 100);
      return raw.slice(0, cap).map(row => {
        const out: Record<string, string | number | boolean | null> = {};
        if (row && typeof row === "object") {
          for (const [k, cell] of Object.entries(row as Record<string, unknown>)) {
            if (!cols.has(k)) continue; // never trust unknown column keys
            if (cell == null) { out[k] = null; continue; }
            if (typeof cell === "number") { out[k] = Number.isFinite(cell) ? cell : null; continue; }
            if (typeof cell === "boolean") { out[k] = cell; continue; }
            out[k] = String(cell).slice(0, 500);
          }
        }
        return out;
      });
    }
    default:
      return String(raw);
  }
}

/** Validate a values object against definitions. Returns list of errors (fa). */
export function validateCustomValues(
  defs: CustomFieldDefinition[],
  values: Record<string, CustomFieldValue>,
): FieldValidationError[] {
  const errors: FieldValidationError[] = [];
  for (const def of defs) {
    if (!def.active) continue;
    if (!isFieldVisible(def, values)) continue; // hidden ⇒ not required, not validated
    const v = values[def.key];
    if (effectiveRequired(def, values) && isEmpty(v ?? undefined)) {
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» الزامی است` });
      continue;
    }
    if (isEmpty(v ?? undefined)) continue;
    if (def.type === "number" && typeof v !== "number")
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» باید عدد صحیح باشد` });
    if ((def.type === "decimal" || def.type === "currency" || def.type === "percent") && typeof v !== "number")
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» باید عدد باشد` });
    if (def.type === "rating" && (typeof v !== "number" || v < 1 || v > 5))
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» باید بین ۱ تا ۵ باشد` });
    if (def.type === "percent" && typeof v === "number" && (v < 0 || v > 100))
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» باید بین ۰ تا ۱۰۰ باشد` });
    if (def.type === "phone" && typeof v === "string" && !/^0\d{9,10}$/.test(v.replace(/[\s-]/g, "")))
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» فرمت تلفن معتبر نیست` });
    if (def.type === "email" && typeof v === "string" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v))
      errors.push({ key: def.key, label: def.label, message: `«${def.label}» ایمیل معتبر نیست` });
    if ((def.type === "number" || def.type === "decimal" || def.type === "currency" || def.type === "percent") && typeof v === "number") {
      if (typeof def.min === "number" && v < def.min) errors.push({ key: def.key, label: def.label, message: `«${def.label}» نباید کمتر از ${def.min} باشد` });
      if (typeof def.max === "number" && v > def.max) errors.push({ key: def.key, label: def.label, message: `«${def.label}» نباید بیشتر از ${def.max} باشد` });
    }
    if (typeof v === "string") {
      const t = v.trim();
      if (typeof def.minLength === "number" && t.length < def.minLength) errors.push({ key: def.key, label: def.label, message: `«${def.label}» حداقل ${def.minLength} نویسه باشد` });
      if (typeof def.maxLength === "number" && t.length > def.maxLength) errors.push({ key: def.key, label: def.label, message: `«${def.label}» حداکثر ${def.maxLength} نویسه باشد` });
      if (def.pattern) {
        try { if (!new RegExp(def.pattern).test(t)) errors.push({ key: def.key, label: def.label, message: `«${def.label}» الگوی مورد انتظار را ندارد` }); } catch { /* invalid stored pattern — ignored, not fatal */ }
      }
    }
    if (def.type === "table" && Array.isArray(v)) {
      const cap = def.maxRows ?? 40;
      if (v.length > cap) errors.push({ key: def.key, label: def.label, message: `«${def.label}» حداکثر ${cap} ردیف دارد` });
    }
    if ((def.type === "select" || def.type === "brand" || def.type === "productCategory") && typeof v === "string"
        && def.options.length > 0 && !def.options.some(o => o.value === v))
      errors.push({ key: def.key, label: def.label, message: `«${def.label}»: مقدار «${v}» در گزینه‌های مجاز نیست` });
    if (def.type === "multiSelect" && Array.isArray(v)) {
      const bad = v.filter(x => !def.options.some(o => o.value === x));
      if (bad.length) errors.push({ key: def.key, label: def.label, message: `«${def.label}»: مقادیر نامعتبر: ${bad.join("، ")}` });
    }
  }
  return errors;
}

/** Merge incoming patch values onto existing ones with coercion; drops values for unknown keys. */
export function mergeCustomValues(
  defs: CustomFieldDefinition[],
  existing: Record<string, CustomFieldValue>,
  patch: Record<string, CustomFieldValue>,
): Record<string, CustomFieldValue> {
  const activeKeys = new Set(defs.filter(d => d.active).map(d => d.key));
  const merged: Record<string, CustomFieldValue> = {};
  for (const [k, v] of Object.entries(existing)) if (activeKeys.has(k)) merged[k] = v;
  for (const def of defs) {
    if (!Object.prototype.hasOwnProperty.call(patch, def.key)) continue;
    const coerced = coerceFieldValue(def, patch[def.key]);
    if (coerced === null || coerced === "" || (Array.isArray(coerced) && coerced.length === 0)) { delete merged[def.key]; continue; }
    merged[def.key] = coerced;
  }
  return merged;
}

/** Count how many defined fields have a non-empty value (for progress badges) */
export function filledFieldCount(defs: CustomFieldDefinition[], values: Record<string, CustomFieldValue> | undefined): number {
  if (!values) return 0;
  return defs.filter(d => d.active && isFieldVisible(d, values) && !isEmpty(values[d.key] ?? undefined)).length;
}
