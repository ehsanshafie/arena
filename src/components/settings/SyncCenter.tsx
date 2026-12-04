"use client";
// مرکز همگام‌سازی — honest view of the offline outbox: what is queued, what failed, why, and what the user can do.
// NO silent auto-magic: conflicts are surfaced with the server's error class; the human decides retry vs discard.
import { useCallback, useEffect, useState } from "react";
import { CloudUpload, RefreshCw, Trash2, RotateCcw, AlertTriangle, CheckCircle2, Loader2, Database, History } from "lucide-react";
import { outbox, flushOutbox, OUTBOX_STATUS_LABELS, OUTBOX_KIND_LABELS, type OutboxItem } from "@/lib/offline-outbox";
import { formatJalali } from "@/lib/format";
import { Button, Card, CardHeader, Badge, useToast, DemoBadge } from "@/components/ui";
import { cn } from "@/lib/format";

// keys must match OutboxFailureClass in outbox-core.ts
const FAILURE_LABEL: Record<string, string> = {
  network: "قطعی اتصال / سرور در دسترس نیست — تلاش مجدد امن است",
  server_5xx: "خطای داخلی سرور (۵xx) — تلاش مجدد منطقی است",
  server_4xx: "رد از سمت سرور (۴xx) — معمولاً بدون اصلاح داده/مجوز قابل تکرار نیست",
  validation: "داده نامعتبر است — بازبینی و اصلاح لازم است",
  unknown: "خطای نامشخص — جزئیات پایین است",
};

export function SyncCenter() {
  const toast = useToast();
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [backend, setBackend] = useState<"indexeddb" | "localstorage" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [flushing, setFlushing] = useState(false);

  const refresh = useCallback(async () => {
    setItems(await outbox.list());
    setBackend(await outbox.backend());
  }, []);

  useEffect(() => {
    void refresh();
    const onOutbox = () => { void refresh(); };
    window.addEventListener("cheraghestan:outbox", onOutbox);
    const t = window.setInterval(() => { void refresh(); }, 5000);
    return () => { window.removeEventListener("cheraghestan:outbox", onOutbox); window.clearInterval(t); };
  }, [refresh]);

  const retryOne = async (id: string) => {
    setBusy(id);
    try { await outbox.retryNow(id); await flushOutbox(); await refresh(); toast("ارسال مجدد انجام شد", "success"); }
    catch (e) { toast(e instanceof Error ? e.message : "خطا در ارسال مجدد", "error"); }
    finally { setBusy(null); }
  };
  const discardOne = async (id: string) => {
    setBusy(id);
    try { await outbox.remove(id); await refresh(); toast("آیتم از صف حذف شد — تغییری روی سرور اعمال نشده", "info"); }
    finally { setBusy(null); }
  };
  const retryAll = async () => {
    setFlushing(true);
    try {
      await outbox.retryAllFailed();
      const { synced, failed } = await flushOutbox(undefined, { force: true });
      await refresh();
      toast(synced > 0 ? `${synced} آیتم همگام شد${failed ? `، ${failed} آیتم ناموفق ماند` : ""}` : "آیتمی برای همگام‌سازی موفق نبود", failed ? "error" : "success");
    } finally { setFlushing(false); }
  };
  const flushNow = async () => {
    setFlushing(true);
    try { const { synced, failed, deferred } = await flushOutbox(undefined, { force: true }); await refresh(); toast(`${synced} همگام شد · ${failed} ناموفق · ${deferred} خارج از نوبت`, failed ? "error" : "success"); }
    finally { setFlushing(false); }
  };

  const pending = items.filter(i => i.status === "pending" || i.status === "syncing");
  const failed = items.filter(i => i.status === "failed");

  return (
    <Card className="p-5">
      <CardHeader title="مرکز همگام‌سازی" subtitle="وضعیت صف آفلاین (outbox) — تغییرات محلی که به سرور نرسیده‌اند" icon={CloudUpload} />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
        <DemoBadge />
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-bold">
          <Database size={11} />ذخیره‌سازی: {backend === "indexeddb" ? "IndexedDB (پایدار)" : backend === "localstorage" ? "localStorage (جایگزین — عمر محدود)" : "…"}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-bold"><History size={11} />هر تب به‌طور مجزا سعی می‌کند ارسال کند؛ قفل بین‌تبی از ارسال تکراری جلوگیری می‌کند</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[{ l: "در انتظار", v: pending.length, cls: "text-amber-700 bg-amber-50" }, { l: "ناموفق", v: failed.length, cls: "text-rose-700 bg-rose-50" }, { l: "مجموع صف", v: items.length, cls: "text-slate-700 bg-slate-50" }].map(s => (
          <div key={s.l} className={cn("rounded-xl px-3 py-2 text-center", s.cls)}>
            <div className="font-num text-lg font-extrabold">{s.v}</div>
            <div className="text-[9px] font-bold">{s.l}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={flushNow} disabled={flushing || items.length === 0}>{flushing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}همگام‌سازی اکنون</Button>
        {failed.length > 0 && <Button size="sm" variant="secondary" onClick={retryAll} disabled={flushing}><RotateCcw size={14} />تلاش مجدد همهٔ ناموفق‌ها ({failed.length})</Button>}
      </div>

      <div className="mt-4 space-y-2">
        {items.map(item => (
          <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone={item.status === "failed" ? "rose" : item.status === "syncing" ? "sky" : "amber"}>{OUTBOX_STATUS_LABELS[item.status]}</Badge>
                <span className="text-[11px] font-extrabold text-slate-700">{OUTBOX_KIND_LABELS[item.kind] ?? item.kind}</span>
                <span className="font-num text-[9px] text-slate-400 dir-ltr" dir="ltr">{item.clientRequestId}</span>
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" disabled={busy === item.id} onClick={() => retryOne(item.id)} title="تلاش مجدد این آیتم">{busy === item.id ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}</Button>
                <Button size="sm" variant="ghost" disabled={busy === item.id} onClick={() => discardOne(item.id)} title="حذف از صف (بدون ارسال به سرور)"><Trash2 size={13} className="text-rose-500" /></Button>
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-slate-400">
              <span>ثبت: {formatJalali(item.createdAt, true)}</span>
              <span>تلاش: <span className="font-num">{item.attempts}</span></span>
              {item.nextAttemptAt && <span>تلاش بعدی: {formatJalali(item.nextAttemptAt, true)}</span>}
            </div>
            {item.status === "failed" && item.lastError && (
              <div className="mt-1.5 rounded-lg border border-rose-100 bg-rose-50/60 px-2 py-1.5 text-[10px] leading-5 text-rose-700">
                <span className="flex items-center gap-1 font-extrabold"><AlertTriangle size={11} />{FAILURE_LABEL[item.failureClass ?? "unknown"] ?? FAILURE_LABEL.unknown}</span>
                <span className="mt-0.5 block font-mono text-[9px] text-rose-500" dir="ltr">{item.lastError}</span>
                <span className="mt-0.5 block text-[9px] font-bold text-rose-400">تصمیم با شماست: «تلاش مجدد» برای خطاهای موقت (قطعی/۵xx)، یا «حذف» اگر دادهٔ سرور مرجعِ نهایی است.</span>
              </div>
            )}
          </div>
        ))}
        {items.length === 0 && (
          <div className="flex flex-col items-center gap-1 py-8 text-center">
            <CheckCircle2 size={26} className="text-emerald-500" />
            <p className="text-[12px] font-extrabold text-slate-600">صف خالی است</p>
            <p className="text-[10px] text-slate-400">تمام تغییرات محلی به سرور همگام شده‌اند.</p>
          </div>
        )}
      </div>

      <p className="mt-3 text-[9px] leading-5 text-slate-400">توجه: همگام‌سازی خودکار تضمین «یک‌بار تحویل» نمی‌کند؛ سرور با کلید <code dir="ltr">clientRequestId</code> درخواست‌های تکراری را شناسایی می‌کند. در این نسخهٔ نمایشی، صف در همین مرورگر نگه‌داری می‌شود؛ در تولید، صف باید سمت سرور/نزدیکی ویزیتور (مثلاً Laravel + Queued job یا اپ موبایل آفلاین‌فرست) نیز دوام داشته باشد.</p>
    </Card>
  );
}
