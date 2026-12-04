"use client";
// Reusable three-state permission matrix (بدون دسترسی / نمایش / ویرایش).
import { useMemo, useState } from "react";
import {
  Ban, Check, ChevronDown, Eye, Layers, LayoutDashboard, Lock, PencilLine, Search, ShieldAlert,
  ShoppingCart, Truck, TriangleAlert, Users, Wallet, SlidersHorizontal, type LucideIcon,
} from "lucide-react";
import { cn, toFaDigits } from "@/lib/format";
import {
  ACCESS_LEVELS, ACCESS_LEVEL_META, ACCESS_MODULES,
  type AccessLevel, type AccessLevels, type AccessModule,
} from "@/lib/access-control";

const ICONS: Record<string, LucideIcon> = {
  layout: LayoutDashboard, customers: Users, sales: ShoppingCart, logistics: Truck,
  people: Wallet, insight: SlidersHorizontal, admin: Layers,
};

const LEVEL_STYLE: Record<AccessLevel, { active: string; idle: string; icon: LucideIcon }> = {
  none: { active: "bg-rose-600 text-white shadow-sm", idle: "text-slate-500 hover:bg-rose-50 hover:text-rose-700", icon: Ban },
  view: { active: "bg-sky-600 text-white shadow-sm", idle: "text-slate-500 hover:bg-sky-50 hover:text-sky-700", icon: Eye },
  edit: { active: "bg-emerald-600 text-white shadow-sm", idle: "text-slate-500 hover:bg-emerald-50 hover:text-emerald-700", icon: PencilLine },
};

export function LevelSelector({
  value, onChange, disabled, label, inherited, compact,
}: {
  value: AccessLevel;
  onChange: (level: AccessLevel) => void;
  disabled?: boolean;
  label: string;
  inherited?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <div role="group" aria-label={label} className={cn("inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5", disabled && "opacity-60")}>
        {ACCESS_LEVELS.map(level => {
          const meta = ACCESS_LEVEL_META[level];
          const Icon = LEVEL_STYLE[level].icon;
          const active = value === level;
          return (
            <button
              key={level}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              aria-label={`${label} — ${meta.label}`}
              title={`${meta.label} — ${meta.hint}`}
              onClick={() => onChange(level)}
              className={cn(
                "inline-flex items-center justify-center gap-1 rounded-md font-bold transition-colors disabled:cursor-not-allowed",
                compact ? "h-7 px-2 text-[10px]" : "h-8 px-2.5 text-[10.5px]",
                active ? LEVEL_STYLE[level].active : LEVEL_STYLE[level].idle,
              )}
            >
              <Icon size={compact ? 11 : 12} />
              <span className={cn(compact && "hidden sm:inline")}>{meta.short}</span>
            </button>
          );
        })}
      </div>
      {inherited && (
        <span title="این مورد از پیش‌فرض نقش به ارث رسیده است" className="hidden items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 sm:inline-flex">
          <Check size={9} />نقش
        </span>
      )}
    </div>
  );
}

function ModuleCard({
  module, levels, baseline, onChange, onBulk, disabled, collapsed, onToggle, changedKeys,
}: {
  module: AccessModule;
  levels: AccessLevels;
  baseline?: AccessLevels;
  onChange: (feature: string, level: AccessLevel) => void;
  onBulk: (module: AccessModule, level: AccessLevel) => void;
  disabled?: boolean;
  collapsed: boolean;
  onToggle: () => void;
  changedKeys: Set<string>;
}) {
  const Icon = ICONS[module.icon] ?? Layers;
  const counts = useMemo(() => {
    const acc = { none: 0, view: 0, edit: 0 };
    module.features.forEach(f => { acc[(levels[f.key] ?? "none") as AccessLevel] += 1; });
    return acc;
  }, [module, levels]);
  const total = module.features.length;
  const fullyOpen = counts.edit === total;
  const fullyHidden = counts.none === total;

  return (
    <section className="overflow-hidden rounded-xl2 border border-slate-200 bg-white shadow-card">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-3 py-2.5">
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} className="flex min-w-0 flex-1 items-center gap-2 text-right">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-brand-700 shadow-sm"><Icon size={15} /></span>
          <span className="min-w-0">
            <span className="block truncate text-[12px] font-extrabold text-slate-800">{module.label}</span>
            <span className="block truncate text-[9.5px] text-slate-400">{module.description}</span>
          </span>
          <ChevronDown size={15} className={cn("shrink-0 text-slate-400 transition-transform", collapsed && "-rotate-90")} />
        </button>
        <div className="flex items-center gap-1.5">
          <span className="hidden items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 sm:inline-flex">
            ویرایش {toFaDigits(counts.edit)}
          </span>
          <span className="hidden items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold text-sky-700 sm:inline-flex">
            نمایش {toFaDigits(counts.view)}
          </span>
          {counts.none > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
              بدون {toFaDigits(counts.none)}
            </span>
          )}
          {!disabled && (
            <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5">
              {(["none", "view", "edit"] as AccessLevel[]).map(level => (
                <button key={level} type="button" onClick={() => onBulk(module, level)}
                  title={`همهٔ «${module.label}» → ${ACCESS_LEVEL_META[level].label}`}
                  className={cn("rounded-md px-1.5 py-1 text-[9px] font-extrabold transition-colors",
                    (level === "none" && fullyHidden) || (level === "edit" && fullyOpen)
                      ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-100")}>
                  {ACCESS_LEVEL_META[level].short}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>
      {!collapsed && (
        <ul className="divide-y divide-slate-50">
          {module.features.map(feature => {
            const value = levels[feature.key] ?? "none";
            const inherited = !!baseline && baseline[feature.key] === value;
            return (
              <li key={feature.key} className="flex flex-wrap items-center gap-2 px-3 py-2 transition-colors hover:bg-slate-50/60">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11.5px] font-bold text-slate-700">{feature.label}</span>
                    {feature.sensitive && (
                      <span title="بخش حساس — با احتیاط دسترسی بدهید" className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1 py-0.5 text-[8.5px] font-extrabold text-amber-700">
                        <ShieldAlert size={8} />حساس
                      </span>
                    )}
                    {feature.action && (
                      <span className="rounded bg-violet-50 px-1 py-0.5 text-[8.5px] font-extrabold text-violet-700">عملیات</span>
                    )}
                    {changedKeys.has(feature.key) && (
                      <span className="rounded bg-brand-50 px-1 py-0.5 text-[8.5px] font-extrabold text-brand-700">تغییر یافته</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[9.5px] text-slate-400" title={feature.description}>{feature.description}</p>
                </div>
                <LevelSelector value={value} label={feature.label} disabled={disabled}
                  inherited={inherited && value !== "none"}
                  onChange={level => onChange(feature.key, level)} compact />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function LevelMatrix({
  levels, baseline, onChange, onBulk, disabled, search, showOnlyChanged, changedKeys,
}: {
  levels: AccessLevels;
  baseline?: AccessLevels;
  onChange: (feature: string, level: AccessLevel) => void;
  onBulk: (module: AccessModule, level: AccessLevel) => void;
  disabled?: boolean;
  search: string;
  showOnlyChanged: boolean;
  changedKeys: Set<string>;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const modules = useMemo(() => {
    const q = search.trim();
    return ACCESS_MODULES.map(module => ({
      ...module,
      features: module.features.filter(f => {
        if (showOnlyChanged && !changedKeys.has(f.key)) return false;
        if (!q) return true;
        return `${f.label} ${f.description}`.includes(q) || module.label.includes(q);
      }),
    })).filter(module => module.features.length > 0);
  }, [search, showOnlyChanged, changedKeys]);

  if (!modules.length) {
    return (
      <div className="rounded-xl2 border border-dashed border-slate-200 bg-white p-8 text-center">
        <Search size={22} className="mx-auto text-slate-300" />
        <p className="mt-2 text-[11px] font-bold text-slate-500">موردی با این جست‌وجو یا فیلتر پیدا نشد</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {modules.map(module => (
        <ModuleCard key={module.key} module={module} levels={levels} baseline={baseline}
          onChange={onChange} onBulk={onBulk} disabled={disabled}
          collapsed={!!collapsed[module.key]} onToggle={() => setCollapsed(c => ({ ...c, [module.key]: !c[module.key] }))}
          changedKeys={changedKeys} />
      ))}
    </div>
  );
}

export function LevelLegend() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[9.5px] text-slate-500">
      {ACCESS_LEVELS.map(level => {
        const meta = ACCESS_LEVEL_META[level];
        const Icon = LEVEL_STYLE[level].icon;
        return (
          <span key={level} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-1">
            <Icon size={10} className={level === "none" ? "text-rose-600" : level === "view" ? "text-sky-600" : "text-emerald-600"} />
            <b className="font-extrabold text-slate-700">{meta.label}</b>
            <span className="hidden text-slate-400 sm:inline">— {meta.hint}</span>
          </span>
        );
      })}
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-1 text-amber-800">
        <TriangleAlert size={10} />سطح «بدون دسترسی» هم در منو و هم در API اعمال می‌شود
      </span>
      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-slate-500">
        <Lock size={10} />مدیر عامل همیشه دسترسی کامل دارد
      </span>
    </div>
  );
}
