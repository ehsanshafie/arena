import { describe, expect, it } from "vitest";
import { appendOrderStatusHistory, canTransitionOrder } from "@/lib/order-workflow";
import type { Order } from "@/lib/types";

const baseOrder: Pick<Order, "status" | "createdAt" | "visitorId" | "statusHistory"> = {
  status: "pending_approval", createdAt: "2026-12-01T08:00:00.000Z", visitorId: "user-vis-01", statusHistory: undefined,
};

describe("order lifecycle", () => {
  it("allows the intended submit, approve, prepare and deliver sequence", () => {
    expect(canTransitionOrder("draft", "pending_approval")).toBe(true);
    expect(canTransitionOrder("pending_approval", "approved")).toBe(true);
    expect(canTransitionOrder("approved", "processing")).toBe(true);
    expect(canTransitionOrder("processing", "completed")).toBe(true);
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
