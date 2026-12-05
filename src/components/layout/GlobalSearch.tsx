"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Users, Building2, ShoppingCart, ClipboardCheck, Route as RouteIcon, ListTodo, Package, Command, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/infrastructure/api/client";
import { toFaDigits } from "@/lib/format";

interface SearchResults {
  visitors: Array<{ id: string; name: string; phone: string }>;
  customers: Array<{ id: string; name: string; address: string; phones: string[] }>;
  orders: Array<{ id: string; code: string; total: number }>;
  visits: Array<{ id: string; purpose: string }>;
  routes: Array<{ id: string; name: string }>;
  tasks: Array<{ id: string; title: string }>;
  products: Array<{ id: string; name: string; sku: string }>;
}

const GROUPS: Array<{ key: keyof SearchResults; label: string; icon: typeof Users; href: (id: string) => string }> = [
  { key: "visitors", label: "ویزیتورها", icon: Users, href: id => `/visitors/${id}` },
  { key: "customers", label: "مشتریان", icon: Building2, href: id => `/customers/${id}` },
  { key: "orders", label: "سفارشات", icon: ShoppingCart, href: id => `/orders/${id}` },
  { key: "visits", label: "ویزیت‌ها", icon: ClipboardCheck, href: id => `/visits/${encodeURIComponent(id)}` },
  { key: "routes", label: "مسیرها", icon: RouteIcon, href: id => `/routes/${encodeURIComponent(id)}` },
  { key: "products", label: "کالاها", icon: Package, href: id => `/products/${encodeURIComponent(id)}` },
  { key: "tasks", label: "وظایف", icon: ListTodo, href: id => `/tasks/${encodeURIComponent(id)}` },
];

export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  // Reset + focus belong to *opening* the palette: resetting inside the timeout keeps the
  // effect free of synchronous state writes while still clearing the previous query.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => { setQ(""); inputRef.current?.focus(); }, 30);
    return () => window.clearTimeout(t);
  }, [open]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["global-search", q],
    queryFn: () => api.get<SearchResults>("/search", { q }).then(r => r.data),
    enabled: q.trim().length >= 2,
  });

  if (!open) return null;
  const hasResults = data && GROUPS.some(g => data[g.key].length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh]" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search size={18} className="shrink-0 text-slate-400" />
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)}
            placeholder="جستجو در ویزیتورها، مشتریان، سفارشات، مسیرها، وظایف..."
            className="h-14 w-full bg-transparent text-[14px] outline-none placeholder:text-slate-400" aria-label="جستجوی سراسری" />
          <kbd className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-[9px] font-bold text-slate-400"><Command size={10} />K</kbd>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="بستن"><X size={16} /></button>
        </div>
        <div className="max-h-96 overflow-y-auto p-2">
          {q.trim().length < 2 && <p className="px-3 py-6 text-center text-[11px] text-slate-400">حداقل ۲ حرف وارد کنید… مثال: «رضا»، «رفیعی»، «CH-10021»</p>}
          {q.trim().length >= 2 && isFetching && <p className="px-3 py-6 text-center text-[11px] text-slate-400">در حال جستجو…</p>}
          {q.trim().length >= 2 && isError && <p role="alert" className="px-3 py-6 text-center text-xs text-rose-700">جستجو ناموفق بود. <button className="underline" onClick={() => void refetch()}>تلاش دوباره</button></p>}
          {q.trim().length >= 2 && !isFetching && !isError && !hasResults && <p className="px-3 py-6 text-center text-[11px] text-slate-400">نتیجه‌ای یافت نشد.</p>}
          {data && GROUPS.map(group => {
            const items = data[group.key];
            if (!items.length) return null;
            return (
              <div key={group.key} className="mb-1">
                <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{group.label}</div>
                {items.map((item: Record<string, unknown>) => (
                  <button key={String(item.id)}
                    onClick={() => { router.push(group.href(String(item.id))); onClose(); }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-right text-[12px] text-slate-700 transition-colors hover:bg-brand-50">
                    <group.icon size={15} className="shrink-0 text-slate-400" />
                    <span className="flex-1 truncate font-semibold">{String(item.name ?? item.code ?? item.purpose ?? item.title)}</span>
                    <span className="truncate text-[10px] text-slate-400 max-w-[40%]">{String(item.phone ?? item.address ?? item.sku ?? item.total ?? "")}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div className="border-t border-slate-100 bg-slate-50 px-4 py-1.5 text-[9px] text-slate-400">نتایج جستجو از داده‌های نمایشی استخراج می‌شود · {toFaDigits(0)}ms</div>
      </div>
    </div>
  );
}
