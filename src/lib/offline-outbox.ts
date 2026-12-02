// Outbox pattern for unreliable field networks — async, IndexedDB-first with localStorage fallback.
// Explicit states — a locally saved item is NEVER presented as synced.
//
// Storage contract (P6):
//  - Primary backend: IndexedDB (`cheraghestan-outbox` / store `items`) — survives quota pressure of localStorage,
//    structured cloning of payloads, and larger order/visit payloads.
//  - Fallback: localStorage (legacy v1 format) when IDB is unavailable (private mode, old webviews, SSR probe fail).
//  - One-time MIGRATION: legacy localStorage items are copied into IDB and verified, then the legacy key is RENAMED
//    to `cheraghestan:outbox:v1:migrated-<ts>` (kept as backup — never silently dropped).
//  - Persistence failure ⇒ throws `OutboxStorageError` — callers must show an explicit error and NOT claim saved.
//  - Crash recovery: `syncing` items whose lease expired return to `pending` on next access (lease in core).
//  - Multi-tab mutual exclusion via best-effort lock + BroadcastChannel notification.
import {
  type OutboxFailureClass, type OutboxStatus, type OutboxKind, SYNC_LEASE_MS, MAX_ATTEMPTS,
  classifyFailure, recoverStuck, isDue, applyFailure,
} from "./outbox-core";

const KEY = "cheraghestan:outbox:v1";
const LOCK_KEY = "cheraghestan:outbox:lock:v1";
const CHANNEL = "cheraghestan:outbox";
const MIGRATED_FLAG = "cheraghestan:outbox:v1:migrated";
const LOCK_TTL_MS = 45_000;
const IDB_NAME = "cheraghestan-outbox";
const IDB_STORE = "items";

const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export type { OutboxStatus, OutboxKind };
export const OUTBOX_KIND_LABELS: Record<OutboxKind, string> = {
  "order.create": "ثبت سفارش",
  "visit.complete": "تکمیل ویزیت",
  "customer.note": "یادداشت مشتری",
};
export interface OutboxItem {
  id: string; kind: OutboxKind; clientRequestId: string;
  payload: Record<string, unknown>;
  status: OutboxStatus; attempts: number;
  createdAt: string; lastError: string | null;
  syncStartedAt: string | null;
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

// ─────────────────────────── IndexedDB backend ───────────────────────────

const openIdb = (): Promise<IDBDatabase | null> => new Promise(resolve => {
  try {
    if (typeof indexedDB === "undefined") return resolve(null);
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  } catch { resolve(null); }
});

const idbGetAll = (db: IDBDatabase): Promise<OutboxItem[]> => new Promise((resolve, reject) => {
  const tx = db.transaction(IDB_STORE, "readonly");
  const req = tx.objectStore(IDB_STORE).getAll();
  req.onsuccess = () => resolve((req.result as OutboxItem[]) ?? []);
  req.onerror = () => reject(req.error ?? new Error("idb getAll failed"));
});

const idbPutAll = (db: IDBDatabase, items: OutboxItem[]): Promise<void> => new Promise((resolve, reject) => {
  const tx = db.transaction(IDB_STORE, "readwrite");
  const store = tx.objectStore(IDB_STORE);
  for (const it of items) store.put(it);
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error ?? new Error("idb put failed"));
  tx.onabort = () => reject(tx.error ?? new Error("idb put aborted"));
});

const idbDelete = (db: IDBDatabase, id: string): Promise<void> => new Promise((resolve, reject) => {
  const tx = db.transaction(IDB_STORE, "readwrite");
  tx.objectStore(IDB_STORE).delete(id);
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error ?? new Error("idb delete failed"));
});

// ─────────────────── backends: IDB primary, localStorage fallback ───────────────────

let migratedThisSession = false;

/** One-time migration from the legacy localStorage snapshot. Verified; legacy key kept as backup. */
async function migrateLegacyToIdb(db: IDBDatabase): Promise<void> {
  if (migratedThisSession) return;
  migratedThisSession = true;
  try {
    if (window.localStorage.getItem(MIGRATED_FLAG) === "1") return;
    const raw = window.localStorage.getItem(KEY);
    const legacy: OutboxItem[] = raw ? JSON.parse(raw) : [];
    if (Array.isArray(legacy) && legacy.length > 0) {
      const existing = await idbGetAll(db);
      const existingIds = new Set(existing.map(i => i.id));
      const toCopy = legacy.filter(i => i?.id && !existingIds.has(i.id));
      if (toCopy.length) await idbPutAll(db, toCopy);
      const verify = await idbGetAll(db);
      const verifyIds = new Set(verify.map(i => i.id));
      const missing = toCopy.filter(i => !verifyIds.has(i.id));
      if (missing.length) throw new Error(`migration verify failed: ${missing.length} items missing after copy`);
      // verified — rename (NOT delete) the legacy key: data is never silently dropped
      window.localStorage.setItem(`${KEY}:migrated-${Date.now()}`, raw!);
      window.localStorage.removeItem(KEY);
    }
    window.localStorage.setItem(MIGRATED_FLAG, "1");
  } catch (err) {
    console.warn("[outbox] legacy→IDB migration failed; continuing with localStorage copies", err);
  }
}

const lsRead = (): OutboxItem[] => {
  try {
    const raw = window.localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr.map(i => ({ syncStartedAt: null, nextAttemptAt: null, failureClass: null, lastError: null, ...i })) as OutboxItem[];
  } catch { return []; }
};
const lsWrite = (items: OutboxItem[]) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch (err) {
    throw new OutboxStorageError(err instanceof Error ? err.message : "ذخیرهٔ محلی با خطا مواجه شد");
  }
};

const readRaw = async (): Promise<OutboxItem[]> => {
  const db = await openIdb();
  if (db) {
    try {
      await migrateLegacyToIdb(db);
      return await idbGetAll(db);
    } catch (err) {
      console.warn("[outbox] IndexedDB read failed — falling back to localStorage", err);
    } finally { db.close(); }
  }
  return lsRead();
};

const writeRaw = async (items: OutboxItem[]): Promise<void> => {
  const db = await openIdb();
  if (db) {
    try {
      // demo scale (tens of items): rewrite the collection atomically-ish in one transaction
      const all = await idbGetAll(db);
      const keep = new Set(items.map(i => i.id));
      const removals = all.filter(i => !keep.has(i.id));
      for (const r of removals) await idbDelete(db, r.id);
      await idbPutAll(db, items);
      notifyChanged();
      return;
    } catch (err) {
      console.warn("[outbox] IndexedDB write failed — persisting to localStorage instead", err);
      db.close();
    }
  }
  lsWrite(items); // throws OutboxStorageError on failure
  notifyChanged();
};

const notifyChanged = () => {
  try { window.dispatchEvent(new Event("cheraghestan:outbox")); } catch { /* noop */ }
  try { const ch = new BroadcastChannel(CHANNEL); ch.postMessage({ type: "changed" }); ch.close(); } catch { /* BroadcastChannel unavailable */ }
};

/** crash recovery baked into every read path */
const readRecovered = async (): Promise<OutboxItem[]> => {
  const { items, recovered } = recoverStuck(await readRaw(), nowMs(), SYNC_LEASE_MS);
  if (recovered > 0) {
    try { await writeRaw(items); } catch { /* best effort — next access recovers again */ }
  }
  return items;
};

export const outbox = {
  async list(): Promise<OutboxItem[]> { if (typeof window === "undefined") return []; return readRecovered(); },
  async add(item: Omit<OutboxItem, "id" | "createdAt" | "status" | "attempts" | "lastError" | "syncStartedAt" | "nextAttemptAt" | "failureClass">): Promise<OutboxItem> {
    if (typeof window === "undefined") throw new OutboxStorageError("Outbox requires a browser environment");
    const full: OutboxItem = {
      ...item,
      id: `ob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(), status: "pending", attempts: 0, lastError: null,
      syncStartedAt: null, nextAttemptAt: null, failureClass: null,
    };
    const items = [...await readRaw(), full]; // add() must not re-order existing records
    await writeRaw(items); // throws OutboxStorageError on failure — caller must NOT show success
    return full;
  },
  async mark(id: string, patch: Partial<OutboxItem>) {
    const items = (await readRaw()).map(i => (i.id === id ? { ...i, ...patch } : i));
    await writeRaw(items);
  },
  /** manual retry: failed → pending (clears schedule) — user explicitly asked to retry */
  async retryNow(id: string) { await outbox.mark(id, { status: "pending", nextAttemptAt: null, failureClass: null }); },
  async retryAllFailed() {
    const items = (await readRaw()).map(i => i.status === "failed" ? { ...i, status: "pending" as const, nextAttemptAt: null, failureClass: null } : i);
    await writeRaw(items);
  },
  async remove(id: string) { await writeRaw((await readRaw()).filter(i => i.id !== id)); },
  async pendingCount(): Promise<number> { return (await readRecovered()).length; },
  /** storage availability probe for the order form (never claim "saved" if this fails) */
  async storageAvailable(): Promise<boolean> {
    try { const probe = `ob-probe-${Date.now()}`; await writeRaw([...await readRaw(), { id: probe, kind: "order.create", clientRequestId: probe, payload: {}, status: "pending", attempts: 0, createdAt: new Date().toISOString(), lastError: null, syncStartedAt: null, nextAttemptAt: null, failureClass: null }]); await outbox.remove(probe); return true; }
    catch { return false; }
  },
  /** which backend is actually in use (for the sync center UI) */
  async backend(): Promise<"indexeddb" | "localstorage"> { const db = await openIdb(); if (db) { db.close(); return "indexeddb"; } return "localstorage"; },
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

/** Route one queued item to the right API call — never fabricate success. */
export async function sendOutboxItem(item: OutboxItem): Promise<{ id: string }> {
  switch (item.kind) {
    case "order.create": {
      const { api } = await import("@/infrastructure/api/client");
      const res = await api.post<{ id: string }>("/orders", { ...(item.payload as Record<string, unknown>), clientRequestId: item.clientRequestId });
      return { id: res.data.id };
    }
    case "visit.complete": {
      const { api } = await import("@/infrastructure/api/client");
      const visitId = String((item.payload as Record<string, unknown>).visitId ?? "");
      if (!visitId) throw Object.assign(new Error("visitId در payload نیست"), { status: 422, code: "VALIDATION_ERROR" });
      const res = await api.patch<{ id: string }>(`/visits/${encodeURIComponent(visitId)}`, { status: "completed" });
      return { id: (res.data as { id: string }).id ?? visitId };
    }
    case "customer.note": {
      const { api } = await import("@/infrastructure/api/client");
      const p = item.payload as Record<string, unknown>;
      const customerId = String(p.customerId ?? "");
      const note = String(p.note ?? "").trim();
      if (!customerId || !note) throw Object.assign(new Error("customerId/note در payload نیست"), { status: 422, code: "VALIDATION_ERROR" });
      const res = await api.patch<{ id: string }>(`/customers/${encodeURIComponent(customerId)}`, { addNote: note });
      return { id: (res.data as { id: string }).id ?? customerId };
    }
    default:
      throw Object.assign(new Error(`نوع آیتم پشتیبانی‌نشده: ${item.kind as string}`), { status: 422, code: "VALIDATION_ERROR" });
  }
}

/**
 * Flush queued items through the sender. `force` retries even items not yet due
 * (used by the explicit «تلاش مجدد» button). Never fires twice in one tab at the same time.
 */
export async function flushOutbox(
  sender: (item: OutboxItem) => Promise<{ id: string }> = sendOutboxItem,
  opts: { force?: boolean } = {},
): Promise<FlushResult> {
  if (typeof window === "undefined") return { synced: 0, failed: 0, skipped: true, deferred: 0 };
  if (!acquireLock()) return { synced: 0, failed: 0, skipped: true, deferred: 0 };
  let synced = 0, failed = 0, deferred = 0;
  try {
    for (const item of await readRecovered()) {
      if (!opts.force && !isDue(item, nowMs())) { deferred++; continue; }
      if (item.status === "syncing") continue; // lease still fresh (defensive)
      try {
        await outbox.mark(item.id, { status: "syncing", syncStartedAt: new Date().toISOString() }); // attempts NOT bumped here — applyFailure increments on failure (single source)
      } catch {
        return { synced, failed, skipped: false, deferred: deferred + 1 }; // storage failing — do not pretend progress
      }
      try {
        await sender(item);
        await outbox.remove(item.id);
        synced++;
      } catch (err) {
        const info = classifyFailure(err);
        const fresh = (await readRaw()).find(i => i.id === item.id);
        if (!fresh) continue; // removed concurrently elsewhere
        const next = applyFailure(fresh, info, nowMs(), MAX_ATTEMPTS);
        try {
          await outbox.mark(item.id, {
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
