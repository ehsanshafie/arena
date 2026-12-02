// Visit form builder engine — pure, deterministic, unit-tested.
// Answers are stored as data URLs (signature/photo), "lat,lng" strings (gps) or
// row arrays (table). Nothing here touches the network or the store.
import type { CustomFieldValue, VisitFormDefinition, VisitFormField, VisitFormFieldType } from "./types";

export interface VisitFormError { key: string; label: string; message: string }

const isEmpty = (v: CustomFieldValue | undefined): boolean =>
  v == null || v === "" || (Array.isArray(v) && v.length === 0);

export const GPS_RE = /^-?\d{1,2}(\.\d{1,8})?,-?\d{1,3}(\.\d{1,8})?$/;
export const isValidGpsString = (v: unknown): boolean => {
  if (typeof v !== "string" || !GPS_RE.test(v.trim())) return false;
  const [lat, lng] = v.trim().split(",").map(Number);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
};
export const isValidImageDataUrl = (v: unknown, maxBytes = 2_000_000): boolean =>
  typeof v === "string" && v.startsWith("data:image/") && v.length <= maxBytes && v.includes(";base64,");

export const isValidSignature = (v: unknown): boolean =>
  isValidImageDataUrl(v, 1_500_000);

export const sanitizeAnswers = (
  def: VisitFormDefinition,
  raw: Record<string, CustomFieldValue>,
): Record<string, CustomFieldValue> => {
  const out: Record<string, CustomFieldValue> = {};
  for (const f of def.fields) {
    const v = raw[f.key];
    if (v === undefined) continue;
    switch (f.type) {
      case "number": {
        const n = Number(v); out[f.key] = Number.isFinite(n) ? Math.trunc(n) : null; break;
      }
      case "rating": {
        const n = Number(v); out[f.key] = Number.isFinite(n) ? Math.min(5, Math.max(1, Math.trunc(n))) : null; break;
      }
      case "boolean":
        out[f.key] = v === true || v === "true" || v === "1" || v === 1; break;
      case "select": {
        const s = String(v ?? "");
        out[f.key] = s === "" ? null : (f.options.length === 0 || f.options.some(o => o.value === s) ? s : null);
        break;
      }
      case "table": {
        if (!Array.isArray(v)) { out[f.key] = null; break; }
        const cols = new Set(f.options.map(o => o.value));
        const cap = Math.min(f.maxRows ?? 40, 100);
        out[f.key] = v.slice(0, cap).map(row => {
          const o: Record<string, string | number | boolean | null> = {};
          if (row && typeof row === "object") {
            for (const [k, cell] of Object.entries(row as Record<string, unknown>)) {
              if (!cols.has(k)) continue;
              if (cell == null) { o[k] = null; continue; }
              if (typeof cell === "number") { o[k] = Number.isFinite(cell) ? cell : null; continue; }
              if (typeof cell === "boolean") { o[k] = cell; continue; }
              o[k] = String(cell).slice(0, 500);
            }
          }
          return o;
        });
        break;
      }
      case "gps": out[f.key] = typeof v === "string" ? v.trim().slice(0, 60) : null; break;
      case "signature": case "photo":
        out[f.key] = typeof v === "string" ? v.slice(0, 3_000_000) : null; break;
      default: out[f.key] = typeof v === "string" ? v.slice(0, 2000) : String(v ?? "");
    }
  }
  return out;
};

/** Validate a sanitized answers object against a form definition. */
export function validateVisitFormAnswers(def: VisitFormDefinition, answers: Record<string, CustomFieldValue>): VisitFormError[] {
  const errors: VisitFormError[] = [];
  for (const f of def.fields) {
    const v = answers[f.key];
    if (isEmpty(v ?? undefined)) {
      if (f.required) errors.push({ key: f.key, label: f.label, message: `«${f.label}» الزامی است` });
      continue;
    }
    switch (f.type) {
      case "gps":
        if (!isValidGpsString(v)) errors.push({ key: f.key, label: f.label, message: `«${f.label}» موقعیت GPS معتبر نیست (lat,lng)` });
        break;
      case "signature":
        if (!isValidSignature(v)) errors.push({ key: f.key, label: f.label, message: `«${f.label}» امضا ثبت نشده یا تصویر بیش از حد بزرگ است` });
        break;
      case "photo":
        if (!isValidImageDataUrl(v)) errors.push({ key: f.key, label: f.label, message: `«${f.label}» تصویر نامعتبر یا بزرگ‌تر از حد مجاز است` });
        break;
      case "rating":
        if (typeof v !== "number" || v < 1 || v > 5) errors.push({ key: f.key, label: f.label, message: `«${f.label}» باید بین ۱ تا ۵ باشد` });
        break;
      case "number":
        if (typeof v !== "number") errors.push({ key: f.key, label: f.label, message: `«${f.label}» باید عدد باشد` });
        break;
      case "select":
        if (typeof v === "string" && f.options.length > 0 && !f.options.some(o => o.value === v))
          errors.push({ key: f.key, label: f.label, message: `«${f.label}»: مقدار انتخاب‌شده مجاز نیست` });
        break;
      case "table":
        if (Array.isArray(v) && v.length > (f.maxRows ?? 40))
          errors.push({ key: f.key, label: f.label, message: `«${f.label}» حداکثر ${f.maxRows ?? 40} ردیف دارد` });
        break;
      default: break;
    }
  }
  return errors;
}

/** Group fields by section preserving displayOrder — for rendering. */
export const groupBySection = (fields: VisitFormField[]): Array<{ section: string; fields: VisitFormField[] }> => {
  const map = new Map<string, VisitFormField[]>();
  for (const f of [...fields].sort((a, b) => a.displayOrder - b.displayOrder)) {
    const key = f.section || "سایر";
    const arr = map.get(key) ?? []; arr.push(f); map.set(key, arr);
  }
  return [...map.entries()].map(([section, fs]) => ({ section, fields: fs }));
};

export const FIELD_TYPE_REQUIRES_OPTIONS: VisitFormFieldType[] = ["select", "table"];

/** Structural validation of a form definition being saved. */
export function validateFormDefinition(name: string, fields: VisitFormField[]): string | null {
  if (name.trim().length < 2) return "نام فرم الزامی است";
  if (fields.length === 0) return "فرم حداقل به یک فیلد نیاز دارد";
  const keys = new Set<string>();
  for (const f of fields) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(f.key)) return `کلید فیلد «${f.label || f.key}» نامعتبر است`;
    if (keys.has(f.key)) return `کلید «${f.key}» تکراری است`;
    keys.add(f.key);
    if (f.label.trim().length < 2) return "برچسب هر فیلد الزامی است";
    if (FIELD_TYPE_REQUIRES_OPTIONS.includes(f.type) && f.options.length === 0)
      return f.type === "table" ? `برای «${f.label}» حداقل یک ستون لازم است` : `برای «${f.label}» حداقل یک گزینه لازم است`;
  }
  return null;
}
