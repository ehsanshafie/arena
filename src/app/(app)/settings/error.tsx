"use client";
// ─── A settings block failed to render ───
// The dev server recompiles chunks on every edit. If a request lands while a chunk is being
// replaced, the browser can hold a reference to the previous module graph: the page then
// throws (classically `Cannot read properties of undefined (reading 'Sat')` from a module that
// no longer exists) or fails to load a chunk. A full reload fetches the matching set again, so
// that is offered first — retrying the render alone cannot fix a stale module reference.
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function SettingsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="mx-auto mt-10 flex max-w-lg flex-col items-center gap-3 p-6 text-center">
      <AlertTriangle aria-hidden="true" className="text-amber-600" size={28} />
      <h2 className="text-base font-bold text-slate-800">این بخش از تنظیمات باز نشد</h2>
      <p className="text-[11px] leading-6 text-slate-500">
        اگر صفحه را تازه کرده‌اید و باز هم تکرار می‌شود، متن خطای زیر را برای پشتیبانی بفرستید.
      </p>
      {error?.message && (
        <p dir="ltr" className="w-full break-words rounded-lg bg-rose-50 px-2 py-1 font-mono text-[9.5px] leading-4 text-rose-700">{error.message}</p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => window.location.reload()}><RotateCcw size={14} />بازخوانی صفحه</Button>
        <Button variant="secondary" onClick={reset}>تلاش دوباره</Button>
      </div>
      <p className="text-[9.5px] text-slate-400">بقیهٔ بخش‌های سامانه در دسترس است.</p>
    </Card>
  );
}
