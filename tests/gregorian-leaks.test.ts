// Guards the «everything visible must be Jalali» rule: no native Gregorian date
// inputs, no ICU formatters without a Persian calendar, no bare ISO dates in UI text.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const files: string[] = [];
const walk = (dir: string) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|tsx)$/.test(entry)) files.push(path);
  }
};
walk("src");

const read = (file: string) => readFileSync(file, "utf8");
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("no Gregorian dates reach the UI", () => {
  it("has no native date/datetime-local/month/week inputs", () => {
    const offenders = files.filter(file => /type="(date|datetime-local|month|week)"/.test(code(file)));
    expect(offenders).toEqual([]);
  });

  it("has no native time inputs either (locale 12-hour clocks leak AM/PM)", () => {
    const offenders = files.filter(file => /type="time"/.test(code(file)));
    expect(offenders).toEqual([]);
  });

  it("never formats dates with a plain fa-IR ICU formatter (it is Gregorian in ICU)", () => {
    const offenders: string[] = [];
    for (const file of files) {
      if (file.includes("lib/jalali") || file.includes("JalaliDatePicker")) continue;
      const source = code(file);
      // Only allow fa-IR when the options ask for ICU's Persian calendar.
      for (const match of source.matchAll(/new Intl\.DateTimeFormat\("fa-IR([^"-]*)"([^)]*)\)/g)) {
        const options = match[2] ?? "";
        const onlyTime = /hour:/.test(options) && !/year:|month:|day:|weekday:/.test(options);
        if (!onlyTime && !match[1].includes("ca-persian")) offenders.push(`${file}: ${match[0].slice(0, 90)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("uses the shared Jalali helpers instead of hand-rolled month names or ISO slicing in screens", () => {
    const monthArrays = files.filter(file => !file.includes("lib/jalali") && !file.startsWith("src/lib/") && /\[\s*"فروردین"\s*,/.test(code(file)));
    // the legacy planner helpers keep their own list; everything new must use lib/jalali
    expect(monthArrays.every(file => file.includes("visit-planning") || file.includes("calendar") || file.includes("VisitPlanner") || file.includes("EditVisitModal") || file.includes("ProjectCalendar"))).toBe(true);
    // shifting an ISO key by days is fine; deriving a *day key* from a Date is not
    expect(code("src/lib/analytics.ts")).not.toMatch(/new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
    expect(code("src/lib/analytics.ts")).toContain("formatJalaliDate");
  });

  it("renders the Jalali picker in every form that used to have a native date input", () => {
    const screens = [
      "src/app/(app)/attendance/page.tsx",
      "src/app/(app)/customers/[id]/page.tsx",
      "src/app/(app)/promotions/page.tsx",
      "src/app/(app)/routes/new/page.tsx",
      "src/app/(app)/tasks/page.tsx",
      "src/app/(app)/visits/[id]/page.tsx",
      "src/app/(app)/visits/page.tsx",
      "src/components/analytics/FilterBar.tsx",
      "src/components/map/Map360.tsx",
      "src/components/customers/CustomFieldsCard.tsx",
    ];
    for (const file of screens) expect(code(file)).toContain("JalaliDatePicker");
  });
});
