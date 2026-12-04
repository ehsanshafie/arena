import { describe, it, expect } from "vitest";
import { can, PERMISSION_MATRIX } from "@/lib/permissions";

describe("permission matrix", () => {
  it("general manager can do everything", () => {
    for (const p of PERMISSION_MATRIX.general_manager) expect(can("general_manager", p)).toBe(true);
  });
  it("supervisor cannot reset demo data or manage routes", () => {
    expect(can("sales_supervisor", "demo.reset")).toBe(false);
    expect(can("sales_supervisor", "routes.manage")).toBe(false);
    expect(can("sales_supervisor", "orders.approve")).toBe(true);
  });
  it("operations manager manages operations and products but not orders approval", () => {
    expect(can("operations_manager", "routes.manage")).toBe(true);
    expect(can("operations_manager", "attendance.manage")).toBe(true);
    expect(can("operations_manager", "products.manage")).toBe(true);
    expect(can("sales_supervisor", "products.manage")).toBe(false);
    expect(can("visitor", "products.manage")).toBe(false);
    expect(can("operations_manager", "orders.approve")).toBe(false);
  });
  it("null role has no permissions", () => {
    expect(can(null, "dashboard.view")).toBe(false);
  });
});
