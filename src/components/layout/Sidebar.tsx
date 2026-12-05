"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Map, Users, Building2, ClipboardCheck, ShoppingCart, Route as RouteIcon, Package,
  Shapes, CalendarCheck2, ListTodo, BarChart3, Bell, Settings, ChevronRight, Zap, Gift, X, BadgePercent, Target,
} from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/format";
import { useSidebar } from "@/lib/store/auth";
import type { Role } from "@/lib/types";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/infrastructure/api/client";
import { useAccess } from "@/lib/use-access";

const NAV: Array<{ href: string; label: string; icon: typeof LayoutDashboard; feature: string; section: string; visitorOnly?: boolean; managerOnly?: boolean; live?: boolean; badgeKey?: "orders" }> = [
  { href: "/dashboard", label: "داشبورد مدیریتی", icon: LayoutDashboard, feature: "operations_dashboard", section: "overview", managerOnly: true },
  { href: "/my-route", label: "مسیر امروز من", icon: RouteIcon, feature: "my_day", section: "overview", visitorOnly: true },
  { href: "/map", label: "نقشه ۳۶۰ درجه", icon: Map, feature: "live_map", section: "overview" },
  { href: "/visitors", label: "ویزیتورها", icon: Users, feature: "visitors", section: "operations" },
  { href: "/customers", label: "مشتریان (CRM)", icon: Building2, feature: "customers_list", section: "operations" },
  { href: "/visit-planner", label: "تقویم جامع و برنامه‌ریزی", icon: CalendarCheck2, feature: "visit_planner", section: "operations" },
  { href: "/visits", label: "ویزیت‌ها و فعالیت‌ها", icon: ClipboardCheck, feature: "visits", section: "operations" },
  { href: "/orders", label: "سفارشات", icon: ShoppingCart, feature: "orders", section: "operations", badgeKey: "orders" },
  { href: "/products", label: "کالاها و موجودی", icon: Package, feature: "products", section: "operations" },
  { href: "/routes", label: "برنامه‌ریزی مسیر", icon: RouteIcon, feature: "routes", section: "operations" },
  { href: "/territories", label: "قلمروهای فروش", icon: Shapes, feature: "territories", section: "operations" },
  { href: "/attendance", label: "حضور و غیاب", icon: CalendarCheck2, feature: "attendance", section: "operations" },
  { href: "/settings?section=attendance", label: "مکان شرکت و شیفت‌ها", icon: Building2, feature: "settings", section: "operations" },
  { href: "/tasks", label: "وظایف و پیگیری‌ها", icon: ListTodo, feature: "tasks", section: "operations" },
  { href: "/reports", label: "گزارش‌ها و تحلیل", icon: BarChart3, feature: "reports", section: "analysis" },
  { href: "/commission-grades", label: "گرید کالا", icon: BadgePercent, feature: "commissions", section: "analysis" },
  { href: "/commissions", label: "پورسانت، تارگت و طرح", icon: Target, feature: "commissions", section: "analysis" },
  { href: "/promotions", label: "هدایا و پروموشن‌ها", icon: Gift, feature: "promotions", section: "analysis" },
  { href: "/notifications", label: "مرکز اعلان‌ها", icon: Bell, feature: "notifications", section: "overview" },
  { href: "/settings", label: "تنظیمات و سطوح دسترسی", icon: Settings, feature: "settings", section: "people" },
];

// The old «تحلیل و مدیریت» group held twelve links, so it only appeared after scrolling past
// sixteen others — the general manager reported it as "missing". Split by intent and order the
// group the manager opens daily first.
const SECTION_LABEL: Record<string, string> = {
  overview: "نمای کلی",
  operations: "عملیات میدانی",
  analysis: "تحلیل و مدیریت",
  people: "پیکربندی سامانه",
};
const SECTION_ORDER = ["overview", "analysis", "operations", "people"];

export function Sidebar({ role, mobileOpen, onCloseMobile }: { role: Role; mobileOpen: boolean; onCloseMobile: () => void }) {
  const pathname = usePathname();
  // The sidebar lives inside the client shell, so `useSearchParams()` here would force the
  // whole app into a suspense boundary (and crash on client-side query changes). Track the
  // query string from the platform instead — it also updates on pushState back/forward.
  const [search, setSearch] = useState("");
  useEffect(() => {
    const sync = () => setSearch(window.location.search);
    // defer the first read so the effect only ever reacts to external events
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("popstate", sync);
    return () => { window.clearTimeout(timer); window.removeEventListener("popstate", sync); };
  }, [pathname]);
  const searchString = search.replace(/^\?/, "");
  const { collapsed, toggle } = useSidebar();
  const access = useAccess();
  const canViewApprovalQueue = access.canEdit("order_approve");
  const ordersQuery = useQuery({
    queryKey: ["pending-approval-count"],
    queryFn: () => api.get<unknown[]>("/orders", { status: "pending_approval", per_page: 1 }),
    refetchInterval: 30_000,
    enabled: canViewApprovalQueue,
  });
  const pendingOrders = ordersQuery.data?.meta?.total ?? 0;

  const visible = NAV.filter(n =>
    access.canView(n.feature)
    && (!n.visitorOnly || role === "visitor")
    && (!n.managerOnly || role !== "visitor"),
  );
  const sections = SECTION_ORDER;

  return (
    <aside aria-label="ناوبری اصلی" className={cn(
      "fixed inset-y-0 right-0 z-50 flex w-[min(86vw,18rem)] flex-col border-l border-white/10 bg-[#12312a] text-emerald-50/90 shadow-xl transition-transform duration-300 md:z-40 md:w-[248px] md:translate-x-0 md:shadow-none",
      mobileOpen ? "translate-x-0" : "translate-x-full",
      collapsed && "md:w-[72px]",
    )}>
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-[#12312a] shadow">
          <Zap size={18} strokeWidth={2.5} fill="currentColor" className="text-[#12312a]" />
        </div>
        <div className={cn("min-w-0 flex-1", collapsed && "md:hidden")}>
          <div className="text-[15px] font-extrabold leading-5 text-white">چراغستان</div>
          <div className="text-[9px] font-medium tracking-wide text-emerald-200/60">CHERAGHESTAN FIELD SALES</div>
        </div>
        <button type="button" onClick={onCloseMobile} aria-label="بستن منو" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-emerald-100/75 hover:bg-white/10 md:hidden"><X size={18} /></button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="منوی اصلی">
        {sections.map(section => {
          const items = visible.filter(n => n.section === section);
          if (!items.length) return null;
          return (
            <div key={section} className="mb-3">
              {(!collapsed || mobileOpen) && <div className="mb-1 px-2 text-[9px] font-extrabold uppercase tracking-widest text-emerald-200/40">{SECTION_LABEL[section]}</div>}
              <ul className="space-y-0.5">
                {items.map(item => {
                  const [itemPath, itemQuery] = item.href.split("?");
                  const pathMatches = pathname === itemPath || pathname.startsWith(itemPath + "/");
                  // Two entries share /settings (the block deep link and the section root);
                  // the query decides which one is highlighted.
                  const queryMatches = itemQuery
                    ? searchString.includes(itemQuery)
                    : !(itemPath === "/settings" && searchString.includes("section="));
                  const active = pathMatches && (!itemQuery || queryMatches) && (itemQuery ? true : queryMatches);
                  const badge = item.badgeKey === "orders" && pendingOrders > 0 ? pendingOrders : null;
                  return (
                    <li key={item.href}>
                      <Link href={item.href} onClick={onCloseMobile} title={collapsed && !mobileOpen ? item.label : undefined}
                        className={cn(
                          "group flex items-center gap-2.5 rounded-lg px-2 py-2 text-[12px] font-semibold transition-all",
                          active ? "bg-emerald-400/15 text-amber-300" : "text-emerald-50/75 hover:bg-white/5 hover:text-white",
                        )}>
                        <item.icon size={18} strokeWidth={active ? 2.4 : 2} className={cn("shrink-0", active ? "text-amber-400" : "text-emerald-200/60 group-hover:text-emerald-100")} />
                        {(!collapsed || mobileOpen) && <span className="flex-1 truncate">{role === "visitor" && item.href === "/dashboard" ? "امروز من" : item.label}</span>}
                        {(!collapsed || mobileOpen) && item.live && (
                          <span className="flex items-center gap-1 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-300">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />LIVE
                          </span>
                        )}
                        {(!collapsed || mobileOpen) && badge != null && (
                          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1 text-[9px] font-extrabold text-[#12312a] font-num">{badge}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Demo mode footer + collapse */}
      <div className="shrink-0 border-t border-white/10 p-2">
        {(!collapsed || mobileOpen) && (
          <div className="mb-2 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2">
            <div className="text-[10px] font-extrabold text-amber-300">حالت نمایشی (DEMO MODE)</div>
            <div className="mt-0.5 text-[9px] leading-4 text-amber-100/60">داده‌های نمونه نمایشی‌اند؛ ثبت حضور با موقعیت دستگاه انجام می‌شود.</div>
            {/* Which build is this browser running? Makes a stale page obvious at a glance. */}
            <div className="mt-1 font-num text-[8.5px] text-amber-100/45" dir="ltr">build {process.env.NEXT_PUBLIC_BUILD_SHA}</div>
          </div>
        )}
        <button onClick={toggle} aria-label={collapsed ? "باز کردن منو" : "جمع کردن منو"}
          className="hidden w-full items-center justify-center gap-2 rounded-lg py-2 text-[11px] font-bold text-emerald-100/60 hover:bg-white/5 hover:text-white md:flex">
          <ChevronRight size={16} className={cn("transition-transform", collapsed ? "rotate-0" : "rotate-180")} />
          {!collapsed && "جمع کردن منو"}
        </button>
      </div>
    </aside>
  );
}
