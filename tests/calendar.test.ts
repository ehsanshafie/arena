import { describe, expect, it } from "vitest";
import { iranianWeekDays, businessWeekDays } from "@/lib/calendar";

describe("Iranian week calendar", () => {
  it("uses the Tehran business day at UTC midnight boundaries", () => {
    expect(businessWeekDays(new Date("2026-12-04T21:00:00Z"))[0]).toBe("2026-12-05");
    expect(businessWeekDays(new Date("2026-12-04T20:00:00Z"))[0]).toBe("2026-11-28");
  });
  it("starts on the Saturday at or before a mid-week date", () => {
    const days = iranianWeekDays(new Date(2026, 11, 3, 12)); // Thursday, 3 December
    expect(days).toHaveLength(7);
    expect(days[0].getDay()).toBe(6);
    expect(days[0].getFullYear()).toBe(2026);
    expect(days[0].getMonth()).toBe(10);
    expect(days[0].getDate()).toBe(28);
    expect(days[6].getDay()).toBe(5);
    expect(days[6].getMonth()).toBe(11);
    expect(days[6].getDate()).toBe(4);
  });

  it("keeps Saturday as the first day and uses the previous Saturday for Sunday", () => {
    expect(iranianWeekDays(new Date(2026, 10, 28, 12))[0].getDate()).toBe(28);
    const sundayWeek = iranianWeekDays(new Date(2026, 10, 29, 12));
    expect(sundayWeek[0].getDate()).toBe(28);
    expect(sundayWeek[0].getDay()).toBe(6);
  });
});
