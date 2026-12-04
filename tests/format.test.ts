import { describe, it, expect } from "vitest";
import { toFaDigits, formatToman, haversineKm, formatJalali, formatTime } from "@/lib/format";

describe("formatting", () => {
  it("converts digits to Persian", () => {
    expect(toFaDigits(1234567)).toBe("۱۲۳۴۵۶۷");
  });
  it("formats Toman currency", () => {
    expect(formatToman(1250000)).toContain("تومان");
    expect(formatToman(2500000000, true)).toContain("میلیارد");
  });
  it("uses the organization timezone consistently across instant and date-only values", () => {
    expect(formatJalali("2026-12-03T20:30:00Z", true)).toBe("۱۴۰۵/۰۹/۱۳ - ۰۰:۰۰");
    expect(formatJalali("2026-12-04")).toBe("۱۴۰۵/۰۹/۱۳");
    expect(formatTime("2026-12-03T20:30:00Z")).toBe("۰۰:۰۰");
    expect(formatTime("invalid")).toBe("—");
    expect(formatJalali("2026-02-30")).toBe("—");
  });
  it("computes haversine distance", () => {
    const d = haversineKm({ lat: 32.6546, lng: 51.668 }, { lat: 32.633, lng: 51.66 });
    expect(d).toBeGreaterThan(2); expect(d).toBeLessThan(4);
  });
});
