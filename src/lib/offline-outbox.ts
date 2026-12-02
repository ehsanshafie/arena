// Outbox pattern for unreliable field networks.
// Explicit states — a locally saved order is NEVER presented as synced.
// Persisted in localStorage (demo scale: order payloads only) with:
//  - crash recovery: `syncing` items whose lease expired return to `pending` on next access
//  - exponential backoff with a cap; non-retryable failures go to `failed` (manual retry only)
//  - failure classification (network / server_5xx / server_4xx / validation)
//  - multi-tab mutual exclusion via a best-effort lock + BroadcastChannel notification
//  - persistence failure ⇒ `add()` THROWS `OutboxStorageError` — the caller must then show an
//    explicit error and must NOT claim the order was saved.
//  - Dependencies (attachments, visit events, notes…) can reuse the same core; only order.create is wired today.
import {
  type OutboxFailureClass, type OutboxStatus, SYNC_LEASE_MS, MAX_ATTEMPTS,
  classifyFailure, recoverStuck, isDue, applyFailure,
} from "./outbox-core";

export type { OutboxStatus };

const KEY = "cheraghestan:outbox:v1";
const LOCK_KEY = "cheraghestan:outbox:lock:v1";
const CHANNEL = "cheraghestan:outbox";
const LOCK_TTL_MS = 45_000;

const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export interface OutboxItem {
  id: string; kind: "order.create"; clientRequestId: string;
  payload: Record<string, unknown>;
  status: OutboxStatus; attempts: number;
  createdAt: string; lastError: string | null;
  /** when a `syncing` lease expires (crash recovery marker) */
  syncStartedAt: string | null;
  /** earliest eligible retry time (exponential backoff) */
  nextAttemptAt: string | null;
  failureClass: OutboxFailureClass | null;
}
export const OUTBOX_STATUS_LABELS: Record<OutboxStatus, string> = {
  pending: "در انتظار همگام‌سازی", syncing: "در حال ارسال…", failed: "ارسال ناموفق — تلاش مجدد لازم است",
};

export class OutboxStorageError extends Error {
  constructor(message: string) { super(message); this.name = "OutboxStorageError"; }
}

const nowMs = () => Date.now();

const read = (): OutboxItem[] => {
  try {
    const raw = window.localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    // backfill fields introduced in v2 for items persisted by the old build
    return arr.map(i => ({
      syncStartedAt: null, nextAttemptAt: null, failureClass: null, lastError: null, ...i,
    })) as OutboxItem[];
  } catch {
    return [];
  }
};

const write = (items: OutboxItem[]) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
    window.dispatchEvent(new Event("cheraghestan:outbox"));
    try { const ch = new BroadcastChannel(CHANNEL); ch.postMessage({ type: "changed" }); ch.close(); } catch { /* BroadcastChannel unavailable — storage event still syncs */ }
  } catch (err) {
    throw new OutboxStorageError(err instanceof Error ? err.message : "ذخیرهٔ محلی با خطا مواجه شد");
  }
};

/** crash recovery baked into every read path */
const readRecovered = (): OutboxItem[] => {
  const { items, recovered } = recoverStuck(read(), nowMs(), SYNC_LEASE_MS);
  if (recovered > 0) {
    try { window.localStorage.setItem(KEY, JSON.stringify(items)); window.dispatchEvent(new Event("cheraghestan:outbox")); }
    catch { /* best effort — next flush recovers again */ }
  }
  return items;
};

export const outbox = {
  list(): OutboxItem[] { if (typeof window === "undefined") return []; return readRecovered(); },
  add(item: Omit<OutboxItem, "id" | "createdAt" | "status" | "attempts" | "lastError" | "syncStartedAt" | "nextAttemptAt" | "failureClass">): OutboxItem {
    if (typeof window === "undefined") throw new OutboxStorageError("Outbox requires a browser environment");
    const full: OutboxItem = {
      ...item,
      id: `ob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(), status: "pending", attempts: 0, lastError: null,
      syncStartedAt: null, nextAttemptAt: null, failureClass: null,
    };
    const items = [...read(), full]; // add() must not re-order existing records
    write(items); // throws OutboxStorageError on failure — caller must NOT show success
    return full;
  },
  mark(id: string, patch: Partial<OutboxItem>) {
    const items = read().map(i => (i.id === id ? { ...i, ...patch } : i));
    write(items);
  },
  /** manual retry: failed → pending (clears schedule) — user explicitly asked to retry */
  retryNow(id: string) { outbox.mark(id, { status: "pending", nextAttemptAt: null, failureClass: null }); },
  retryAllFailed() {
    const items = read().map(i => i.status === "failed" ? { ...i, status: "pending" as const, nextAttemptAt: null, failureClass: null } : i);
    write(items);
  },
  remove(id: string) { write(read().filter(i => i.id !== id)); },
  pendingCount(): number { return readRecovered().length; },
  /** storage availability probe for the order form (never claim "saved" if this fails) */
  storageAvailable(): boolean {
    try { const k = `${KEY}:probe`; window.localStorage.setItem(k, "1"); window.localStorage.removeItem(k); return true; }
    catch { return false; }
  },
};

export interface FlushResult { synced: number; failed: number; skipped: boolean; deferred: number }

/** Acquire the cross-tab flush lock. Lock expires after LOCK_TTL_MS (crash-safe). */
function acquireLock(): boolean {
  try {
    const raw = window.localStorage.getItem(LOCK_KEY);
    if (raw) {
      const lock = JSON.parse(raw) as { tabId: string; until: number };
      if (lock && lock.tabId !== TAB_ID && typeof lock.until === "number" && lock.until > nowMs()) return false;
    }
    window.localStorage.setItem(LOCK_KEY, JSON.stringify({ tabId: TAB_ID, until: nowMs() + LOCK_TTL_MS }));
    return true;
  } catch { return true; /* lock best-effort — BroadcastChannel still de-dups UI */ }
}
const releaseLock = () => { try { const raw = window.localStorage.getItem(LOCK_KEY); const lock = raw ? JSON.parse(raw) : null; if (lock?.tabId === TAB_ID) window.localStorage.removeItem(LOCK_KEY); } catch { /* ignore */ } };

/**
 * Flush queued items through the sender. `force` retries even items not yet due
 * (used by the explicit «تلاش مجدد» button). Never fires twice in one tab at the same time.
 */
export async function flushOutbox(
  sender: (item: OutboxItem) => Promise<{ id: string }>,
  opts: { force?: boolean } = {},
): Promise<FlushResult> {
  if (typeof window === "undefined") return { synced: 0, failed: 0, skipped: true, deferred: 0 };
  if (!acquireLock()) return { synced: 0, failed: 0, skipped: true, deferred: 0 };
  let synced = 0, failed = 0, deferred = 0;
  try {
    for (const item of readRecovered()) {
      if (!opts.force && !isDue(item, nowMs())) { deferred++; continue; }
      if (item.status === "syncing") continue; // lease still fresh (shouldn't happen post-recovery, defensive)
      try {
        outbox.mark(item.id, { status: "syncing", syncStartedAt: new Date().toISOString() }); // attempts NOT bumped here — applyFailure increments on failure (single source of truth)
      } catch {
        return { synced, failed, skipped: false, deferred: deferred + 1 }; // storage failing — do not pretend progress
      }
      try {
        await sender(item);
        outbox.remove(item.id);
        synced++;
      } catch (err) {
        const info = classifyFailure(err);
        const fresh = read().find(i => i.id === item.id);
        if (!fresh) continue; // removed concurrently elsewhere
        const next = applyFailure(fresh, info, nowMs(), MAX_ATTEMPTS);
        try {
          outbox.mark(item.id, {
            status: next.status, attempts: next.attempts,
            nextAttemptAt: next.nextAttemptAt, failureClass: next.failureClass,
            lastError: next.lastError, syncStartedAt: null,
          });
        } catch { /* storage failing; item stays syncing → lease expiry recovers it later */ }
        if (next.status === "failed") failed++;
      }
    }
  } finally {
    releaseLock();
  }
  return { synced, failed, skipped: false, deferred };
}
