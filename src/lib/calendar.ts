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
