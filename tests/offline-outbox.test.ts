// Integration test for the browser outbox adapter (fallback backend) with an in-memory window.
// Node has no window/localStorage — we stub them; indexedDB stays undefined so the localStorage fallback is exercised.
import { describe, it, expect, beforeEach, afterEach } from "vitest";

class MemoryStorage {
  private m = new Map<string, string>();
  failNext = false;
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { if (this.failNext) { this.failNext = false; throw new Error("QuotaExceeded"); } this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

const store = new MemoryStorage();

beforeEach(async () => {
  store.clear();
  (globalThis as Record<string, unknown>).window = {
    localStorage: store,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  // fresh module state per test (module caches nothing in globals except constants, but be safe)
  const mod = await import("@/lib/offline-outbox");
  await mod.outbox.remove("never"); // smoke path
});

afterEach(() => { delete (globalThis as Record<string, unknown>).window; });

describe("offline outbox (localStorage fallback)", () => {
  it("add → list → flush success removes the item", async () => {
    const { outbox, flushOutbox } = await import("@/lib/offline-outbox");
    const item = await outbox.add({ kind: "order.create", clientRequestId: "req-test-0000001", payload: { n: 1 } });
    expect((await outbox.list()).map(i => i.id)).toContain(item.id);
    const res = await flushOutbox(async () => ({ id: "srv-1" }), { force: true });
    expect(res.synced).toBe(1);
    expect(await outbox.list()).toHaveLength(0);
  });

  it("network failure keeps the item and records the failure class", async () => {
    const { outbox, flushOutbox } = await import("@/lib/offline-outbox");
    await outbox.add({ kind: "order.create", clientRequestId: "req-test-0000002", payload: {} });
    const err = Object.assign(new Error("Failed to fetch"), { status: 0 });
    const res = await flushOutbox(async () => { throw err; }, { force: true });
    expect(res.synced).toBe(0);
    const [item] = await outbox.list();
    expect(item.attempts).toBe(1);
    expect(item.failureClass).toBe("network");
    expect(item.status).toBe("pending"); // retryable — backoff scheduled
    expect(item.nextAttemptAt).toBeTruthy();
  });

  it("validation failure is non-retryable → straight to failed", async () => {
    const { outbox, flushOutbox } = await import("@/lib/offline-outbox");
    await outbox.add({ kind: "customer.note", clientRequestId: "req-test-0000003", payload: { customerId: "c1", note: "x" } });
    const err = Object.assign(new Error("invalid"), { status: 422, code: "VALIDATION_ERROR" });
    await flushOutbox(async () => { throw err; }, { force: true });
    const [item] = await outbox.list();
    expect(item.status).toBe("failed");
    expect(item.failureClass).toBe("validation");
  });

  it("storage failure surfaces as OutboxStorageError — never silently 'saved'", async () => {
    const { outbox, OutboxStorageError } = await import("@/lib/offline-outbox");
    store.failNext = true; // every setItem throws once
    await expect(outbox.add({ kind: "order.create", clientRequestId: "req-test-0000004", payload: {} })).rejects.toBeInstanceOf(OutboxStorageError);
  });

  it("retryNow clears the failure schedule", async () => {
    const { outbox, flushOutbox } = await import("@/lib/offline-outbox");
    const item = await outbox.add({ kind: "visit.complete", clientRequestId: "req-test-0000005", payload: { visitId: "v1" } });
    const err = Object.assign(new Error("boom"), { status: 500 });
    await flushOutbox(async () => { throw err; }, { force: true });
    await outbox.retryNow(item.id);
    const [after] = await outbox.list();
    expect(after.status).toBe("pending");
    expect(after.nextAttemptAt).toBeNull();
  });
});
