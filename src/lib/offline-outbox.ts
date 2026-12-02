// Outbox pattern for unreliable field networks.
// Explicit states — a locally saved order is NEVER presented as synced.
// Persisted in localStorage (demo scale: order payloads only).
const KEY = "cheraghestan:outbox:v1";

export type OutboxStatus = "pending" | "syncing" | "failed";
export interface OutboxItem {
  id: string; kind: "order.create"; clientRequestId: string;
  payload: Record<string, unknown>;
  status: OutboxStatus; attempts: number;
  createdAt: string; lastError: string | null;
}
export const OUTBOX_STATUS_LABELS: Record<OutboxStatus, string> = {
  pending: "در انتظار همگام‌سازی", syncing: "در حال ارسال…", failed: "ارسال ناموفق — تلاش مجدد لازم است",
};

const read = (): OutboxItem[] => {
  try { const raw = window.localStorage.getItem(KEY); const arr = raw ? JSON.parse(raw) : []; return Array.isArray(arr) ? arr : []; }
  catch { return []; }
};
const write = (items: OutboxItem[]) => {
  try { window.localStorage.setItem(KEY, JSON.stringify(items)); window.dispatchEvent(new Event("cheraghestan:outbox")); }
  catch { /* storage full — item stays unsent; visible as pending */ }
};

export const outbox = {
  list(): OutboxItem[] { if (typeof window === "undefined") return []; return read(); },
  add(item: Omit<OutboxItem, "id" | "createdAt" | "status" | "attempts" | "lastError">): OutboxItem {
    const full: OutboxItem = { ...item, id: `ob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, createdAt: new Date().toISOString(), status: "pending", attempts: 0, lastError: null };
    write([...read(), full]); return full;
  },
  mark(id: string, patch: Partial<OutboxItem>) { write(read().map(i => (i.id === id ? { ...i, ...patch } : i))); },
  remove(id: string) { write(read().filter(i => i.id !== id)); },
  pendingCount(): number { return read().length; },
};

/** Flush queued items through the given sender (returns server order id on success). */
export async function flushOutbox(
  sender: (item: OutboxItem) => Promise<{ id: string }>,
): Promise<{ synced: number; failed: number }> {
  let synced = 0, failed = 0;
  for (const item of read()) {
    if (item.status === "syncing") continue;
    outbox.mark(item.id, { status: "syncing", attempts: item.attempts + 1 });
    try {
      await sender(item);
      outbox.remove(item.id);
      synced++;
    } catch (err) {
      outbox.mark(item.id, { status: "failed", lastError: err instanceof Error ? err.message : "خطای ناشناخته" });
      failed++;
    }
  }
  return { synced, failed };
}
