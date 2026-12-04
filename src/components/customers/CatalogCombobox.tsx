"use client";
// ─── CatalogCombobox — type once, never duplicate ──────────────────────────────
// One control for picking *or* creating a brand / product / category.
// Behaviour that matters in the field (slow phones, gloves, Persian keyboard):
//  • suggests on the first 2 characters, ranked exact → prefix → word overlap → typo
//  • shows WHY a suggestion matched and how many shops already carry it
//  • creating is always one tap away but never accidental (Enter picks the top hit)
//  • keyboard-first: ↑ ↓ Enter Esc, plus full ARIA combobox semantics
//  • Persian digits and «ي/ك» variants are normalized before sending
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Plus, Search, Sparkles } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { matchCatalog, normalizeName, type CatalogMatch } from "@/lib/catalog";
import { CATALOG_KIND_LABELS, type CatalogEntity, type CatalogKind } from "@/lib/types";

export interface CatalogComboboxProps {
  kind: CatalogKind;
  value: string | null;
  valueLabel?: string | null;
  onChange: (entity: CatalogEntity | null) => void;
  /** extra fields applied when the entity is created inline (product → brand/category) */
  defaults?: { category?: string | null; brand?: string | null; unit?: string | null };
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  /** allow clearing the value */
  clearable?: boolean;
  autoFocus?: boolean;
  id?: string;
  className?: string;
  /** hint under the field, e.g. «برند را انتخاب کنید یا بنویسید» */
  hint?: string;
  /** when set, creating new entries is blocked (read-only screens) */
  allowCreate?: boolean;
}

interface CatalogResponse { items: CatalogEntity[]; matches?: Array<{ id: string; score: number; reason: string }>; exact: boolean; query: string }

const REASON_LABEL: Record<CatalogMatch["reason"], string> = {
  exact: "دقیقاً همین",
  alias: "نام دیگر",
  prefix: "شروع مشابه",
  tokens: "کلمات مشترک",
  typo: "املای نزدیک",
};

export function CatalogCombobox({
  kind, value, valueLabel, onChange, defaults, label, placeholder, disabled, clearable = true,
  autoFocus, id, className, hint, allowCreate = true,
}: CatalogComboboxProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const auto = useId();
  const inputId = id ?? `catalog-${auto.replace(/:/g, "")}`;
  const listId = `${inputId}-listbox`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // -1 = "nothing highlighted yet"; Enter then takes the top hit
  const [selected, setSelected] = useState<CatalogEntity | null>(
    value ? ({ id: value, kind, name: valueLabel ?? "", norm: normalizeName(valueLabel ?? ""), aliases: [], usageCount: 0, source: "field", demo: true, createdBy: null, createdAt: "", updatedAt: "" } as CatalogEntity) : null,
  );
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the visible label in sync when a parent stores the entity elsewhere (e.g. reopening a row).
  // State is derived during render from the incoming props — no effect, no cascading render.
  const [syncedValue, setSyncedValue] = useState<string | null>(value);
  if ((value ?? null) !== syncedValue) {
    setSyncedValue(value ?? null);
    setSelected(value ? ({ id: value, kind, name: valueLabel ?? "", norm: normalizeName(valueLabel ?? ""), aliases: [], usageCount: 0, source: "field", demo: true, createdBy: null, createdAt: "", updatedAt: "" } as CatalogEntity) : null);
  } else if (value && valueLabel && selected?.id === value && selected.name !== valueLabel) {
    setSelected({ ...selected, name: valueLabel });
  }

  const typed = query.trim();
  const { data: suggestions = [], isFetching } = useQuery<CatalogEntity[]>({
    queryKey: ["catalog", kind, typed],
    queryFn: () => api.get<CatalogResponse>("/catalog", { kind, q: typed, limit: 8 }).then(response => response.data.items),
    enabled: open && !disabled,
    staleTime: 60_000,
  });

  // Local scoring keeps suggestions instant while the request is in flight (offline-friendly).
  const ranked = useMemo(() => {
    if (!typed) return suggestions;
    const scores = matchCatalog(typed, suggestions, { kind, limit: 8 });
    if (!scores.length) return suggestions;
    return scores.map(match => match.entity);
  }, [typed, suggestions, kind]);

  const exactExisting = useMemo(() => {
    const norm = normalizeName(typed);
    if (!norm) return null;
    return ranked.find(entity => entity.norm === norm) ?? null;
  }, [typed, ranked]);

  const create = useMutation({
    mutationFn: (name: string) => api.post<{ entity: CatalogEntity; created: boolean; reused?: boolean }>("/catalog", {
      kind, name, category: defaults?.category ?? null, brand: defaults?.brand ?? null, unit: defaults?.unit ?? null,
    }),
    onSuccess: response => {
      const entity = response.data.entity;
      setSelected(entity);
      onChange(entity);
      setQuery("");
      setOpen(false);
      if (response.data.created) toast(`${CATALOG_KIND_LABELS[kind]} «${entity.name}» به کاتالوگ بازار اضافه شد`, "success");
      else toast(`«${entity.name}» از قبل در کاتالوگ بود و انتخاب شد`, "info");
      qc.invalidateQueries({ queryKey: ["catalog"] });
      qc.invalidateQueries({ queryKey: ["market-report"] });
    },
    onError: error => toast(error instanceof Error ? error.message : "ثبت در کاتالوگ ناموفق بود", "error"),
  });

  const pick = useCallback((entity: CatalogEntity) => {
    setSelected(entity);
    onChange(entity);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  }, [onChange]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) { setOpen(false); setQuery(""); }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const createOption = typed.length >= 2 && !exactExisting && allowCreate;
  const optionCount = ranked.length + (createOption ? 1 : 0);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive(index => Math.min(optionCount - 1, index + 1)); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(-1, index - 1)); return; }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      if (active >= 0 && active < ranked.length) { pick(ranked[active]); return; }
      if (active === -1 && ranked.length) { pick(ranked[0]); return; } // Enter accepts the best suggestion
      if (createOption) create.mutate(typed);
      return;
    }
    if (event.key === "Escape") { setOpen(false); setQuery(""); return; }
  };

  const showSelected = !!selected && !open;
  const displayText = faDigitsSafe(selected?.name ?? "");

  return (
    <div className={cn("relative", className)} ref={boxRef}>
      {label && <label htmlFor={inputId} className="mb-1 block text-xs font-bold text-slate-700">{label}</label>}
      <div className={cn(
        "flex min-h-11 items-center gap-1.5 rounded-lg border bg-white px-2.5 transition-colors",
        disabled ? "border-slate-200 bg-slate-50 opacity-70" : "border-slate-200 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100",
      )}>
        {showSelected ? <Check size={13} className="shrink-0 text-emerald-600" /> : <Search size={13} className="shrink-0 text-slate-400" />}
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && optionCount ? `${listId}-${active}` : undefined}
          autoFocus={autoFocus}
          disabled={disabled}
          autoComplete="off"
          enterKeyHint="search"
          value={open ? faDigitsSafe(query) : displayText}
          placeholder={placeholder ?? (selected ? "" : `${CATALOG_KIND_LABELS[kind]} را انتخاب یا بنویسید…`)}
          onFocus={() => { if (!disabled) { setOpen(true); setQuery(showSelected ? "" : query); } }}
          onChange={event => {
            const raw = event.target.value;
            setQuery(raw);
            setOpen(true);
            setActive(-1);
            if (!raw.trim() && selected && clearable) { setSelected(null); onChange(null); }
          }}
          onKeyDown={onKeyDown}
          className="h-9 min-w-0 flex-1 bg-transparent text-[12px] font-semibold text-slate-700 outline-none placeholder:font-normal placeholder:text-slate-400"
        />
        {isFetching && <Loader2 size={12} className="shrink-0 animate-spin text-slate-300" />}
        {showSelected && clearable && !disabled && (
          <button type="button" aria-label={`پاک‌کردن ${CATALOG_KIND_LABELS[kind]}`} onClick={() => { setSelected(null); onChange(null); setQuery(""); }}
            className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-500">✕</button>
        )}
        {selected && selected.usageCount > 0 && !open && (
          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-500" title="تعداد فروشگاه‌هایی که این مورد را دارند">
            {toFaDigits(selected.usageCount)} فروشگاه
          </span>
        )}
      </div>
      {hint && <p className="mt-1 text-[10px] text-slate-400">{hint}</p>}

      {open && (
        <div className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop">
          <ul id={listId} role="listbox" aria-label={`پیشنهادهای ${CATALOG_KIND_LABELS[kind]}`} className="max-h-64 overflow-y-auto">
            {ranked.map((entity, index) => (
              <li key={entity.id}>
                <button type="button" tabIndex={-1} id={`${listId}-${index}`} role="option" aria-selected={index === active}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(entity)}
                  className={cn("flex w-full items-center gap-2 px-3 py-2 text-right", index === active ? "bg-brand-50" : "bg-white hover:bg-slate-50")}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-slate-100 text-[9px] font-black text-slate-500">
                    {toFaDigits(index + 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-bold text-slate-800">{faDigitsSafe(entity.name)}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[8.5px] text-slate-400">
                      {entity.category && <span>{entity.category}</span>}
                      {entity.brand && entity.kind === "product" && <span>· {entity.brand}</span>}
                      {entity.source === "product" && <span className="rounded bg-emerald-50 px-1 text-emerald-700">در سبد ما</span>}
                      {entity.aliases.length > 0 && <span className="rounded bg-violet-50 px-1 text-violet-700">{toFaDigits(entity.aliases.length)} نام دیگر</span>}
                      {index === active && typed && <span className="rounded bg-slate-100 px-1">{REASON_LABEL[matchCatalog(typed, [entity], { kind })[0]?.reason ?? "prefix"]}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-[8.5px] font-bold text-slate-400">{toFaDigits(entity.usageCount)} فروشگاه</span>
                </button>
              </li>
            ))}
            {ranked.length === 0 && typed.length < 2 && (
              <li className="px-3 py-3 text-center text-[10px] text-slate-400">
                {typed ? "حداقل ۲ حرف بنویسید…" : "شروع به نوشتن کنید؛ موارد پرکاربرد پیشنهاد می‌شوند."}
              </li>
            )}
            {ranked.length === 0 && typed.length >= 2 && !createOption && (
              <li className="px-3 py-3 text-center text-[10px] text-slate-400">موردی یافت نشد.</li>
            )}
            {createOption && (
              <li>
                <button type="button" tabIndex={-1} id={`${listId}-${ranked.length}`} role="option" aria-selected={active === ranked.length}
                  onMouseEnter={() => setActive(ranked.length)}
                  onClick={() => create.mutate(typed)}
                  disabled={create.isPending}
                  className={cn("flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-right",
                    active === ranked.length ? "bg-amber-50" : "bg-white hover:bg-amber-50/60")}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-amber-100 text-amber-700"><Plus size={13} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-bold text-slate-800">ثبت {CATALOG_KIND_LABELS[kind]} جدید: «{faDigitsSafe(typed)}»</span>
                    <span className="flex items-center gap-1 text-[8.5px] text-slate-400"><Sparkles size={9} />اگر مورد مشابهی در کاتالوگ بازار باشد، همان انتخاب می‌شود</span>
                  </span>
                  {create.isPending && <Loader2 size={13} className="animate-spin text-amber-600" />}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Persian digits for display only; keeps Latin digits typed by the user intact. */
function faDigitsSafe(value: string): string {
  return /\d/.test(value) ? toFaDigits(value) : value;
}
