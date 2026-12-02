import * as jalaali from "jalaali-js";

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

export const formatJalali = (iso: string | Date | null | undefined, withTime = false): string => {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (isNaN(d.getTime())) return "—";
  const { jy, jm, jd } = jalaali.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  const base = `${toFaDigits(jy)}/${toFaDigits(String(jm).padStart(2, "0"))}/${toFaDigits(String(jd).padStart(2, "0"))}`;
  if (!withTime) return base;
  const t = `${toFaDigits(String(d.getHours()).padStart(2, "0"))}:${toFaDigits(String(d.getMinutes()).padStart(2, "0"))}`;
  return `${base} - ${t}`;
};

export const formatTime = (iso: string | Date | null | undefined): string => {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (isNaN(d.getTime())) return "—";
  return `${toFaDigits(String(d.getHours()).padStart(2, "0"))}:${toFaDigits(String(d.getMinutes()).padStart(2, "0"))}`;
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
  const months = ["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"];
  const { jy, jm } = jalaali.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return `${months[jm - 1]} ${toFaDigits(jy)}`;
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
