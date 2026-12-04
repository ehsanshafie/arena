"use client";
// Multi-value picker over the shared market catalog (brands / goods).
// Used by the customer profile custom fields so «برندهای تحت پوشش» is not limited to the
// options baked into the field definition: any new brand typed by a visitor joins the catalog.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Search, X } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { CatalogCombobox } from "@/components/customers/CatalogCombobox";
import { cn, toFaDigits } from "@/lib/format";
import { normalizeName } from "@/lib/catalog";
import { CATALOG_KIND_LABELS, type CatalogEntity, type CustomFieldOption, type CatalogKind } from "@/lib/types";

export function CatalogMultiPicker({
  kind, value, options = [], onChange, multiple, disabled, className, maxVisible = 24,
}: {
  kind: CatalogKind;
  value: string[];
  options?: CustomFieldOption[];
  onChange: (next: string[]) => void;
  multiple: boolean;
  disabled?: boolean;
  className?: string;
  maxVisible?: number;
}) {
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);

  const { data: catalog = [] } = useQuery<CatalogEntity[]>({
    queryKey: ["catalog", kind, "all"],
    queryFn: () => api.get<{ items: CatalogEntity[] }>("/catalog", { kind, limit: 50 }).then(response => response.data.items),
    staleTime: 5 * 60_000,
  });

  // Union of definition options (legacy/frozen vocabulary) and the live catalog, de-duplicated.
  const merged = useMemo(() => {
    const map = new Map<string, { value: string; label: string; usage: number }>();
    for (const option of options) map.set(normalizeName(option.value), { value: option.value, label: option.label, usage: 0 });
    for (const entity of catalog) {
      const key = normalizeName(entity.name);
      const existing = map.get(key);
      if (existing) { existing.usage = Math.max(existing.usage, entity.usageCount); continue; }
      map.set(key, { value: entity.name, label: entity.name, usage: entity.usageCount });
    }
    return [...map.values()].sort((a, b) => b.usage - a.usage || a.label.localeCompare(b.label, "fa"));
  }, [options, catalog]);

  const selectedKeys = new Set(value.map(normalizeName));
  const filtered = merged.filter(option => !filter.trim() || normalizeName(option.label).includes(normalizeName(filter)));
  const visible = showAll || filter.trim() ? filtered : filtered.slice(0, maxVisible);
  const hiddenCount = filtered.length - visible.length;

  const toggle = (optionValue: string) => {
    if (disabled) return;
    if (!multiple) { onChange([optionValue]); return; }
    const exists = selectedKeys.has(normalizeName(optionValue));
    onChange(exists ? value.filter(item => normalizeName(item) !== normalizeName(optionValue)) : [...value, optionValue]);
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      {selectedKeys.size > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map(item => (
            <span key={item} className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[9.5px] font-bold text-brand-800">
              {item}
              {!disabled && <button type="button" aria-label={`حذف ${item}`} onClick={() => toggle(item)} className="text-brand-400 hover:text-rose-600"><X size={10} /></button>}
            </span>
          ))}
        </div>
      )}
      {!disabled && (
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2">
          <Search size={11} className="text-slate-400" />
          <input value={filter} onChange={event => setFilter(event.target.value)} aria-label={`جست‌وجوی ${CATALOG_KIND_LABELS[kind]}`}
            placeholder={`جست‌وجو در ${toFaDigits(merged.length)} ${CATALOG_KIND_LABELS[kind]}…`}
            className="h-8 min-w-0 flex-1 bg-transparent text-[11px] outline-none" />
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {visible.map(option => {
          const on = selectedKeys.has(normalizeName(option.value));
          return (
            <button key={option.value} type="button" disabled={disabled} aria-pressed={on} onClick={() => toggle(option.value)}
              className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold transition-colors",
                on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-slate-50 text-slate-500 hover:border-brand-300",
                disabled && "cursor-default")}>
              {on && <Check size={9} />}{option.label}
              {option.usage > 0 && !on && <span className="text-[7.5px] font-normal text-slate-400">{toFaDigits(option.usage)}</span>}
            </button>
          );
        })}
        {hiddenCount > 0 && (
          <button type="button" onClick={() => setShowAll(true)} className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[9px] font-bold text-slate-500 hover:bg-slate-50">
            +{toFaDigits(hiddenCount)} مورد دیگر
          </button>
        )}
      </div>
      {!disabled && (
        <CatalogCombobox kind={kind} value={null} allowCreate
          placeholder={`${CATALOG_KIND_LABELS[kind]} جدید؟ بنویسید تا به کاتالوگ اضافه شود`}
          onChange={entity => { if (entity) { if (multiple) onChange([...value.filter(item => normalizeName(item) !== normalizeName(entity.name)), entity.name]); else onChange([entity.name]); } }} />
      )}
    </div>
  );
}
