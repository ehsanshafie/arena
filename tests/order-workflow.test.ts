import { describe, expect, it } from "vitest";
import { appendOrderStatusHistory, canTransitionOrder, nextOrderStatus } from "@/lib/order-workflow";
import type { Order } from "@/lib/types";

const baseOrder: Pick<Order, "status" | "createdAt" | "visitorId" | "statusHistory"> = {
  status: "pending_approval", createdAt: "2026-12-01T08:00:00.000Z", visitorId: "user-vis-01", statusHistory: undefined,
};

describe("order lifecycle", () => {
  it("walks submit → approve → finance → warehouse → prepare → ship → deliver", () => {
    expect(canTransitionOrder("draft", "pending_approval")).toBe(true);
    expect(canTransitionOrder("pending_approval", "approved")).toBe(true);
    expect(canTransitionOrder("approved", "accounting_approved")).toBe(true);
    expect(canTransitionOrder("accounting_approved", "warehouse_approved")).toBe(true);
    expect(canTransitionOrder("warehouse_approved", "processing")).toBe(true);
    expect(canTransitionOrder("warehouse_approved", "shipped")).toBe(true);
    expect(canTransitionOrder("processing", "shipped")).toBe(true);
    expect(canTransitionOrder("shipped", "completed")).toBe(true);
    expect(nextOrderStatus("processing")).toBe("shipped");
    expect(nextOrderStatus("completed")).toBeNull();
  });

  it("keeps the two desks non-skippable", () => {
    expect(canTransitionOrder("approved", "warehouse_approved")).toBe(false);
    expect(canTransitionOrder("approved", "processing")).toBe(false);
    expect(canTransitionOrder("accounting_approved", "processing")).toBe(false);
    expect(canTransitionOrder("processing", "completed")).toBe(false); // delivery follows shipping
    expect(canTransitionOrder("shipped", "cancelled")).toBe(true); // goods can come back
  });

  it("does not allow skipping approval/fulfillment stages or reopening terminal orders", () => {
    expect(canTransitionOrder("pending_approval", "processing")).toBe(false);
    expect(canTransitionOrder("approved", "completed")).toBe(false);
    expect(canTransitionOrder("completed", "cancelled")).toBe(false);
    expect(canTransitionOrder("rejected", "approved")).toBe(false);
    expect(canTransitionOrder("cancelled", "pending_approval")).toBe(false);
  });

  it("appends an actor and note while preserving an existing history", () => {
    const first = appendOrderStatusHistory(baseOrder, "approved", { id: "user-gm-01", name: "مدیر عامل" }, "2026-12-01T09:00:00.000Z");
    const next = appendOrderStatusHistory({ ...baseOrder, status: "approved", statusHistory: first }, "processing", { id: "user-ops-01", name: "مدیر عملیات" }, "2026-12-01T10:00:00.000Z", "آماده‌سازی شد");
    expect(next.map(event => event.status)).toEqual(["pending_approval", "approved", "processing"]);
    expect(next[2]).toMatchObject({ userId: "user-ops-01", userName: "مدیر عملیات", note: "آماده‌سازی شد" });
  });
});
