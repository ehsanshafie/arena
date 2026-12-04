"use client";
// ─── Analytics filter state ──────────────────────────────────────────────────
// One URL-synced filter object shared by the dashboard and the report workspace.
// Supports: time range (presets + custom Jalali date entry), granularity, comparison
// mode, and every dimension filter (place / visitor / supervisor / customer /
// customer group / product / brand / category / payment / status / purpose / tag).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bookmark, BookmarkCheck, Building2, CalendarDays, ChevronDown, Filter, Layers, Package, RotateCcw,
  Search, Sparkles, Tag, Trash2, UserRound, Users, Wallet, X,
} from "lucide-react";
import { cn, toFaDigits } from "@/lib/format";
import { Button } from "@/components/ui";

export type FilterState = {
  range: string; from?: string; to?: string; granularity: string; compare: string;
  visitor_id?: string; supervisor_id?: string; territory_id?: string; customer_id?: string;
  category?: string; brand?: string; product_id?: string; payment_method?: string;
  order_status?: string; price_tier?: string; customer_status?: string; visit_purpose?: string; tag?: string;
};

export const RANGE_OPTIONS = [
  { value: "today", label: "امروز" },
  { value: "yesterday", label: "دیروز" },
  { value: "7d", label: "۷ روز" },
  { value: "14d", label: "۱۴ روز" },
  { value: "30d", label: "۳۰ روز" },
  { value: "90d", label: "۹۰ روز" },
  { value: "custom", label: "بازهٔ دلخواه" },
];

export type FilterOptions = {
  visitors: Array<{ id: string; name: string; initials?: string; avatarColor?: string; supervisorId?: string | null }>;
  supervisors: Array<{ id: string; name: string }>;
  territories: Array<{ id: string; name: string; color?: string }>;
  customers: Array<{ id: string; name: string }>;
  categories: string[];
  brands: string[];
  products: Array<{ id: string; name: string; sku?: string; brand?: string }>;
  tags: string[];
  purposes: string[];
  paymentMethods: string[];
  priceTiers: string[];
  customerStatuses: string[];
};

export const PAYMENT_LABELS: Record<string, string> = { cash: "نقدی", card: "کارت‌خوان", transfer: "حواله", cheque: "چک", credit: "اعتباری", other: "سایر" };
export const ORDER_STATUS_LABELS: Record<string, string> = {
  draft: "پیش‌نویس", pending_approval: "در انتظار تأیید", approved: "تأییدشده", preparing: "در آماده‌سازی",
  shipped: "ارسال‌شده", delivered: "تحویل‌شده", rejected: "رد‌شده", cancelled: "لغو‌شده",
};
export const PRICE_TIER_LABELS: Record<string, string> = { retail: "خرده‌فروشی", wholesale: "عمده", key_account: "مشتری کلیدی" };
export const CUSTOMER_STATUS_LABELS: Record<string, string> = { active: "فعال", prospect: "بالقوه", inactive: "غیرفعال" };

const DEFAULT_STATE: FilterState = { range: "30d", granularity: "day", compare: "previous" };

/** Every key owned by the filter bar — used to keep unrelated query params intact. */
export const FILTER_KEYS = new Set<string>([
  "range", "from", "to", "granularity", "compare", "visitor_id", "supervisor_id", "territory_id", "customer_id",
  "category", "brand", "product_id", "payment_method", "order_status", "price_tier", "customer_status", "visit_purpose", "tag",
]);

export function filtersToQuery(state: FilterState): string {
  const params = new URLSearchParams();
  Object.entries(state).forEach(([key, value]) => { if (value) params.set(key, String(value)); });
  return params.toString();
}

export function queryToFilters(params: URLSearchParams): FilterState {
  const state: FilterState = { ...DEFAULT_STATE };
  (Object.keys(DEFAULT_STATE) as Array<keyof FilterState>).forEach(key => {
    const value = params.get(key);
    if (value) state[key] = value;
  });
  (["from", "to", "visitor_id", "supervisor_id", "territory_id", "customer_id", "category", "brand", "product_id",
    "payment_method", "order_status", "price_tier", "customer_status", "visit_purpose", "tag"] as const).forEach(key => {
    const value = params.get(key);
    if (value) state[key] = value;
  });
  return state;
}

export function useAnalyticsFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = useMemo(() => queryToFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
  const setState = useCallback((patch: Partial<FilterState>) => {
    const next: FilterState = { ...state, ...patch };
    Object.keys(next).forEach(key => {
      const value = next[key as keyof FilterState];
      if (!value) delete next[key as keyof FilterState];
    });
    const params = new URLSearchParams(filtersToQuery(next));
    const current = new URLSearchParams(searchParams.toString());
    // preserve unrelated params (tab, dimension, column_dimension …) so filters never reset the workspace
    current.forEach((value, key) => { if (!FILTER_KEYS.has(key)) params.set(key, value); });
    const query = params.toString();
    router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, { scroll: false });
  }, [router, searchParams, state]);
  const reset = useCallback(() => {
    const current = new URLSearchParams(searchParams.toString());
    [...FILTER_KEYS].forEach(key => current.delete(key));
    const query = current.toString();
    router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, { scroll: false });
  }, [router, searchParams]);
  return { state, setState, reset };
}

const ACTIVE_KEYS: Array<{ key: keyof FilterState; label: string }> = [
  { key: "visitor_id", label: "ویزیتور" }, { key: "supervisor_id", label: "سرپرست" }, { key: "territory_id", label: "قلمرو" },
  { key: "customer_id", label: "مشتری" }, { key: "customer_status", label: "وضعیت مشتری" }, { key: "price_tier", label: "لیست قیمت" },
  { key: "category", label: "ردهٔ کالا" }, { key: "brand", label: "برند" }, { key: "product_id", label: "کالا" },
  { key: "payment_method", label: "پرداخت" }, { key: "order_status", label: "وضعیت سفارش" },
  { key: "visit_purpose", label: "هدف ویزیت" }, { key: "tag", label: "برچسب" },
];

function labelFor(key: keyof FilterState, value: string, options: FilterOptions): string {
  switch (key) {
    case "visitor_id": return options.visitors.find(v => v.id === value)?.name ?? value;
    case "supervisor_id": return options.supervisors.find(v => v.id === value)?.name ?? value;
    case "territory_id": return options.territories.find(v => v.id === value)?.name ?? value;
    case "customer_id": return options.customers.find(v => v.id === value)?.name ?? value;
    case "product_id": return options.products.find(v => v.id === value)?.name ?? value;
    case "payment_method": return PAYMENT_LABELS[value] ?? value;
    case "order_status": return ORDER_STATUS_LABELS[value] ?? value;
    case "price_tier": return PRICE_TIER_LABELS[value] ?? value;
    case "customer_status": return CUSTOMER_STATUS_LABELS[value] ?? value;
    default: return value;
  }
}

function Dropdown({ label, icon: Icon, value, options, onChange, searchable = false, active = false, width = "w-52" }: {
  label: string; icon: typeof Filter; value?: string;
  options: Array<{ value: string; label: string }>; onChange: (value: string | undefined) => void;
  searchable?: boolean; active?: boolean; width?: string;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);
  const visible = term ? options.filter(o => o.label.includes(term)) : options;
  const selected = options.find(o => o.value === value);
  return (
    <div className="relative" onClick={event => event.stopPropagation()}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        className={cn("inline-flex h-8 max-w-[11rem] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold transition-colors",
          active ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50")}>
        <Icon size={12} className={active ? "text-brand-600" : "text-slate-400"} />
        <span className="truncate">{selected?.label ?? label}</span>
        <ChevronDown size={11} className="shrink-0 opacity-60" />
      </button>
      {open && (
        <div className={cn("absolute right-0 top-9 z-40 max-h-72 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-pop", width)}>
          {searchable && (
            <div className="mb-1 flex items-center gap-1 rounded-lg border border-slate-200 px-1.5">
              <Search size={11} className="text-slate-400" />
              <input autoFocus value={term} onChange={event => setTerm(event.target.value)} placeholder="جستجو…"
                className="h-7 w-full bg-transparent text-[10px] outline-none placeholder:text-slate-400" />
            </div>
          )}
          <div className="max-h-56 overflow-y-auto">
            <button type="button" onClick={() => { onChange(undefined); setOpen(false); }}
              className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-right text-[10px] font-bold", !value ? "bg-brand-50 text-brand-800" : "text-slate-500 hover:bg-slate-50")}>
              همه
            </button>
            {visible.map(option => (
              <button key={option.value} type="button" onClick={() => { onChange(option.value); setOpen(false); }}
                className={cn("flex w-full items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-right text-[10px]",
                  option.value === value ? "bg-brand-50 font-extrabold text-brand-800" : "text-slate-600 hover:bg-slate-50")}>
                <span className="truncate">{option.label}</span>
              </button>
            ))}
            {!visible.length && <p className="px-2 py-3 text-center text-[9.5px] text-slate-400">موردی یافت نشد</p>}
          </div>
        </div>
      )}
    </div>
  );
}

const SAVED_KEY = "cheragh-saved-views:v1";
type SavedView = { id: string; name: string; query: string; createdAt: string };

export function FilterBar({ state, setState, reset, options, windowLabel, compareLabel, activeCount }: {
  state: FilterState;
  setState: (patch: Partial<FilterState>) => void;
  reset: () => void;
  options: FilterOptions;
  windowLabel?: string;
  compareLabel?: string;
  activeCount?: number;
}) {
  const [customOpen, setCustomOpen] = useState(state.range === "custom");
  const [savedOpen, setSavedOpen] = useState(false);
  const [saved, setSaved] = useState<SavedView[]>([]);
  const loadSaved = () => {
    try { setSaved(JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? "[]") as SavedView[]); } catch { setSaved([]); }
  };
  const persist = (views: SavedView[]) => {
    setSaved(views);
    try { window.localStorage.setItem(SAVED_KEY, JSON.stringify(views)); } catch { /* storage disabled */ }
  };
  const activeFilters = ACTIVE_KEYS.filter(entry => state[entry.key]);
  const chips = activeFilters.map(entry => ({ ...entry, value: String(state[entry.key]) }));

  return (
    <div className="space-y-2 rounded-xl2 border border-slate-200/80 bg-white p-2.5 shadow-card">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 p-0.5">
          {RANGE_OPTIONS.map(option => (
            <button key={option.value} type="button" aria-pressed={state.range === option.value}
              onClick={() => { setState({ range: option.value }); if (option.value === "custom") setCustomOpen(true); }}
              className={cn("h-7 rounded-md px-1.5 text-[10px] font-bold transition-colors",
                state.range === option.value ? "bg-brand-700 text-white shadow-sm" : "text-slate-500 hover:bg-slate-100")}>
              {option.label}
            </button>
          ))}
        </div>
        {state.range === "custom" && (
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1">
            <CalendarDays size={11} className="text-slate-400" />
            <input type="date" value={state.from ?? ""} onChange={event => setState({ from: event.target.value })} aria-label="از تاریخ"
              className="w-24 bg-transparent text-[10px] font-num outline-none" />
            <span className="text-[9px] text-slate-400">تا</span>
            <input type="date" value={state.to ?? ""} onChange={event => setState({ to: event.target.value })} aria-label="تا تاریخ"
              className="w-24 bg-transparent text-[10px] font-num outline-none" />
          </div>
        )}
        <Dropdown label="تفکیک" icon={Layers} value={state.granularity} active={state.granularity !== "day"}
          options={[{ value: "day", label: "روزانه" }, { value: "week", label: "هفتگی" }, { value: "month", label: "ماهانه" }]}
          onChange={value => setState({ granularity: value ?? "day" })} />
        <Dropdown label="مقایسه" icon={Sparkles} value={state.compare} active={state.compare !== "previous"}
          options={[{ value: "previous", label: "با دورهٔ قبل" }, { value: "lastyear", label: "با سال قبل" }, { value: "none", label: "بدون مقایسه" }]}
          onChange={value => setState({ compare: value ?? "previous" })} />
        <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
        <Dropdown label="قلمرو" icon={Building2} value={state.territory_id} searchable
          options={options.territories.map(t => ({ value: t.id, label: t.name }))} onChange={value => setState({ territory_id: value })} />
        <Dropdown label="ویزیتور" icon={UserRound} value={state.visitor_id} searchable
          options={options.visitors.map(v => ({ value: v.id, label: v.name }))} onChange={value => setState({ visitor_id: value })} />
        {options.supervisors.length > 0 && (
          <Dropdown label="سرپرست" icon={Users} value={state.supervisor_id} searchable
            options={options.supervisors.map(v => ({ value: v.id, label: v.name }))} onChange={value => setState({ supervisor_id: value })} />
        )}
        <Dropdown label="مشتری" icon={Users} value={state.customer_id} searchable
          options={options.customers.map(c => ({ value: c.id, label: c.name }))} onChange={value => setState({ customer_id: value })} />
        <Dropdown label="دستهٔ مشتری" icon={Tag} value={state.price_tier} active={!!state.price_tier}
          options={options.priceTiers.map(t => ({ value: t, label: PRICE_TIER_LABELS[t] ?? t }))} onChange={value => setState({ price_tier: value })} />
        <Dropdown label="وضعیت مشتری" icon={Tag} value={state.customer_status} active={!!state.customer_status}
          options={options.customerStatuses.map(t => ({ value: t, label: CUSTOMER_STATUS_LABELS[t] ?? t }))} onChange={value => setState({ customer_status: value })} />
        <Dropdown label="ردهٔ کالا" icon={Package} value={state.category} searchable
          options={options.categories.map(t => ({ value: t, label: t }))} onChange={value => setState({ category: value })} />
        <Dropdown label="برند" icon={Package} value={state.brand} searchable
          options={options.brands.map(t => ({ value: t, label: t }))} onChange={value => setState({ brand: value })} />
        <Dropdown label="کالا" icon={Package} value={state.product_id} searchable width="w-64"
          options={options.products.map(p => ({ value: p.id, label: p.name }))} onChange={value => setState({ product_id: value })} />
        <Dropdown label="روش پرداخت" icon={Wallet} value={state.payment_method} active={!!state.payment_method}
          options={options.paymentMethods.map(t => ({ value: t, label: PAYMENT_LABELS[t] ?? t }))} onChange={value => setState({ payment_method: value })} />
        <Dropdown label="وضعیت سفارش" icon={Filter} value={state.order_status} active={!!state.order_status}
          options={Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({ value, label }))} onChange={value => setState({ order_status: value })} />
        <Dropdown label="هدف ویزیت" icon={Filter} value={state.visit_purpose} active={!!state.visit_purpose}
          options={options.purposes.map(t => ({ value: t, label: t }))} onChange={value => setState({ visit_purpose: value })} />
        <Dropdown label="برچسب" icon={Tag} value={state.tag} active={!!state.tag}
          options={options.tags.map(t => ({ value: t, label: t }))} onChange={value => setState({ tag: value })} />

        <div className="relative mr-auto flex items-center gap-1">
          <div className="relative">
            <button type="button" onClick={() => { if (!savedOpen) loadSaved(); setSavedOpen(v => !v); }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50">
              <Bookmark size={12} className="text-slate-400" />نمای ذخیره‌شده
            </button>
            {savedOpen && (
              <div className="absolute left-0 top-9 z-40 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-pop">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[9.5px] font-extrabold text-slate-500">نماهای من</span>
                  <button type="button" className="inline-flex items-center gap-0.5 text-[9px] font-bold text-brand-700"
                    onClick={() => {
                      const name = window.prompt("نام این نما؟");
                      if (!name) return;
                      persist([{ id: String(Date.now()), name, query: filtersToQuery(state), createdAt: new Date().toISOString() }, ...saved].slice(0, 8));
                    }}>
                    <BookmarkCheck size={11} />ذخیرهٔ فعلی
                  </button>
                </div>
                {saved.length ? saved.map(view => (
                  <div key={view.id} className="flex items-center justify-between gap-1 rounded-lg px-1.5 py-1 hover:bg-slate-50">
                    <button type="button" className="flex-1 truncate text-right text-[10px] font-bold text-slate-600"
                      onClick={() => { setState({ ...DEFAULT_STATE, ...Object.fromEntries(new URLSearchParams(view.query)) }); setSavedOpen(false); }}>
                      {view.name}
                    </button>
                    <button type="button" aria-label="حذف نما" onClick={() => persist(saved.filter(item => item.id !== view.id))} className="text-slate-300 hover:text-rose-500">
                      <Trash2 size={11} />
                    </button>
                  </div>
                )) : <p className="px-1 py-3 text-center text-[9.5px] text-slate-400">هنوز نمایی ذخیره نکرده‌اید</p>}
              </div>
            )}
          </div>
          {activeFilters.length > 0 && (
            <Button size="sm" variant="ghost" onClick={reset} className="h-8 gap-1 px-2 text-[10px]" aria-label="پاک‌کردن فیلترها">
              <RotateCcw size={12} />پاک‌سازی
            </Button>
          )}
        </div>
      </div>

      {(chips.length > 0 || windowLabel) && (
        <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2">
          {windowLabel && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{windowLabel}</span>}
          {compareLabel && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">{compareLabel}</span>}
          {chips.map(chip => (
            <span key={chip.key} className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[9px] font-bold text-brand-800">
              <span className="text-brand-500">{chip.label}:</span>{labelFor(chip.key, chip.value, options)}
              <button type="button" aria-label={`حذف فیلتر ${chip.label}`} onClick={() => setState({ [chip.key]: undefined })}
                className="grid h-3 w-3 place-items-center rounded-full bg-brand-200/60 text-brand-800 hover:bg-brand-300">
                <X size={8} />
              </button>
            </span>
          ))}
          {typeof activeCount === "number" && activeCount > 0 && (
            <span className="text-[9px] text-slate-400">({toFaDigits(activeCount)} فیلتر بعد از بازه اعمال شده)</span>
          )}
          {customOpen && state.range === "custom" && !state.from && (
            <span className="text-[9px] font-bold text-amber-600">برای بازهٔ دلخواه، تاریخ شروع و پایان را وارد کنید</span>
          )}
        </div>
      )}
    </div>
  );
}
