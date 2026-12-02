"use client";
import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui";

const LiveMap = dynamic(() => import("@/components/map/LiveMap").then(m => m.LiveMap), {
  ssr: false,
  loading: () => <div className="grid h-[calc(100vh-7.5rem)] min-h-[560px] place-items-center rounded-2xl border border-slate-200 bg-white"><Spinner label="در حال بارگذاری نقشه عملیات…" /></div>,
});

export default function MapPage() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-800">نقشه عملیات زنده — اصفهان</h1>
          <p className="text-[10.5px] text-slate-500">موقعیت شبیه‌سازی‌شده ویزیتورها، مشتریان، مسیرها و قلمروها · دادهٔ نمایشی DEMO</p>
        </div>
        <div className="text-[9px] leading-4 text-slate-400 max-w-56 text-left">موقعیت‌ها GPS واقعی نیستند و صرفاً برای نمایش عملکرد سامانه شبیه‌سازی شده‌اند.</div>
      </div>
      <LiveMap />
    </div>
  );
}
