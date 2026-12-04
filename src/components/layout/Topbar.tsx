"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, Bell, LogOut, UserRound, Settings, ChevronDown, CalendarDays, Radio, Menu } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth, useSidebar } from "@/lib/store/auth";
import { useSimulation } from "@/lib/store/simulation";
import { cn, formatJalali, timeAgoFa, toFaDigits } from "@/lib/format";
import { api, setDemoAuthUserId } from "@/infrastructure/api/client";
import { Avatar, Badge } from "@/components/ui";
import { SyncChip } from "./SyncChip";
import type { AppNotification } from "@/lib/types";

const CRUMBS: Record<string, string> = {
  dashboard: "داشبورد مدیریتی", "my-route": "مسیر امروز من", map: "نقشه عملیات زنده", visitors: "ویزیتورها", customers: "مشتریان",
  visits: "ویزیت‌ها و فعالیت‌ها", "visit-planner": "تقویم و برنامهٔ ویزیت", orders: "سفارشات", routes: "برنامه‌ریزی مسیر", territories: "قلمروهای فروش",
  attendance: "حضور و غیاب", tasks: "وظایف و پیگیری‌ها", reports: "گزارش‌ها و تحلیل", notifications: "مرکز اعلان‌ها", settings: "تنظیمات", products: "کالاها و موجودی",
};

export function Topbar({ onOpenSearch, onOpenMenu }: { onOpenSearch: () => void; onOpenMenu: () => void }) {
  const { user, logout } = useAuth();
  const { collapsed } = useSidebar();
  const simStatus = useSimulation(s => s.status);
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  const seg = pathname.split("/").filter(Boolean)[0] ?? "dashboard";
  const crumb = user?.role === "visitor" && seg === "dashboard" ? "امروز من" : CRUMBS[seg] ?? seg;

  const { data: notifData } = useQuery({
    queryKey: ["notifications-topbar"],
    queryFn: () => api.get<{ items: AppNotification[]; unreadCount: number }>("/notifications", { per_page: 6 }).then(r => r.data),
    refetchInterval: 20_000,
  });
  const unread = notifData?.unreadCount ?? 0;
  const markAll = useMutation({
    mutationFn: () => api.post("/notifications", { action: "mark_all_read" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications-topbar"] }),
  });

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener("click", h);
    return () => document.removeEventListener("click", h);
  }, []);

  if (!user) return null;
  const today = new Date();

  return (
    <header className={cn("fixed inset-x-0 top-0 z-30 flex h-16 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur transition-[right] duration-300 sm:px-4", collapsed ? "md:right-[72px]" : "md:right-[248px]")}>
      <button type="button" onClick={onOpenMenu} aria-label="باز کردن منو" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 md:hidden"><Menu size={19} /></button>
      <div className="min-w-0 max-w-[30vw] truncate text-[12px] font-extrabold text-slate-700 sm:max-w-[42vw] md:hidden">{crumb}</div>
      {/* Breadcrumb */}
      <div className="hidden min-w-0 items-center gap-1.5 text-[11px] md:flex">
        <Link href="/dashboard" className="font-bold text-slate-400 hover:text-brand-700">چراغستان</Link>
        <span className="text-slate-300">/</span>
        <span className="truncate font-extrabold text-slate-700">{crumb}</span>
        {pathname.split("/").length > 2 && <><span className="text-slate-300">/</span><span className="font-semibold text-brand-700">جزئیات</span></>}
      </div>

      <div className="flex-1" />

      {/* Jalali date */}
      <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 lg:flex">
        <CalendarDays size={13} className="text-brand-600" />
        {formatJalali(today, true)}
      </div>

      {/* Live indicator */}
      {user.role !== "visitor" && <Link href="/map" title="وضعیت شبیه‌ساز زنده"
        className="hidden items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-extrabold text-rose-600 transition-colors hover:bg-rose-100 sm:flex">
        <Radio size={13} className={simStatus === "running" ? "animate-pulse" : ""} />
        {simStatus === "running" ? "شبیه‌سازی زنده فعال" : simStatus === "paused" ? "شبیه‌سازی متوقف" : "شبیه‌ساز آماده"}
      </Link>}

      <SyncChip />

      {/* Global search trigger */}
      {user.role !== "visitor" && <button onClick={onOpenSearch} aria-label="جستجوی سراسری"
        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-brand-300 hover:text-brand-700 sm:w-auto sm:justify-between sm:px-2.5 lg:w-56">
        <span className="flex items-center gap-2"><Search size={15} /><span className="hidden text-[12px] lg:inline">جستجوی سراسری...</span></span>
        <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-bold lg:inline">Ctrl K</kbd>
      </button>}

      {/* Notifications */}
      <div className="relative" ref={notifRef}>
        <button onClick={() => setNotifOpen(v => !v)} aria-label="اعلان‌ها"
          className="relative grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-brand-300 hover:text-brand-700">
          <Bell size={17} />
          {unread > 0 && <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white font-num">{toFaDigits(unread)}</span>}
        </button>
        {notifOpen && (
          <div className="absolute left-0 top-11 z-50 w-[min(92vw,24rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <span className="text-[12px] font-extrabold text-slate-700">اعلان‌های اخیر {unread > 0 && <span className="text-rose-500">({toFaDigits(unread)} خوانده‌نشده)</span>}</span>
              <div className="flex items-center gap-2">
                <button onClick={() => markAll.mutate()} className="text-[10px] font-bold text-brand-700 hover:underline">همه را خوانده‌ام</button>
                <Link href="/notifications" onClick={() => setNotifOpen(false)} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">مشاهده همه</Link>
              </div>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {(notifData?.items ?? []).map(n => (
                <Link key={n.id} href="/notifications" onClick={() => setNotifOpen(false)}
                  className={`flex items-start gap-2 border-b border-slate-50 px-4 py-2.5 text-right transition-colors hover:bg-slate-50 ${n.read ? "opacity-60" : ""}`}>
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${n.priority === "high" ? "bg-rose-500" : n.priority === "medium" ? "bg-amber-400" : "bg-sky-400"}`} />
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-bold text-slate-700">{n.title}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-slate-500">{n.body}</span>
                    <span className="mt-0.5 block text-[9px] text-slate-400">{timeAgoFa(n.createdAt)}</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* User menu */}
      <div className="relative" ref={menuRef}>
        <button onClick={() => setMenuOpen(v => !v)} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 py-1 pr-1 pl-2 transition-colors hover:border-brand-300" aria-label="منوی کاربر">
          <Avatar name={user.name} initials={user.initials} color={user.avatarColor} size={28} />
          <span className="hidden text-right xl:block">
            <span className="block text-[10px] font-extrabold leading-4 text-slate-700">{user.name}</span>
            <span className="block text-[9px] text-slate-400">{user.title}</span>
          </span>
          <ChevronDown size={13} className="text-slate-400" />
        </button>
        {menuOpen && (
          <div className="absolute left-0 top-11 z-50 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-pop">
            <div className="border-b border-slate-100 px-4 py-2.5">
              <div className="text-[12px] font-extrabold text-slate-800">{user.name}</div>
              <div className="mt-0.5 flex items-center gap-1.5"><Badge tone="amber">DEMO</Badge><span className="text-[10px] text-slate-400">{user.phone}</span></div>
            </div>
            {user.role !== "visitor" && <>
              <Link href="/settings" onClick={() => setMenuOpen(false)} className="flex min-h-10 items-center gap-2 px-4 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"><UserRound size={14} />پروفایل کاربری</Link>
              <Link href="/settings" onClick={() => setMenuOpen(false)} className="flex min-h-10 items-center gap-2 px-4 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"><Settings size={14} />تنظیمات سیستم</Link>
            </>}
            <button onClick={() => { void api.post("/auth/logout").catch(() => undefined); setDemoAuthUserId(null); qc.clear(); logout(); router.replace("/login"); }} className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-2 text-[11px] font-bold text-rose-600 hover:bg-rose-50"><LogOut size={14} />خروج از حساب</button>
          </div>
        )}
      </div>
    </header>
  );
}
