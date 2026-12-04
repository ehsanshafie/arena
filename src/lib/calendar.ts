import { tehranDateKey } from "@/lib/attendance";

/** Return the seven local calendar dates for an Iranian week (Saturday through Friday). */
export function iranianWeekDays(now: Date = new Date()): Date[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const daysSinceSaturday = (start.getDay() + 1) % 7;
  start.setDate(start.getDate() - daysSinceSaturday);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

/** Iranian week as business-date keys, independent of the browser timezone. */
export function businessWeekDays(now: Date = new Date()): string[] {
  const date = tehranDateKey(now);
  const noon = new Date(`${date}T12:00:00Z`);
  noon.setUTCDate(noon.getUTCDate() - (noon.getUTCDay() + 1) % 7);
  return Array.from({length:7}, (_, index) => {
    const day = new Date(noon); day.setUTCDate(day.getUTCDate() + index);
    return day.toISOString().slice(0,10);
  });
}
