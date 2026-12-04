import * as jalaali from "jalaali-js";
import { JALALI_MONTHS } from "@/lib/jalali";
import { ATTENDANCE_TIMEZONE } from "@/lib/timezone";
import { tehranDateKey } from "@/lib/attendance";

const FA_DIGITS = ["۰","۱","۲","۳","۴","۵","۶","۷","۸","۹"];
export const toFaDigits = (input: string | number): string =>
  String(input).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);

export const formatNumber = (n: number): string => toFaDigits(Math.round(n).toLocaleString("en-US"));

/** Toman currency — demo prices */
export const formatToman = (n: number, compact = false): string => {
  if (compact) {
    if (Math.abs(n) >= 1e9) return toFaDigits((n / 1e9).toFixed(2)) + " میلیارد تومان";
    if (Math.abs(n) >= 1e6) return toFaDigits((n / 1e6).toFixed(1)) + " میلیون تومان";
  }
  return toFaDigits(Math.round(n).toLocaleString("en-US")) + " تومان";
};

const businessFormatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
  timeZone: ATTENDANCE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const businessParts = (value: string | Date) => {
  // A date-only value represents a business day, not an instant at UTC midnight.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== value) return null;
    const [year, month, day] = value.split("-").map(Number);
    return { year, month, day, hour: 0, minute: 0 };
  }
  const date = typeof value === "string" ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(businessFormatter.formatToParts(date).map(p => [p.type, p.value]));
  return { year:Number(parts.year), month:Number(parts.month), day:Number(parts.day), hour:Number(parts.hour), minute:Number(parts.minute) };
};

export const formatJalali = (iso: string | Date | null | undefined, withTime = false): string => {
  if (!iso) return "—";
  const p = businessParts(iso); if (!p) return "—";
  let jy: number, jm: number, jd: number;
  try { ({ jy, jm, jd } = jalaali.toJalaali(p.year, p.month, p.day)); } catch { return "—"; }
  const base = `${toFaDigits(jy)}/${toFaDigits(String(jm).padStart(2, "0"))}/${toFaDigits(String(jd).padStart(2, "0"))}`;
  return withTime ? `${base} - ${toFaDigits(String(p.hour).padStart(2, "0"))}:${toFaDigits(String(p.minute).padStart(2, "0"))}` : base;
};

export const formatTime = (iso: string | Date | null | undefined): string => {
  if (!iso) return "—";
  const p = businessParts(iso); if (!p) return "—";
  return `${toFaDigits(String(p.hour).padStart(2, "0"))}:${toFaDigits(String(p.minute).padStart(2, "0"))}`;
};

export const timeAgoFa = (iso: string | Date | null | undefined): string => {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "هم‌اکنون";
  if (m < 60) return `${toFaDigits(m)} دقیقه پیش`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${toFaDigits(h)} ساعت پیش`;
  const days = Math.floor(h / 24);
  return `${toFaDigits(days)} روز پیش`;
};

export const jalaliMonthLabel = (d: Date): string => {
  const { jy, jm } = jalaali.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return `${JALALI_MONTHS[jm - 1]} ${toFaDigits(jy)}`;
};

/** Deterministic seeded PRNG (mulberry32) */
export const mulberry32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const haversineKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180, la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export const cn = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

/**
 * Date-only ISO key (business day, Tehran) — never `toISOString().slice(0,10)`,
 * which silently returns the previous day between 00:00 and 03:30 Tehran time.
 */
export const businessDateKey = (value: string | Date = new Date()): string => tehranDateKey(typeof value === "string" ? new Date(value) : value);

/** Jalali ISO date-key for a `YYYY-MM-DDTHH:mm` wall-clock string (month/day pickers). */
export const dateKeyOf = (value: string | null | undefined): string => (value ?? "").slice(0, 10);
