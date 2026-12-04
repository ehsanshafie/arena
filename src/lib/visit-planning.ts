import * as jalaali from "jalaali-js";
import { ATTENDANCE_TIMEZONE, tehranDateKey } from "@/lib/attendance";
import type { Customer, User, VisitPlanningAccess } from "@/lib/types";

export const defaultPlanningAccess: VisitPlanningAccess = { mode: "all", territoryIds: [], customerIds: [] };
export function canPlanCustomer(visitor: User, customer: Customer): boolean {
  const policy = visitor.visitPlanningAccess ?? defaultPlanningAccess;
  if (policy.mode === "all") return true;
  if (policy.mode === "assigned") return customer.assignedVisitorId === visitor.id || (!!customer.territoryId && visitor.territoryIds.includes(customer.territoryId));
  return policy.customerIds.includes(customer.id) || (!!customer.territoryId && policy.territoryIds.includes(customer.territoryId));
}
export function isInsideVisitorTerritory(visitor: User, customer: Customer): boolean | null { return !customer.territoryId || !visitor.territoryIds.length ? null : visitor.territoryIds.includes(customer.territoryId); }
export function shiftDay(key: string, amount: number): string {
  const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + amount); return d.toISOString().slice(0, 10);
}
export function isDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = new Date(`${key}T12:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}
export function jalaliMonth(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return jalaali.toJalaali(year, month, day);
}
export function jalaliMonthDays(jy: number, jm: number) {
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, 1);
  const first = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
  const offset = (new Date(`${first}T12:00:00Z`).getUTCDay() + 1) % 7;
  const length = jalaali.jalaaliMonthLength(jy, jm);
  return { first, last: shiftDay(first, length - 1), cells: Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => shiftDay(first, i - offset)) };
}
/** Convert a wall clock in the business timezone to an instant, reject nonexistent local times. */
export function businessTimeToIso(date: string, time: string): string | null {
  if (!isDateKey(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [y, m, d] = date.split("-").map(Number), [h, min] = time.split(":").map(Number);
  const target = Date.UTC(y, m - 1, d, h, min);
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: ATTENDANCE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  let result = target;
  for (let i = 0; i < 3; i++) {
    const p = Object.fromEntries(formatter.formatToParts(new Date(result)).map(x => [x.type, x.value]));
    result += target - Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  }
  const resultDate = new Date(result);
  const parts = Object.fromEntries(formatter.formatToParts(resultDate).map(x => [x.type, x.value]));
  return tehranDateKey(resultDate) === date && `${parts.hour}:${parts.minute}` === time ? resultDate.toISOString() : null;
}
