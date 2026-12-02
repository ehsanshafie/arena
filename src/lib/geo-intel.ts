// Location intelligence: stop detection & trust scoring (pure, unit-tested).
import { haversineM } from "@/infrastructure/maps/geo";
import type { LocationRecord } from "./types";

export interface StopRule {
  radiusM: number;        // all points of a stop must stay within this radius of the anchor
  minDurationSec: number; // minimum dwell to qualify as a stop
  minSamples: number;     // at least this many observations
  maxAccuracyM: number;   // ignore samples worse than this (when accuracy known)
}
export const DEFAULT_STOP_RULE: StopRule = { radiusM: 60, minDurationSec: 5 * 60, minSamples: 3, maxAccuracyM: 100 };

export interface DetectedStop {
  startTs: string; endTs: string; durationSec: number;
  lat: number; lng: number; samples: number;
  avgAccuracyM: number | null; avgSpeedKmh: number | null;
  confidence: "high" | "medium" | "low";
}

interface Pt { ts: number; lat: number; lng: number; speed: number; accuracy?: number }
const toPt = (r: LocationRecord): Pt | null => {
  const ts = Date.parse(r.ts);
  if (!Number.isFinite(ts) || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) return null;
  return { ts, lat: r.lat, lng: r.lng, speed: r.speed ?? 0, accuracy: r.accuracyMeters };
};

export function detectStops(records: LocationRecord[], rule: StopRule = DEFAULT_STOP_RULE): DetectedStop[] {
  const pts = records.map(toPt).filter((p): p is Pt => !!p)
    .filter(p => p.accuracy == null || p.accuracy <= rule.maxAccuracyM)
    .sort((a, b) => a.ts - b.ts);
  const stops: DetectedStop[] = [];
  let i = 0;
  while (i < pts.length) {
    // anchor window: keep extending j while every point stays within radius of anchor point i
    let j = i;
    let sumLat = 0, sumLng = 0;
    while (j < pts.length) {
      sumLat += pts[j].lat; sumLng += pts[j].lng;
      const cLat = sumLat / (j - i + 1), cLng = sumLng / (j - i + 1);
      if (j > i && haversineM([cLng, cLat], [pts[j].lng, pts[j].lat]) > rule.radiusM) { sumLat -= pts[j].lat; sumLng -= pts[j].lng; break; }
      j++;
    }
    const k = j - 1; // last included index
    const n = k - i + 1;
    if (n >= rule.minSamples) {
      const durationSec = (pts[k].ts - pts[i].ts) / 1000;
      if (durationSec >= rule.minDurationSec) {
        let cLat = 0, cLng = 0, accSum = 0, accN = 0, spdSum = 0;
        for (let m = i; m <= k; m++) {
          cLat += pts[m].lat; cLng += pts[m].lng; spdSum += pts[m].speed;
          if (pts[m].accuracy != null) { accSum += pts[m].accuracy!; accN++; }
        }
        cLat /= n; cLng /= n;
        const avgAcc = accN ? accSum / accN : null;
        const avgSpd = spdSum / n;
        const confidence: DetectedStop["confidence"] =
          n >= 5 && (avgAcc ?? 30) <= 30 && avgSpd <= 3 ? "high" :
          n >= 3 && (avgAcc ?? 60) <= 60 ? "medium" : "low";
        stops.push({
          startTs: new Date(pts[i].ts).toISOString(), endTs: new Date(pts[k].ts).toISOString(),
          durationSec: Math.round(durationSec), lat: +cLat.toFixed(6), lng: +cLng.toFixed(6),
          samples: n, avgAccuracyM: avgAcc != null ? Math.round(avgAcc) : null,
          avgSpeedKmh: Math.round(avgSpd * 3.6), confidence,
        });
        i = k + 1;
        continue;
      }
    }
    i = Math.max(i + 1, k);
  }
  // merge adjacent stops split only by a brief outlier (gap < 10 min & within radius)
  const merged: DetectedStop[] = [];
  for (const s of stops) {
    const last = merged[merged.length - 1];
    if (last && Date.parse(s.startTs) - Date.parse(last.endTs) < 10 * 60_000
        && haversineM([last.lng, last.lat], [s.lng, s.lat]) <= rule.radiusM) {
      const dur = (Date.parse(s.endTs) - Date.parse(last.startTs)) / 1000;
      merged[merged.length - 1] = {
        ...last, endTs: s.endTs, durationSec: Math.round(dur),
        samples: last.samples + s.samples,
        confidence: last.confidence === "high" && s.confidence !== "low" ? "high" : last.confidence === "low" || s.confidence === "low" ? "low" : "medium",
      };
      continue;
    }
    merged.push(s);
  }
  return merged;
}

export type QualityLevel = "high" | "medium" | "low" | "insufficient";
export interface LocationQuality {
  level: QualityLevel; score: number; sampleCount: number;
  issues: string[]; maxGapMinutes: number; duplicateCount: number; impossibleJumps: number;
}

export function locationQuality(records: LocationRecord[], maxGapMin = 10): LocationQuality {
  const pts = records.map(toPt).filter((p): p is Pt => !!p).sort((a, b) => a.ts - b.ts);
  const issues: string[] = [];
  let score = 100;
  const n = pts.length;

  if (n === 0) return { level: "insufficient", score: 0, sampleCount: 0, issues: ["هیچ مشاهده‌ای ثبت نشده است"], maxGapMinutes: 0, duplicateCount: 0, impossibleJumps: 0 };
  if (n < 5) { score -= 40; issues.push("نمونه‌های بسیار کم (کمتر از ۵ مشاهده)"); }

  // duplicate timestamps
  let duplicates = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].ts === pts[i - 1].ts) duplicates++;
    if (duplicates > 0) { score -= duplicates * 4; issues.push(`${duplicates} مشاهده با timestamp تکراری`); }

  // gaps & impossible jumps
  let maxGap = 0; let jumps = 0;
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i].ts - pts[i - 1].ts) / 1000;
    if (dt <= 0) continue;
    const gapMin = dt / 60;
    if (gapMin > maxGap) maxGap = gapMin;
    const d = haversineM([pts[i - 1].lng, pts[i - 1].lat], [pts[i].lng, pts[i].lat]);
    const implied = d / dt; // m/s
    if (implied > 60) jumps++; // > ~216 km/h — physically impossible for our field ops
  }
  if (maxGap > maxGapMin) { score -= Math.min(30, Math.round((maxGap - maxGapMin) * 2)); issues.push(`شکاف ${Math.round(maxGap)} دقیقه‌ای بدون داده`); }
  if (jumps > 0) { score -= jumps * 8; issues.push(`${jumps} پرش غیرممکن موقعیت`); }

  // accuracy availability & quality
  const accs = pts.map(p => p.accuracy).filter((a): a is number => a != null);
  if (accs.length === 0) { score -= 10; issues.push("دقت GPS در هیچ مشاهده‌ای ثبت نشده"); }
  else {
    const avg = accs.reduce((s, a) => s + a, 0) / accs.length;
    if (avg > 50) { score -= 15; issues.push("میانگین دقت GPS بدتر از ۵۰ متر"); }
  }

  score = Math.max(0, Math.min(100, score));
  const level: QualityLevel = score >= 80 ? "high" : score >= 60 ? "medium" : score >= 35 ? "low" : "insufficient";
  return { level, score, sampleCount: n, issues, maxGapMinutes: Math.round(maxGap), duplicateCount: duplicates, impossibleJumps: jumps };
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
