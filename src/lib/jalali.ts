// ─── Jalali calendar helpers ─────────────────────────────────────────────────
// Every calendar-facing surface in the app (pickers, heatmaps, weekday maths,
// month buckets) works on the Iranian civil calendar. ISO `YYYY-MM-DD` keys stay the
// wire/storage format, so the API contract is unchanged and Laravel can keep mapping
// `date` columns; only the human layer is Jalali.
import * as jalaali from "jalaali-js";

export const JALALI_MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"] as const;
/** Iranian week starts on Saturday. */
export const JALALI_WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"] as const;
export const JALALI_WEEKDAYS_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"] as const;

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
export const faDigits = (input: string | number): string => String(input).replace(/[0-9]/g, d => FA_DIGITS[Number(d)]);
export const parseFaDigits = (input: string): string =>
  input.replace(/[۰-۹]/g, d => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

const pad = (value: number) => String(value).padStart(2, "0");

export interface JalaliDate { jy: number; jm: number; jd: number }

/** ISO date-key (business day) from Gregorian parts. */
const toKey = (gy: number, gm: number, gd: number): string => `${gy}-${pad(gm)}-${pad(gd)}`;
const isKey = (key: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(Date.parse(`${key}T12:00:00Z`));

/** Jalaali parts of an ISO date-key (a business day, noon UTC so DST can never shift it). */
export function toJalali(key: string | Date): JalaliDate {
  if (key instanceof Date) {
    const iso = key.toISOString().slice(0, 10);
    const [gy, gm, gd] = iso.split("-").map(Number);
    return jalaali.toJalaali(gy, gm, gd);
  }
  const [gy, gm, gd] = key.split("-").map(Number);
  return jalaali.toJalaali(gy, gm, gd);
}

/** ISO date-key for Jalali parts. Months longer than 31 are clamped to the month length. */
export function fromJalali(jy: number, jm: number, jd: number): string {
  const length = jalaali.jalaaliMonthLength(jy, jm);
  const day = Math.min(Math.max(1, jd), length);
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, day);
  return toKey(gy, gm, gd);
}

export function jalaliMonthLength(jy: number, jm: number): number {
  return jalaali.jalaaliMonthLength(jy, jm);
}

export function shiftDateKey(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function todayKey(now: Date = new Date()): string {
  // Business day in Tehran (UTC+03:30, no DST since 2022).
  return new Date(now.getTime() + 3.5 * 3_600_000).toISOString().slice(0, 10);
}

/** 0 = شنبه … 6 = جمعه */
export function jalaliWeekdayIndex(key: string): number {
  if (!isKey(key)) return 0;
  return (new Date(`${key}T12:00:00Z`).getUTCDay() + 1) % 7;
}

export function jalaliWeekday(key: string): string {
  return JALALI_WEEKDAYS[jalaliWeekdayIndex(key)];
}

/** e.g. «۱۳ آذر ۱۴۰۵» */
export function formatJalaliDate(key: string, opts: { withYear?: boolean; shortMonth?: boolean; weekday?: boolean } = {}): string {
  if (!isKey(key)) return "—";
  const { jy, jm, jd } = toJalali(key);
  const month = opts.shortMonth ? JALALI_MONTHS[jm - 1] : JALALI_MONTHS[jm - 1];
  const base = opts.withYear === false ? `${faDigits(jd)} ${month}` : `${faDigits(jd)} ${month} ${faDigits(jy)}`;
  return opts.weekday ? `${jalaliWeekday(key)} ${base}` : base;
}

/** e.g. «۱۲/۰۹/۱۴۰۵» — compact numeric form used in tables and inputs. */
export function formatJalaliNumeric(key: string): string {
  if (!isKey(key)) return "—";
  const { jy, jm, jd } = toJalali(key);
  return `${faDigits(jy)}/${faDigits(pad(jm))}/${faDigits(pad(jd))}`;
}

/** «آذر ۱۴۰۵» */
export function formatJalaliMonth(keyOrParts: string | { jy: number; jm: number }, withYear = true): string {
  if (typeof keyOrParts === "string") {
    if (!isKey(keyOrParts)) return "—";
    const { jy, jm } = toJalali(keyOrParts);
    return withYear ? `${JALALI_MONTHS[jm - 1]} ${faDigits(jy)}` : JALALI_MONTHS[jm - 1];
  }
  return withYear ? `${JALALI_MONTHS[keyOrParts.jm - 1]} ${faDigits(keyOrParts.jy)}` : JALALI_MONTHS[keyOrParts.jm - 1];
}

/** First day of the Jalali month that contains `key` — used for monthly buckets and pickers. */
export function startOfJalaliMonth(key: string): string {
  if (!isKey(key)) return key;
  const { jy, jm } = toJalali(key);
  return fromJalali(jy, jm, 1);
}

export function addJalaliMonths(jy: number, jm: number, delta: number): { jy: number; jm: number } {
  const total = jy * 12 + (jm - 1) + delta;
  return { jy: Math.floor(total / 12), jm: (total % 12) + 1 };
}

export interface JalaliMonthGrid {
  jy: number; jm: number;
  first: string; last: string;
  /** 6×7 = 42 cells, Saturday-first, padded with the neighbouring months. */
  cells: string[];
}

export function jalaliMonthGrid(jy: number, jm: number): JalaliMonthGrid {
  const first = fromJalali(jy, jm, 1);
  const length = jalaali.jalaaliMonthLength(jy, jm);
  const offset = jalaliWeekdayIndex(first);
  const total = Math.ceil((offset + length) / 7) * 7;
  return {
    jy, jm, first, last: shiftDateKey(first, length - 1),
    cells: Array.from({ length: total }, (_, index) => shiftDateKey(first, index - offset)),
  };
}

export interface JalaliParts { jy: number; jm: number; jd: number }

/** Parse «۱۴۰۵/۰۹/۱» ‖ «1405-9-1» ‖ «۱۴۰۵/۰۹/۰۱». Returns null when the day is out of range. */
export function parseJalaliInput(input: string): JalaliParts | null {
  const normalized = parseFaDigits(String(input ?? "")).trim().replace(/[.\s]/g, "/").replace(/-/g, "/");
  const match = normalized.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const [jy, jm, jd] = match.slice(1).map(Number);
  if (jy < 1200 || jy > 1700 || jm < 1 || jm > 12 || jd < 1) return null;
  if (jd > jalaali.jalaaliMonthLength(jy, jm)) return null;
  return { jy, jm, jd };
}

/** Relative shortcut labels used by every picker (kept in one place so the UI is consistent). */
export type JalaliPreset = { key: string; label: string; from: () => string; to: () => string };
export const JALALI_PRESETS: JalaliPreset[] = [
  { key: "today", label: "امروز", from: () => todayKey(), to: () => todayKey() },
  { key: "tomorrow", label: "فردا", from: () => shiftDateKey(todayKey(), 1), to: () => shiftDateKey(todayKey(), 1) },
  { key: "week", label: "این هفته", from: () => shiftDateKey(todayKey(), -jalaliWeekdayIndex(todayKey())), to: () => shiftDateKey(todayKey(), 6 - jalaliWeekdayIndex(todayKey())) },
  { key: "next7", label: "۷ روز آینده", from: () => todayKey(), to: () => shiftDateKey(todayKey(), 6) },
  { key: "month", label: "این ماه", from: () => startOfJalaliMonth(todayKey()), to: () => shiftDateKey(startOfJalaliMonth(todayKey()), jalaali.jalaaliMonthLength(toJalali(todayKey()).jy, toJalali(todayKey()).jm) - 1) },
];

/** «۲ روز دیگر» / «۳ روز پیش» / «امروز» for due dates, always in business days. */
export function jalaliRelativeLabel(key: string, now: string = todayKey()): string {
  if (!isKey(key)) return "—";
  const diff = Math.round((Date.parse(`${key}T12:00:00Z`) - Date.parse(`${now}T12:00:00Z`)) / 86_400_000);
  if (diff === 0) return "امروز";
  if (diff === 1) return "فردا";
  if (diff === -1) return "دیروز";
  if (diff > 0) return `${faDigits(diff)} روز دیگر`;
  return `${faDigits(Math.abs(diff))} روز پیش`;
}
