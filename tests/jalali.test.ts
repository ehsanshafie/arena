import { describe, expect, it } from "vitest";
import {
  JALALI_MONTHS, addJalaliMonths, formatJalaliDate, formatJalaliMonth, formatJalaliNumeric, fromJalali,
  jalaliMonthGrid, jalaliMonthLength, jalaliRelativeLabel, jalaliWeekday, jalaliWeekdayIndex, parseJalaliInput,
  shiftDateKey, startOfJalaliMonth, toJalali,
} from "@/lib/jalali";
import { resolveWindow } from "@/lib/analytics";

describe("jalali calendar helpers", () => {
  it("converts between ISO business days and Jalali parts", () => {
    expect(toJalali("2026-12-04")).toMatchObject({ jy: 1405, jm: 9, jd: 13 });
    expect(fromJalali(1405, 9, 13)).toBe("2026-12-04");
    expect(toJalali("2026-03-21")).toMatchObject({ jy: 1405, jm: 1, jd: 1 });
    // clamping instead of rolling into the next month
    expect(fromJalali(1405, 12, 31)).toBe(fromJalali(1405, 12, 30));
    expect(jalaliMonthLength(1405, 12)).toBe(29);
  });

  it("formats Persian dates with Persian digits and a Saturday-first week", () => {
    expect(formatJalaliDate("2026-12-04")).toBe("۱۳ آذر ۱۴۰۵");
    expect(formatJalaliDate("2026-12-04", { withYear: false })).toBe("۱۳ آذر");
    expect(formatJalaliNumeric("2026-12-04")).toBe("۱۴۰۵/۰۹/۱۳");
    expect(formatJalaliMonth("2026-12-04")).toBe("آذر ۱۴۰۵");
    expect(jalaliWeekday("2026-12-04")).toBe("جمعه");
    expect(jalaliWeekdayIndex("2026-12-05")).toBe(0); // Saturday
    expect(formatJalaliDate("2026-12-05", { weekday: true })).toBe("شنبه ۱۴ آذر ۱۴۰۵");
    expect(formatJalaliDate("not-a-date")).toBe("—");
  });

  it("builds a 6–7 week grid starting on Saturday with the Jalali month length", () => {
    const grid = jalaliMonthGrid(1405, 9);
    expect(grid.cells.length % 7).toBe(0);
    expect(jalaliWeekdayIndex(grid.cells[0])).toBe(0);
    expect(grid.cells).toContain("2026-12-04");
    const days = grid.cells.filter(cell => toJalali(cell).jm === 9 && toJalali(cell).jy === 1405);
    expect(days).toHaveLength(jalaliMonthLength(1405, 9));
    expect(grid.first).toBe("2026-11-22");
  });

  it("parses typed Persian and Latin-digit dates and rejects impossible days", () => {
    expect(parseJalaliInput("۱۴۰۵/۰۹/۱۳")).toEqual({ jy: 1405, jm: 9, jd: 13 });
    expect(parseJalaliInput("1405-9-1")).toEqual({ jy: 1405, jm: 9, jd: 1 });
    expect(parseJalaliInput("1405.09.13")).toEqual({ jy: 1405, jm: 9, jd: 13 });
    expect(parseJalaliInput("1405/12/30")).toBeNull();
    expect(parseJalaliInput("1405/13/01")).toBeNull();
    expect(parseJalaliInput("hello")).toBeNull();
  });

  it("moves between months and labels relative days", () => {
    expect(addJalaliMonths(1405, 12, 1)).toEqual({ jy: 1406, jm: 1 });
    expect(addJalaliMonths(1405, 1, -1)).toEqual({ jy: 1404, jm: 12 });
    expect(startOfJalaliMonth("2026-12-04")).toBe("2026-11-22");
    expect(jalaliRelativeLabel("2026-12-06", "2026-12-04")).toBe("۲ روز دیگر");
    expect(jalaliRelativeLabel("2026-12-04", "2026-12-04")).toBe("امروز");
    expect(jalaliRelativeLabel("2026-12-03", "2026-12-04")).toBe("دیروز");
    expect(shiftDateKey("2026-12-04", 27)).toBe("2026-12-31");
    expect(JALALI_MONTHS[8]).toBe("آذر");
  });
});

describe("analytics ranges respect the Iranian calendar", () => {
  const now = new Date("2026-12-04T08:00:00Z"); // 13 Azar 1405, a Friday
  it("uses Saturday-first weeks and Jalali month boundaries", () => {
    // week containing 2026-12-04 (Friday) runs Saturday 2026-11-28 .. Friday 2026-12-04
    expect(resolveWindow({ range: "this_week" }, now)).toMatchObject({ fromKey: "2026-11-28", toKey: "2026-12-04", days: 7 });
    expect(resolveWindow({ range: "last_week" }, now)).toMatchObject({ fromKey: "2026-11-21", toKey: "2026-11-27" });
    // Azar 1405 = 2026-11-22 .. 2026-12-21 (30 days)
    expect(resolveWindow({ range: "this_month" }, now)).toMatchObject({ fromKey: "2026-11-22", toKey: "2026-12-21", days: 30 });
    // Aban 1405 = 2026-10-23 .. 2026-11-21 (30 days)
    expect(resolveWindow({ range: "last_month" }, now)).toMatchObject({ fromKey: "2026-10-23", toKey: "2026-11-21", days: 30 });
    // 1405 starts 2026-03-21
    expect(resolveWindow({ range: "this_year" }, now)).toMatchObject({ fromKey: "2026-03-21", toKey: "2026-12-04" });
  });
});
