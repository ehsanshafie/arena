"use client";
// Global sync-status indicator for the outbox (explicit, never lies about server state).
import { useEffect, useState, useCallback } from "react";
import { CloudUpload, CloudOff, RefreshCw, Loader2 } from "lucide-react";
import { outbox, flushOutbox, OUTBOX_STATUS_LABELS } from "@/lib/offline-outbox";
import { api } from "@/infrastructure/api/client";
import { useToast } from "@/components/ui";
import { cn } from "@/lib/format";

export function SyncChip() {
  const toast = useToast();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(0);
  const [flushing, setFlushing] = useState(false);

  const refresh = useCallback(() => {
    const items = outbox.list();
    setPending(items.filter(i => i.status === "pending" || i.status === "syncing").length);
    setFailed(items.filter(i => i.status === "failed").length);
  }, []);

  const flush = useCallback(async (force = false) => {
    if (flushing || !navigator.onLine) return;
    setFlushing(true);
    try {
      const { synced, failed, skipped, deferred } = await flushOutbox(async (item) => {
        const res = await api.post<{ id: string }>("/orders", { ...(item.payload as Record<string, unknown>), clientRequestId: item.clientRequestId });
        return { id: res.data.id };
      }, { force });
      if (synced > 0) toast(`${synced} سفارش در انتظار با سرور همگام شد`, "success");
      if (failed > 0) toast(`${failed} سفارش هنوز ارسال‌نشده — دلیل خطا را در لیست ببینید`, "error");
      if (skipped) toast("تب دیگری در حال همگام‌سازی است — لحظه‌ای دیگر دوباره تلاش کنید", "info");
      else if (deferred > 0 && synced === 0 && failed === 0) toast(`${deferred} آیتم هنوز نوبت ارسالشان نرسیده است (Backoff)`, "info");
    } finally {
      setFlushing(false);
      refresh();
    }
  }, [flushing, refresh, toast]);

  useEffect(() => {
    setOnline(navigator.onLine);
    refresh();
    const up = () => { setOnline(true); flush(false); };
    const down = () => setOnline(false);
    const onOutbox = () => refresh();
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener("cheraghestan:outbox", onOutbox);
    const t = window.setInterval(refresh, 4000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener("cheraghestan:outbox", onOutbox);
      window.clearInterval(t);
    };
  }, [refresh, flush]);

  // Hidden when everything is fine — progressive disclosure
  if (online && pending === 0 && failed === 0) return null;

  return (
    <button
      onClick={() => flush(true)}
      disabled={flushing || !online}
      title={!online ? "اتصال اینترنت برقرار نیست؛ داده‌ها به‌صورت محلی ذخیره می‌شوند و پس از اتصال همگام می‌شوند" : pending > 0 ? "کلیک کنید تا سفارش‌های ارسال‌نشده همگام شوند" : OUTBOX_STATUS_LABELS.failed}
      aria-label="وضعیت همگام‌سازی"
      className={cn(
        "hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-extrabold transition-colors sm:flex",
        !online && "border-slate-300 bg-slate-100 text-slate-600",
        online && failed > 0 && "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100",
        online && failed === 0 && pending > 0 && "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100",
      )}
    >
      {!online ? <CloudOff size={13} /> : flushing ? <Loader2 size={13} className="animate-spin" /> : failed > 0 ? <RefreshCw size={13} /> : <CloudUpload size={13} />}
      {!online ? "آفلاین — ذخیره محلی" : failed > 0 ? `${failed} ارسال ناموفق` : `${pending} در انتظار همگام‌سازی`}
    </button>
  );
}
