import { describe, expect, it } from "vitest";
import {
  canIssueFromWarehouse, canMarkDelivered, computeSettlement, fulfilmentState, isQuotationExpired,
  pendingAccounting, pendingWarehouse, quotationDaysLeft, quotationExpiry, unsettledConfirmed, validateShipment,
} from "@/lib/order-fulfilment";
import type { Order, PaymentDocument } from "@/lib/types";

const payment = (over: Partial<PaymentDocument>): PaymentDocument => ({
  id: `p-${Math.random().toString(36).slice(2, 8)}`, kind: "receipt", amount: 1_000_000,
  receivedAt: "2026-12-01T09:00:00.000Z", dueDate: null, reference: null, notes: "",
  status: "cleared", registeredBy: "user-gm-01", registeredAt: "2026-12-01T09:00:00.000Z",
  verifiedBy: null, verifiedAt: null, ...over,
});

const order = (over: Partial<Order>): Order => ({
  id: "order-1", code: "CH-10001", customerId: "cust-0001", visitorId: "user-vis-01", visitId: null,
  items: [], total: 10_000_000, status: "processing", notes: "", gifts: [], paymentMethod: "transfer",
  createdAt: "2026-12-01T08:00:00.000Z", approvedAt: "2026-12-01T09:00:00.000Z", rejectedReason: null,
  ...over,
});

describe("settlement", () => {
  it("counts cleared money and ignores bounced cheques", () => {
    const settlement = computeSettlement(order({
      payments: [
        payment({ amount: 4_000_000, status: "cleared" }),
        payment({ kind: "cheque", amount: 3_000_000, status: "bounced" }),
      ],
    }));
    expect(settlement.paid).toBe(4_000_000);
    expect(settlement.pending).toBe(0);
    expect(settlement.remaining).toBe(6_000_000);
    expect(settlement.settled).toBe(false);
  });

  it("treats a pending cheque as covered but not settled", () => {
    const settlement = computeSettlement(order({ payments: [payment({ kind: "cheque", amount: 10_000_000, status: "pending" })] }));
    expect(settlement.pending).toBe(10_000_000);
    expect(settlement.remaining).toBe(0);
    expect(settlement.settled).toBe(false);
    expect(settlement.awaitingClearance).toBe(true);
  });

  it("is settled when cleared cash covers the total", () => {
    const settlement = computeSettlement(order({ payments: [payment({ amount: 10_000_000 })] }));
    expect(settlement.settled).toBe(true);
    expect(settlement.progress).toBe(1);
  });

  it("blocks delivery while money is missing or uncleared", () => {
    expect(canMarkDelivered(order({ payments: [] })).ok).toBe(false);
    expect(canMarkDelivered(order({ payments: [payment({ amount: 10_000_000, status: "pending" })] })).reason).toContain("در جریان");
    expect(canMarkDelivered(order({ payments: [payment({ amount: 10_000_000 })] })).ok).toBe(true);
  });

  it("flags confirmed orders that are still unsettled", () => {
    const orders = [
      order({ id: "a", status: "completed", payments: [] }),
      order({ id: "b", status: "completed", payments: [payment({ amount: 10_000_000 })] }),
      order({ id: "c", status: "pending_approval", payments: [] }),
    ];
    expect(unsettledConfirmed(orders).map(row => row.id)).toEqual(["a"]);
  });
});

describe("desk gates", () => {
  it("lets the warehouse issue only after accounting approved", () => {
    expect(canIssueFromWarehouse({ status: "approved" })).toBe(false);
    expect(canIssueFromWarehouse({ status: "accounting_approved" })).toBe(true);
  });

  it("splits the queues by desk", () => {
    const orders = [
      order({ id: "a", status: "approved" }),
      order({ id: "b", status: "accounting_approved" }),
      order({ id: "c", status: "warehouse_approved" }),
      order({ id: "d", status: "shipped" }),
    ];
    expect(pendingAccounting(orders).map(row => row.id)).toEqual(["a"]);
    expect(pendingWarehouse(orders).map(row => row.id)).toEqual(["b", "c"]);
  });

  it("tells each stage who must act next", () => {
    expect(fulfilmentState(order({ status: "approved" })).stage).toBe("finance");
    expect(fulfilmentState(order({ status: "processing" })).nextAction).toContain("ارسال");
    expect(fulfilmentState(order({ status: "shipped", payments: [] })).blocked).toContain("تسویه");
    expect(fulfilmentState(order({ status: "completed" })).nextAction).toBeNull();
  });
});

describe("shipping validation", () => {
  const base = { method: "van" as const, carrier: "وانت شرکت — محمدی", destination: "اصفهان، خیابان جی، پلاک ۱۲", vehiclePlate: "۱۲ ب ۳۴۵ ایران ۴۲" };
  it("accepts a complete van instruction", () => {
    expect(validateShipment(base)).toBeNull();
  });
  it("requires a plate for the company van", () => {
    expect(validateShipment({ ...base, vehiclePlate: "" })).toContain("پلاک");
  });
  it("requires a carrier, a destination and a tracking number where relevant", () => {
    expect(validateShipment({ ...base, carrier: "" })).toContain("الزامی");
    expect(validateShipment({ ...base, destination: "کم" })).toContain("مقصد");
    expect(validateShipment({ method: "freight", carrier: "باربری جی", destination: base.destination })).toContain("بارنامه");
    expect(validateShipment({ method: "pickup", carrier: "پیک آریا", destination: base.destination })).toBeNull();
  });
  it("rejects a malformed dispatch time", () => {
    expect(validateShipment({ ...base, dispatchTime: "25:00" })).toContain("ساعت");
  });
});

describe("quotation hold", () => {
  it("locks the price for the requested number of days", () => {
    const from = new Date("2026-12-04T08:00:00.000Z");
    const hold = { days: 7, expiresAt: quotationExpiry(from, 7), createdBy: "user-vis-01", createdAt: from.toISOString() };
    expect(quotationDaysLeft(hold, from)).toBe(7);
    expect(isQuotationExpired(hold, new Date("2026-12-10T08:00:00.000Z"))).toBe(false);
    expect(isQuotationExpired(hold, new Date("2026-12-12T08:00:00.000Z"))).toBe(true);
  });

  it("clamps absurd holds", () => {
    const from = new Date("2026-12-04T08:00:00.000Z");
    expect(quotationDaysLeft({ days: 1, expiresAt: quotationExpiry(from, 500), createdBy: "x", createdAt: from.toISOString() }, from)).toBe(90);
    expect(quotationDaysLeft({ days: 1, expiresAt: quotationExpiry(from, 0), createdBy: "x", createdAt: from.toISOString() }, from)).toBe(1);
  });

  it("surfaces an expired quotation as a blocker on the finance stage", () => {
    const state = fulfilmentState(order({
      status: "approved",
      quotation: { days: 5, expiresAt: "2026-11-01T08:00:00.000Z", createdBy: "user-vis-01", createdAt: "2026-10-27T08:00:00.000Z" },
    }), new Date("2026-12-04T08:00:00.000Z"));
    expect(state.blocked).toContain("مهلت");
    expect(state.quotationDaysLeft).toBeLessThan(0);
  });
});
