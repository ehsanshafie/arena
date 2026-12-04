"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="mx-auto mt-12 flex max-w-lg flex-col items-center gap-4 p-8 text-center" >
      <AlertTriangle aria-hidden="true" className="text-amber-600" size={32} />
      <h2 className="text-base font-bold text-slate-800">بارگذاری این صفحه ممکن نشد</h2>
      <p className="text-sm leading-6 text-slate-500">لطفاً دوباره تلاش کنید. اگر مشکل ادامه داشت، اتصال خود را بررسی کنید.</p>
      <Button onClick={reset}><RotateCcw size={16} />تلاش دوباره</Button>
    </Card>
  );
}
