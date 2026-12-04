"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ClipboardCheck, LayoutDashboard, Map, Menu, ShoppingCart } from "lucide-react";
import { can } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/format";

const VISITOR_ITEMS = [
  { href: "/dashboard", label: "امروز", icon: LayoutDashboard, permission: "dashboard.view" as const },
  { href: "/visit-planner", label: "برنامهٔ ویزیت", icon: ClipboardCheck, permission: "visits.view" as const },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart, permission: "orders.view" as const },
  { href: "/my-route", label: "مسیر من", icon: Map, permission: "dashboard.view" as const },
  { href: "/map", label: "نقشه", icon: Map, permission: "map.view" as const },
];
const MANAGER_ITEMS = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard, permission: "dashboard.view" as const },
  { href: "/map", label: "نقشه", icon: Map, permission: "map.view" as const },
  { href: "/customers", label: "مشتریان", icon: Building2, permission: "customers.view" as const },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart, permission: "orders.view" as const },
];

export function MobileNavigation({ role, onOpenMenu }: { role: Role; onOpenMenu: () => void }) {
  const pathname = usePathname();
  const mainItems = role === "visitor" ? VISITOR_ITEMS : MANAGER_ITEMS;
  const items = mainItems.filter(item => can(role, item.permission));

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
