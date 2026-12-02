import { describe, it, expect } from "vitest";
import { toFaDigits, formatToman, haversineKm } from "@/lib/format";

describe("formatting", () => {
  it("converts digits to Persian", () => {
    expect(toFaDigits(1234567)).toBe("۱۲۳۴۵۶۷");
  });
  it("formats Toman currency", () => {
    expect(formatToman(1250000)).toContain("تومان");
    expect(formatToman(2500000000, true)).toContain("میلیارد");
  });
  it("computes haversine distance", () => {
    const d = haversineKm({ lat: 32.6546, lng: 51.668 }, { lat: 32.633, lng: 51.66 });
    expect(d).toBeGreaterThan(2); expect(d).toBeLessThan(4);
  });
});
