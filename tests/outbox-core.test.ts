import { describe, it, expect } from "vitest";
import {
  nextBackoffMs, classifyFailure, leaseExpired, recoverStuck, isDue, applyFailure,
  type OutboxCoreItem,
} from "@/lib/outbox-core";

const item = (over: Partial<OutboxCoreItem> = {}): OutboxCoreItem => ({
  id: "ob-1", kind: "order.create", clientRequestId: "req-test-12345678",
  status: "pending", attempts: 0, syncStartedAt: null, nextAttemptAt: null,
  failureClass: null, lastError: null, ...over,
});

describe("outbox-core / backoff", () => {
  it("grows exponentially and caps", () => {
    expect(nextBackoffMs(1, 1000, 60_000)).toBe(1000);
    expect(nextBackoffMs(2, 1000, 60_000)).toBe(2000);
    expect(nextBackoffMs(3, 1000, 60_000)).toBe(4000);
    expect(nextBackoffMs(20, 1000, 60_000)).toBe(60_000); // capped
  });
});

describe("outbox-core / failure classification", () => {
  it("network & 5xx are retryable; 4xx/validation are not", () => {
    expect(classifyFailure({ status: 0, code: "NETWORK_ERROR", message: "fetch failed" }).retryable).toBe(true);
    expect(classifyFailure(new TypeError("fetch failed")).cls).toBe("network");
    expect(classifyFailure({ status: 503, message: "unavailable" }).cls).toBe("server_5xx");
    expect(classifyFailure({ status: 503, message: "unavailable" }).retryable).toBe(true);
    expect(classifyFailure({ status: 409, code: "CREDIT_LIMIT_EXCEEDED", message: "سقف اعتبار" }).retryable).toBe(false);
    expect(classifyFailure({ status: 422, code: "GIFT_NOT_ELIGIBLE", message: "هدیه" }).cls).toBe("validation");
    expect(classifyFailure({ status: 422, code: "VALIDATION_ERROR", message: "bad" }).retryable).toBe(false);
  });
});

describe("outbox-core / crash recovery", () => {
  const t0 = Date.parse("2026-12-02T10:00:00.000Z");

  it("syncing item with an expired lease returns to pending (never lost, never stuck)", () => {
    const stuck = item({ status: "syncing", syncStartedAt: new Date(t0).toISOString(), attempts: 2 });
    const { items, recovered } = recoverStuck([stuck], t0 + 61_000, 60_000);
    expect(recovered).toBe(1);
    expect(items[0].status).toBe("pending");
    expect(items[0].attempts).toBe(2); // attempts preserved — no infinite free retries
    expect(items[0].lastError).toBeTruthy();
  });

  it("fresh syncing lease is left alone; missing start recovers safely", () => {
    const fresh = item({ status: "syncing", syncStartedAt: new Date(t0 + 30_000).toISOString() });
    expect(recoverStuck([fresh], t0 + 30_500, 60_000).recovered).toBe(0);
    const noStart = item({ status: "syncing", syncStartedAt: null });
    expect(recoverStuck([noStart], t0, 60_000).recovered).toBe(1);
    expect(leaseExpired(null, t0)).toBe(true);
    expect(leaseExpired(new Date(t0).toISOString(), t0 + 10_000)).toBe(false);
  });

  it("recovered items become eligible for a new attempt; failed items wait for manual retry", () => {
    const t = t0 + 120_000;
    expect(isDue(item({ status: "pending" }), t)).toBe(true);
    expect(isDue(item({ status: "pending", nextAttemptAt: new Date(t + 5_000).toISOString() }), t)).toBe(false);
    expect(isDue(item({ status: "pending", nextAttemptAt: new Date(t - 5_000).toISOString() }), t)).toBe(true);
    expect(isDue(item({ status: "failed" }), t)).toBe(false); // manual retry only
  });
});

describe("outbox-core / failure application", () => {
  const t0 = Date.parse("2026-12-02T10:00:00.000Z");

  it("retryable failure → pending with backoff; non-retryable → failed immediately", () => {
    const first = applyFailure(item({ attempts: 0 }), { cls: "network", retryable: true, message: "قطع شبکه" }, t0, 8);
    expect(first.status).toBe("pending");
    expect(first.attempts).toBe(1);
    expect(Date.parse(first.nextAttemptAt!)).toBeGreaterThan(t0);

    const hard = applyFailure(item({ attempts: 0 }), { cls: "server_4xx", retryable: false, message: "409" }, t0, 8);
    expect(hard.status).toBe("failed");
    expect(hard.nextAttemptAt).toBeNull();
  });

  it("hitting the attempt cap moves the item to failed (nothing loops forever)", () => {
    const atCap = applyFailure(item({ attempts: 7 }), { cls: "server_5xx", retryable: true, message: "503" }, t0, 8);
    expect(atCap.status).toBe("failed");
    expect(atCap.attempts).toBe(8);
  });
});
