// Pure outbox logic — no window/localStorage/fetch dependencies, fully unit-testable.
// The storage adapter lives in offline-outbox.ts; this module owns:
//  - crash recovery (items stuck in `syncing` past their lease → `pending`)
//  - exponential backoff with cap
//  - failure classification (network / 5xx / 4xx / unknown) and retryability
//  - due-check for scheduled retries
export type OutboxStatus = "pending" | "syncing" | "failed";
/** kinds the outbox can carry — only order.create / visit.complete / customer.note are wired end-to-end today */
export type OutboxKind = "order.create" | "visit.complete" | "customer.note";

export type OutboxFailureClass = "network" | "server_5xx" | "server_4xx" | "validation" | "unknown";

export interface OutboxCoreItem {
  id: string;
  kind: OutboxKind;
  clientRequestId: string;
  status: OutboxStatus;
  attempts: number;
  /** when a `syncing` lease expires — set when flush marks the item syncing */
  syncStartedAt: string | null;
  /** earliest time the item becomes eligible for another flush attempt */
  nextAttemptAt: string | null;
  failureClass: OutboxFailureClass | null;
  /** last error message (Persian, user-facing) */
  lastError: string | null;
}

/** how long a `syncing` marker may live before it's considered an interrupted attempt (crash/tab-kill) */
export const SYNC_LEASE_MS = 60_000;
export const MAX_ATTEMPTS = 8;
export const BASE_BACKOFF_MS = 5_000;
export const MAX_BACKOFF_MS = 15 * 60_000;

/** Exponential backoff: base × 2^(attempts-1), capped. attempts is 1-based (1st failure → base). */
export function nextBackoffMs(attempts: number, baseMs = BASE_BACKOFF_MS, capMs = MAX_BACKOFF_MS): number {
  const exp = Math.max(0, attempts - 1);
  const ms = baseMs * Math.pow(2, exp);
  return Math.min(capMs, Math.round(ms));
}

export interface FailureInfo { cls: OutboxFailureClass; retryable: boolean; message: string }

/** Classify an unknown error from the sender. Non-retryable ⇒ goes straight to `failed`. */
export function classifyFailure(err: unknown): FailureInfo {
  // structured shape produced by src/infrastructure/api/client.ts (ApiError) or raw fetch failures
  const e = err as { status?: number; code?: string; message?: string; name?: string } | null | undefined;
  const status = typeof e?.status === "number" ? e.status : undefined;
  const code = e?.code ?? "";
  const message = e?.message ?? (err instanceof Error ? err.message : "خطای ناشناخته");

  if (status === 0 || code === "NETWORK_ERROR" || e?.name === "TypeError" || /fetch|network|failed to fetch/i.test(message)) {
    return { cls: "network", retryable: true, message: message || "اتصال اینترنت برقرار نیست" };
  }
  if (status !== undefined && status >= 500) return { cls: "server_5xx", retryable: true, message };
  if (status === 422 || code === "VALIDATION_ERROR" || code === "GIFT_NOT_ELIGIBLE" || code === "MANUAL_GIFT_REASON_REQUIRED") {
    return { cls: "validation", retryable: false, message };
  }
  if (status !== undefined && status >= 400) return { cls: "server_4xx", retryable: false, message }; // e.g. CREDIT_LIMIT_EXCEEDED, DISCOUNT_LIMIT_EXCEEDED — not retryable without user action
  return { cls: "unknown", retryable: true, message };
}

/** true when a `syncing` lease is older than the lease window (interrupted attempt). */
export function leaseExpired(syncStartedAt: string | null, nowMs: number, leaseMs = SYNC_LEASE_MS): boolean {
  if (!syncStartedAt) return true; // no start timestamp — cannot prove in-flight, recover it
  const started = Date.parse(syncStartedAt);
  if (!Number.isFinite(started)) return true;
  return nowMs - started > leaseMs;
}

/**
 * Crash recovery: any `syncing` item whose lease expired returns to `pending`
 * (attempts preserved) so the next flush retries it. Never deletes or hides records.
 */
export function recoverStuck<T extends OutboxCoreItem>(items: T[], nowMs: number, leaseMs = SYNC_LEASE_MS): { items: T[]; recovered: number } {
  let recovered = 0;
  const out = items.map(it => {
    if (it.status === "syncing" && leaseExpired(it.syncStartedAt, nowMs, leaseMs)) {
      recovered++;
      return { ...it, status: "pending" as const, syncStartedAt: null, lastError: "بازیابی خودکار: تلاش قبلی وسط کار متوقف شد" };
    }
    return it;
  });
  return { items: out, recovered };
}

/** Is this item eligible for a flush attempt right now? (failed items are manual-retry only) */
export function isDue(item: OutboxCoreItem, nowMs: number): boolean {
  if (item.status !== "pending") return false;
  if (!item.nextAttemptAt) return true;
  const t = Date.parse(item.nextAttemptAt);
  return !Number.isFinite(t) || t <= nowMs;
}

/** Apply the result of a failed send attempt. */
export function applyFailure<T extends OutboxCoreItem>(item: T, info: FailureInfo, nowMs: number, maxAttempts = MAX_ATTEMPTS): T {
  const attempts = item.attempts + 1;
  const retryable = info.retryable && attempts < maxAttempts;
  return {
    ...item,
    attempts,
    failureClass: info.cls,
    status: retryable ? "pending" : "failed",
    syncStartedAt: null,
    nextAttemptAt: retryable ? new Date(nowMs + nextBackoffMs(attempts)).toISOString() : null,
    lastError: info.message,
  };
}
