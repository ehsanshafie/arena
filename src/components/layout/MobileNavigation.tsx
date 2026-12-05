"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgePercent, Building2, ClipboardCheck, LayoutDashboard, Map, Menu, ShoppingCart } from "lucide-react";
import type { Role } from "@/lib/types";
import { useAccess } from "@/lib/use-access";
import { cn } from "@/lib/format";

const VISITOR_ITEMS = [
  { href: "/my-route", label: "امروز من", icon: LayoutDashboard, feature: "my_day" },
  { href: "/visit-planner", label: "تقویم", icon: ClipboardCheck, feature: "visit_planner" },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart, feature: "orders" },
  { href: "/customers", label: "مشتریان", icon: Building2, feature: "customers_list" },
  { href: "/map", label: "نقشه", icon: Map, feature: "live_map" },
];
const MANAGER_ITEMS = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard, feature: "operations_dashboard" },
  { href: "/map", label: "نقشه", icon: Map, feature: "live_map" },
  { href: "/customers", label: "مشتریان", icon: Building2, feature: "customers_list" },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart, feature: "orders" },
  // The manager works from a phone: commission grades must be one tap away, not three
  // (drawer → «تحلیل و مدیریت» → «گرید کالا»).
  { href: "/commission-grades", label: "گرید کالا", icon: BadgePercent, feature: "commissions" },
];

export function MobileNavigation({ role, onOpenMenu }: { role: Role; onOpenMenu: () => void }) {
  const pathname = usePathname();
  const access = useAccess();
  const mainItems = role === "visitor" ? VISITOR_ITEMS : MANAGER_ITEMS;
  const items = mainItems.filter(item => access.canView(item.feature));

  return (
    <nav aria-label="دسترسی سریع" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2 pt-1.5 pb-[max(.375rem,env(safe-area-inset-bottom))] shadow-[0_-4px_18px_rgba(15,23,42,.06)] backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-xl items-stretch justify-around gap-1">
        {items.map(item => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
            className={cn("flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-bold transition-colors", active ? "bg-brand-50 text-brand-800" : "text-slate-500 hover:bg-slate-50")}>
            <item.icon size={18} strokeWidth={active ? 2.5 : 2} />
            <span className="truncate">{item.label}</span>
          </Link>;
        })}
        <button type="button" onClick={onOpenMenu} aria-label="باز کردن همهٔ بخش‌ها"
          className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-bold text-slate-500 transition-colors hover:bg-slate-50">
          <Menu size={18} />
          <span>بیشتر</span>
        </button>
      </div>
    </nav>
  );
}
