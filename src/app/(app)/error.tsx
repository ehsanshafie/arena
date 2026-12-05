"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="mx-auto mt-12 flex max-w-lg flex-col items-center gap-4 p-8 text-center" >
      <AlertTriangle aria-hidden="true" className="text-amber-600" size={32} />
      <h2 className="text-base font-bold text-slate-800">بارگذاری این صفحه ممکن نشد</h2>
      <p className="text-sm leading-6 text-slate-500">لطفاً دوباره تلاش کنید. اگر مشکل ادامه داشت، اتصال خود را بررسی کنید.</p>
      {/* The message belongs on screen: without it the report is only «کار نکرد». */}
      {error?.message && (
        <p dir="ltr" className="w-full break-words rounded-lg bg-rose-50 px-2 py-1 font-mono text-[10px] leading-4 text-rose-700">{error.message}</p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={reset}><RotateCcw size={16} />تلاش دوباره</Button>
        <Button variant="secondary" onClick={() => window.location.reload()}>بازخوانی کامل صفحه</Button>
      </div>
    </Card>
  );
}
