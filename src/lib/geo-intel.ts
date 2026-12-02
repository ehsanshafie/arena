// Location intelligence: session splitting, stop detection & explainable trust scoring (pure, unit-tested).
//
// Hard rules (correctness before features):
//  - Observations are grouped into TRACKING SESSIONS split at gaps > maxGapMinutes.
//  - A stop NEVER spans a session boundary, however tight the coordinates look —
//    two nearby observations separated by unexplained silence are NOT proof of a continuous stay.
//  - Stop merging (nearby stops, brief interruption) is only allowed inside one session gap (≤ maxGapMinutes).
//  - Missing accuracy is NOT treated as good accuracy; a stop cannot reach "high" confidence without it.
//  - Missing speed is NOT treated as zero speed; it only weakens confidence evidence.
//  - Quality scoring returns a factor-by-factor breakdown (`factors`), not just a number.
import { haversineM } from "@/infrastructure/maps/geo";
import type { LocationRecord } from "./types";

export interface StopRule {
  radiusM: number;        // all points of a stop must stay within this radius of the running anchor
  minDurationSec: number; // minimum dwell to qualify as a stop (never across a tracking gap)
  minSamples: number;     // at least this many observations
  maxAccuracyM: number;   // ignore samples worse than this (when accuracy known)
  maxGapMinutes: number;  // session split threshold — stops never outlive an unexplained gap
}
export const DEFAULT_STOP_RULE: StopRule = { radiusM: 60, minDurationSec: 5 * 60, minSamples: 3, maxAccuracyM: 100, maxGapMinutes: 10 };
export const DEFAULT_MAX_GAP_MIN = 10;

export interface DetectedStop {
  startTs: string; endTs: string; durationSec: number;
  lat: number; lng: number; samples: number;
  avgAccuracyM: number | null; avgSpeedKmh: number | null;
  confidence: "high" | "medium" | "low";
  /** human-readable reasons behind the confidence rating (explainable, never punitive proof) */
  reasons: string[];
  /** true when the stop was aggregated across an intra-session gap (all gaps < maxGapMinutes) */
  spansSmallGap: boolean;
}

interface Pt { ts: number; lat: number; lng: number; speed: number | null; accuracy?: number; source?: "gps" | "network" }
const toPt = (r: LocationRecord): Pt | null => {
  const ts = Date.parse(r.ts);
  if (!Number.isFinite(ts) || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) return null;
  if (Math.abs(r.lat) > 90 || Math.abs(r.lng) > 180) return null;
  const speed = typeof r.speed === "number" && Number.isFinite(r.speed) ? r.speed : null; // missing ≠ 0
  return { ts, lat: r.lat, lng: r.lng, speed, accuracy: r.accuracyMeters, source: r.source };
};

/** Split sorted points into tracking sessions wherever the inter-observation gap exceeds maxGapMin. */
export function splitSessions<T extends { ts: number }>(pts: T[], maxGapMin: number = DEFAULT_MAX_GAP_MIN): T[][] {
  if (pts.length === 0) return [];
  const sessions: T[][] = [[pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    const gapMin = (pts[i].ts - pts[i - 1].ts) / 60_000;
    if (gapMin > maxGapMin) sessions.push([]);
    sessions[sessions.length - 1].push(pts[i]);
  }
  return sessions;
}

/** Count timestamps that repeat or go backwards (device clock anomalies / batching artifacts). */
export function countClockAnomalies(records: LocationRecord[]): { duplicates: number; outOfOrder: number } {
  let duplicates = 0, outOfOrder = 0, prev = -Infinity;
  const ts = records.map(r => Date.parse(r.ts)).filter(Number.isFinite).sort((a, b) => a - b);
  for (const t of ts) { if (t === prev) duplicates++; prev = t; }
  prev = -Infinity;
  for (const r of records) {
    const t = Date.parse(r.ts);
    if (!Number.isFinite(t)) continue;
    if (t < prev) outOfOrder++;
    prev = Math.max(prev === -Infinity ? t : prev, t);
  }
  return { duplicates, outOfOrder };
}

export function detectStops(records: LocationRecord[], rule: StopRule = DEFAULT_STOP_RULE): DetectedStop[] {
  const pts = records.map(toPt).filter((p): p is Pt => !!p)
    .filter(p => p.accuracy == null || p.accuracy <= rule.maxAccuracyM)
    .sort((a, b) => a.ts - b.ts);
  const stops: DetectedStop[] = [];

  for (const session of splitSessions(pts, rule.maxGapMinutes)) {
    let i = 0;
    while (i < session.length) {
      let j = i;
      let sumLat = 0, sumLng = 0;
      while (j < session.length) {
        sumLat += session[j].lat; sumLng += session[j].lng;
        const cLat = sumLat / (j - i + 1), cLng = sumLng / (j - i + 1);
        if (j > i && haversineM([cLng, cLat], [session[j].lng, session[j].lat]) > rule.radiusM) { sumLat -= session[j].lat; sumLng -= session[j].lng; break; }
        j++;
      }
      const k = j - 1; // last included index (never crosses the session boundary)
      const n = k - i + 1;
      if (n >= rule.minSamples) {
        const durationSec = (session[k].ts - session[i].ts) / 1000;
        if (durationSec >= rule.minDurationSec) {
          let cLat = 0, cLng = 0, accSum = 0, accN = 0, spdSum = 0, spdN = 0, smallGap = false;
          for (let m = i; m <= k; m++) {
            cLat += session[m].lat; cLng += session[m].lng;
            if (session[m].speed != null) { spdSum += session[m].speed!; spdN++; }
            if (session[m].accuracy != null) { accSum += session[m].accuracy!; accN++; }
            if (m > i && (session[m].ts - session[m - 1].ts) / 60_000 > 1) smallGap = true;
          }
          cLat /= n; cLng /= n;
          const avgAcc = accN ? accSum / accN : null;
          const avgSpd = spdN ? spdSum / spdN : null;
          const reasons: string[] = [];
          if (accN === 0) reasons.push("هیچ دقت GPS‌ای ثبت نشده — اطمینان بالا ممکن نیست");
          else if (avgAcc! <= 30) reasons.push(`میانگین دقت ${Math.round(avgAcc!)} متر`);
          else reasons.push(`دقت متوسط ${Math.round(avgAcc!)} متر`);
          if (spdN === 0) reasons.push("سرعت ثبت نشده — شبیه‌سازی توقف فقط با موقعیت");
          else reasons.push(`میانگین سرعت ${(avgSpd! * 3.6).toFixed(0)} کیلومتر/ساعت`);
          if (smallGap) reasons.push("شکاف‌های کوچک بین نمونه‌ها — توقف تجمعی است");

          let confidence: DetectedStop["confidence"];
          const accOkHigh = avgAcc != null && avgAcc <= 30;
          const accOkMedium = avgAcc != null && avgAcc <= 60;
          const speedCalm = avgSpd == null ? null : avgSpd <= 3; // ≤ ~11 km/h
          if (n >= 5 && accOkHigh && speedCalm !== false) confidence = speedCalm === null ? "medium" : "high";
          else if (n >= 3 && accOkMedium) confidence = "medium";
          else confidence = "low";
          if (spdN > 0 && speedCalm === false && confidence === "high") confidence = "medium"; // moving samples inside a "stop"

          stops.push({
            startTs: new Date(session[i].ts).toISOString(), endTs: new Date(session[k].ts).toISOString(),
            durationSec: Math.round(durationSec), lat: +cLat.toFixed(6), lng: +cLng.toFixed(6),
            samples: n, avgAccuracyM: avgAcc != null ? Math.round(avgAcc) : null,
            avgSpeedKmh: avgSpd != null ? Math.round(avgSpd * 3.6) : null, confidence, reasons,
            spansSmallGap: smallGap,
          });
          i = k + 1;
          continue;
        }
      }
      i = Math.max(i + 1, k);
    }
  }

  // merge adjacent stops split only by a brief interruption — never across a session boundary (all gaps < maxGapMinutes)
  const merged: DetectedStop[] = [];
  for (const s of stops) {
    const last = merged[merged.length - 1];
    if (last && Date.parse(s.startTs) - Date.parse(last.endTs) < rule.maxGapMinutes * 60_000
        && haversineM([last.lng, last.lat], [s.lng, s.lat]) <= rule.radiusM) {
      const dur = (Date.parse(s.endTs) - Date.parse(last.startTs)) / 1000;
      merged[merged.length - 1] = {
        ...last, endTs: s.endTs, durationSec: Math.round(dur),
        samples: last.samples + s.samples, spansSmallGap: true,
        avgAccuracyM: last.avgAccuracyM != null && s.avgAccuracyM != null ? Math.round((last.avgAccuracyM + s.avgAccuracyM) / 2) : last.avgAccuracyM ?? s.avgAccuracyM ?? null,
        avgSpeedKmh: last.avgSpeedKmh != null && s.avgSpeedKmh != null ? Math.round((last.avgSpeedKmh + s.avgSpeedKmh) / 2) : last.avgSpeedKmh ?? s.avgSpeedKmh ?? null,
        confidence: last.confidence === "high" && s.confidence === "high" ? "high" : (last.confidence === "low" || s.confidence === "low" ? "low" : "medium"),
        reasons: [...last.reasons, "توقف‌های ادغام‌شده به‌دلیل شکاف کوچک داده"],
      };
      continue;
    }
    merged.push(s);
  }
  return merged;
}

export type QualityLevel = "high" | "medium" | "low" | "insufficient";
export interface QualityFactor {
  key: string;
  label: string;
  /** points deducted from 100 (0 = good) */
  impact: number;
  detail: string;
}
export interface LocationQuality {
  level: QualityLevel; score: number; sampleCount: number;
  issues: string[]; maxGapMinutes: number; duplicateCount: number; impossibleJumps: number;
  /** factor-by-factor breakdown — the score is fully explainable from this list */
  factors: QualityFactor[];
  /** number of tracking sessions separated by gaps > maxGapMin */
  sessionCount: number;
  clockAnomalies: { duplicates: number; outOfOrder: number };
}

export function locationQuality(records: LocationRecord[], maxGapMin = DEFAULT_MAX_GAP_MIN): LocationQuality {
  const rawCount = records.length;
  const pts = records.map(toPt).filter((p): p is Pt => !!p).sort((a, b) => a.ts - b.ts);
  const clockAnomalies = countClockAnomalies(records);
  const factors: QualityFactor[] = [];
  const issues: string[] = [];
  let score = 100;
  const n = pts.length;

  if (n === 0) {
    return { level: "insufficient", score: 0, sampleCount: 0, issues: ["هیچ مشاهدهٔ معتبری ثبت نشده است"], maxGapMinutes: 0, duplicateCount: 0, impossibleJumps: 0, factors: [{ key: "empty", label: "نمونه", impact: 100, detail: "داده‌ای وجود ندارد" }], sessionCount: 0, clockAnomalies };
  }

  // 1) Sample count
  if (n < 5) { const impact = 40; score -= impact; factors.push({ key: "samples", label: "تعداد نمونه", impact, detail: `${n} مشاهده — حداقل ۵ مورد توصیه می‌شود` }); issues.push("نمونه‌های بسیار کم (کمتر از ۵ مشاهده)"); }
  else factors.push({ key: "samples", label: "تعداد نمونه", impact: 0, detail: `${n} مشاهده` });

  // 2) Invalid coordinate rows were dropped
  if (rawCount > n) { const impact = Math.min(20, (rawCount - n) * 5); score -= impact; factors.push({ key: "invalid", label: "ردیف‌های نامعتبر", impact, detail: `${rawCount - n} رکورد به دلیل مختصات/زمان نامعتبر نادیده گرفته شد` }); issues.push(`${rawCount - n} رکورد نامعتبر نادیده گرفته شد`); }

  // 3) Session gaps & impossible jumps
  let maxGap = 0, jumps = 0;
  const sessions = splitSessions(pts, maxGapMin);
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i].ts - pts[i - 1].ts) / 1000;
    if (dt <= 0) continue;
    const gapMin = dt / 60;
    if (gapMin > maxGap) maxGap = gapMin;
    const d = haversineM([pts[i - 1].lng, pts[i - 1].lat], [pts[i].lng, pts[i].lat]);
    if (d / dt > 60) jumps++; // > ~216 km/h — physically impossible for field operations
  }
  if (maxGap > maxGapMin) { const impact = Math.min(30, Math.round((maxGap - maxGapMin) * 2)); score -= impact; factors.push({ key: "gap", label: "شکاف داده", impact, detail: `${Math.round(maxGap)} دقیقه بدون مشاهده — این فاصله دلیلی بر حضور نیست` }); issues.push(`شکاف ${Math.round(maxGap)} دقیقه‌ای بدون داده`); }
  else factors.push({ key: "gap", label: "شکاف داده", impact: 0, detail: `حداکثر شکاف ${Math.round(maxGap)} دقیقه` });
  if (sessions.length > 1) issues.push(`ردپای موقعیت در ${sessions.length} نشست جدا دیده می‌شود`);
  if (jumps > 0) { const impact = Math.min(40, jumps * 8); score -= impact; factors.push({ key: "jumps", label: "پرش غیرممکن", impact, detail: `${jumps} پرش با سرعت > ۲۱۶ کیلومتر/ساعت` }); issues.push(`${jumps} پرش غیرممکن موقعیت`); }
  else factors.push({ key: "jumps", label: "پرش غیرممکن", impact: 0, detail: "پرشی دیده نشد" });

  // 4) Duplicate timestamps & clock anomalies
  const duplicates = clockAnomalies.duplicates;
  if (duplicates > 0) { const impact = Math.min(20, duplicates * 4); score -= impact; factors.push({ key: "duplicates", label: "timestamp تکراری", impact, detail: `${duplicates} مشاهده با زمان تکراری` }); issues.push(`${duplicates} مشاهده با timestamp تکراری`); }
  else factors.push({ key: "duplicates", label: "timestamp تکراری", impact: 0, detail: "تکراری وجود ندارد" });
  if (clockAnomalies.outOfOrder > 0) { const impact = Math.min(15, clockAnomalies.outOfOrder * 5); score -= impact; factors.push({ key: "clock", label: "ترتیب زمانی", impact, detail: `${clockAnomalies.outOfOrder} رکورد خارج از ترتیب زمانی` }); issues.push(`${clockAnomalies.outOfOrder} رکورد خارج از ترتیب زمانی`); }

  // 5) Accuracy availability & quality — missing accuracy is NEVER good accuracy
  const accs = pts.map(p => p.accuracy).filter((a): a is number => a != null);
  if (accs.length === 0) {
    score = Math.min(score - 15, 70); // capped below "high"
    factors.push({ key: "accuracy", label: "دقت GPS", impact: 15, detail: "دقت در هیچ مشاهده‌ای ثبت نشده — سقف اطمینان «متوسط» است" });
    issues.push("دقت GPS در هیچ مشاهده‌ای ثبت نشده");
  } else {
    const avg = accs.reduce((s, a) => s + a, 0) / accs.length;
    const missingRatio = 1 - accs.length / n;
    let impact = 0;
    if (avg > 50) impact += 15;
    if (missingRatio > 0.3) impact += 10;
    if (impact > 0) { score -= impact; factors.push({ key: "accuracy", label: "دقت GPS", impact, detail: `میانگین دقت ${Math.round(avg)} متر${missingRatio > 0.3 ? `، ${Math.round(missingRatio * 100)}٪ نمونه‌ها بدون دقت` : ""}` }); issues.push(avg > 50 ? "میانگین دقت GPS بدتر از ۵۰ متر" : "دقت در بیش از ۳۰٪ نمونه‌ها ثبت نشده"); }
    else factors.push({ key: "accuracy", label: "دقت GPS", impact: 0, detail: `میانگین دقت ${Math.round(avg)} متر` });
  }

  // 6) Speed availability — missing speed is NOT zero speed
  const speedsKnown = pts.filter(p => p.speed != null).length;
  if (speedsKnown === 0) { const impact = 5; score -= impact; factors.push({ key: "speed", label: "سرعت", impact, detail: "سرعت در هیچ نمونه‌ای ثبت نشده" }); issues.push("سرعت در هیچ نمونه‌ای ثبت نشده (عدم ثبت ≠ توقف)"); }

  // 7) Source mix — coarse network fixes are weaker evidence
  const networkCount = pts.filter(p => p.source === "network").length;
  if (networkCount > 0 && networkCount === n) { const impact = 10; score -= impact; factors.push({ key: "source", label: "منبع داده", impact, detail: "تمام نمونه‌ها از GPS تقریبی شبکه گرفته شده‌اند" }); issues.push("تمام نمونه‌ها GPS تقریبی شبکه هستند"); }

  score = Math.max(0, Math.min(100, Math.round(score)));
  let level: QualityLevel = score >= 80 ? "high" : score >= 60 ? "medium" : score >= 35 ? "low" : "insufficient";
  if (accs.length === 0 && level === "high") level = "medium"; // never "high" without accuracy evidence
  return { level, score, sampleCount: n, issues, maxGapMinutes: Math.round(maxGap), duplicateCount: duplicates, impossibleJumps: jumps, factors, sessionCount: sessions.length, clockAnomalies };
}

/** nearest customer (by id → its coords) within maxM, or null — for stop classification hints */
export function nearestCustomer<T extends { id: string; lat: number | null; lng: number | null }>(
  stop: { lat: number; lng: number }, customers: T[], maxM = 150,
): { customer: T; distanceM: number } | null {
  let best: { customer: T; distanceM: number } | null = null;
  for (const c of customers) {
    if (c.lat == null || c.lng == null) continue;
    const d = haversineM([stop.lng, stop.lat], [c.lng, c.lat]);
    if (d <= maxM && (!best || d < best.distanceM)) best = { customer: c, distanceM: Math.round(d) };
  }
  return best;
}
