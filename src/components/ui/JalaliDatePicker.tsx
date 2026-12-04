"use client";
// ─── Persian (Jalali) date & date-time picker ────────────────────────────────
// Native <input type="date"> renders a Gregorian calendar in the browser's locale,
// which is exactly what this app must not show. This picker keeps the same
// `YYYY-MM-DD` value contract (so forms and APIs are untouched) but renders a
// Saturday-first Jalali calendar with Persian digits, quick presets and an optional
// business-time clock.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { cn } from "@/lib/format";
import {
  JALALI_MONTHS, JALALI_PRESETS, JALALI_WEEKDAYS_SHORT, addJalaliMonths, faDigits, formatJalaliDate,
  fromJalali, jalaliMonthGrid, jalaliRelativeLabel, parseJalaliInput, parseFaDigits, toJalali, todayKey,
} from "@/lib/jalali";

const pad = (value: number) => String(value).padStart(2, "0");
const isKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));

export interface JalaliDatePickerProps {
  /** ISO `YYYY-MM-DD`, or `YYYY-MM-DDTHH:mm` when `withTime` is set. */
  value: string;
  onChange: (value: string) => void;
  label?: string;
  withTime?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  error?: string;
  className?: string;
  id?: string;
  /** Show the 7 recent/shortcut buttons above the calendar. */
  presets?: boolean;
  align?: "start" | "end";
}

export function JalaliDatePicker({
  value, onChange, label, withTime = false, min, max, disabled, required, placeholder = "انتخاب تاریخ",
  hint, error, className, id, presets = true, align = "start",
}: JalaliDatePickerProps) {
  const autoId = useId();
  const inputId = id ?? `jalali-${autoId.replace(/[:]/g, "")}`;
  const [open, setOpen] = useState(false);
  // The calendar is portalled so it is never clipped by a scrolling form or a modal.
  const [mounted, setMounted] = useState(false);
  const [placement, setPlacement] = useState<{ left: number; top: number; width: number; openUp: boolean } | null>(null);
  const [typed, setTyped] = useState("");
  const [editing, setEditing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const dateKey = (value ?? "").slice(0, 10);
  const timePart = value.includes("T") ? value.slice(11, 16) : "";
  const valid = isKey(dateKey);
  const selectedJalali = valid ? toJalali(dateKey) : null;
  const today = todayKey();
  // Anchor parts as primitives: React Compiler can track them (a Date/Jalali object
  // dependency would make it skip memoization entirely).
  const [todayYear, todayMonth] = useMemo(() => { const parts = toJalali(today); return [parts.jy, parts.jm] as const; }, [today]);

  // The visible month follows the value unless the user is browsing another month:
  // we keep the month the calendar was opened with and re-anchor it on every open.
  const [browsed, setBrowsed] = useState<{ jy: number; jm: number } | null>(null);
  const anchorYear = valid ? selectedJalali!.jy : todayYear;
  const anchorMonth = valid ? selectedJalali!.jm : todayMonth;
  const view = browsed ?? { jy: anchorYear, jm: anchorMonth };
  const setView = (next: { jy: number; jm: number } | ((current: { jy: number; jm: number }) => { jy: number; jm: number })) =>
    setBrowsed(current => typeof next === "function" ? next(current ?? { jy: anchorYear, jm: anchorMonth }) : next);
  const openCalendar = () => {
    const base = valid ? selectedJalali! : toJalali(today);
    setBrowsed({ jy: base.jy, jm: base.jm });
    setOpen(true);
  };

  const close = useCallback((focusBack = true) => {
    setOpen(false);
    setBrowsed(null);
    if (focusBack) buttonRef.current?.focus();
  }, []);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) { setPlacement(null); return; }
    const position = () => {
      const trigger = buttonRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(304, window.innerWidth - 16);
      const height = 430;
      const openUp = rect.bottom + height > window.innerHeight && rect.top > height;
      setPlacement({
        left: Math.max(8, Math.min(rect.right - width + (rect.width < width ? rect.width : 0), window.innerWidth - width - 8)),
        top: openUp ? Math.max(8, rect.top - height - 4) : rect.bottom + 4,
        width,
        openUp,
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !(target instanceof Element && target.closest(`[data-jalali-popover="${inputId}"]`))) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); close(); }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const viewYear = view.jy, viewMonth = view.jm;
  const grid = useMemo(() => jalaliMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const minKey = min?.slice(0, 10);
  const maxKey = max?.slice(0, 10);

  const emit = (nextDate: string, nextTime = timePart) => {
    if (withTime) {
      onChange(`${nextDate}T${nextTime || "09:00"}`);
      return;
    }
    onChange(nextDate);
  };

  const pickDay = (key: string) => {
    if ((minKey && key < minKey) || (maxKey && key > maxKey)) return;
    emit(key);
    if (!withTime) close();
  };

  const commitTyped = () => {
    const parsed = parseJalaliInput(typed);
    if (!parsed) { setEditing(false); return; }
    const key = fromJalali(parsed.jy, parsed.jm, parsed.jd);
    setEditing(false);
    if ((minKey && key < minKey) || (maxKey && key > maxKey)) return;
    setView({ jy: parsed.jy, jm: parsed.jm });
    emit(key);
  };

  const display = valid
    ? `${formatJalaliDate(dateKey)}${withTime ? ` · ${faDigits(timePart || "—")}` : ""}`
    : "";

  const monthLabel = `${JALALI_MONTHS[view.jm - 1]} ${faDigits(view.jy)}`;
  const typedValue = editing ? typed : valid ? `${faDigits(selectedJalali!.jy)}/${faDigits(pad(selectedJalali!.jm))}/${faDigits(pad(selectedJalali!.jd))}` : "";

  return (
    <div className={cn("relative", className)} ref={containerRef}>
      {label && (
        <label htmlFor={inputId} className="mb-1 block text-xs font-bold text-slate-700">
          {label}{required && <span className="text-rose-600"> *</span>}
        </label>
      )}
      <div className={cn("flex min-h-11 items-stretch overflow-hidden rounded-lg border bg-white transition-colors",
        error ? "border-rose-300" : open ? "border-brand-400 ring-2 ring-brand-100" : "border-slate-200 hover:border-slate-300",
        disabled && "opacity-60")}>
        <button
          id={inputId}
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={label ? `${label}: ${valid ? display : placeholder}` : undefined}
          onClick={() => (open ? close(false) : openCalendar())}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") { event.preventDefault(); openCalendar(); }
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 px-2.5 py-2 text-right text-xs font-bold text-slate-700"
        >
          <CalendarDays size={14} className="shrink-0 text-brand-600" />
          <span className={cn("truncate font-num", !valid && "font-normal text-slate-400")}>{valid ? display : placeholder}</span>
        </button>
        {valid && !disabled && (
          <button
            type="button"
            aria-label="پاک‌کردن تاریخ"
            onClick={() => onChange("")}
            className="grid w-7 shrink-0 place-items-center text-slate-300 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={11} />
          </button>
        )}
        {withTime && (
          <div className="flex items-center gap-1 border-r border-slate-200 bg-slate-50 px-2">
            <Clock size={12} className="text-slate-400" />
            <input
              type="text"
              inputMode="numeric"
              aria-label="ساعت (۲۴ ساعته)"
              value={timePart ? faDigits(timePart) : ""}
              placeholder="۰۹:۰۰"
              onChange={event => {
                const digits = parseFaDigits(event.target.value).replace(/[^\d:]/g, "").slice(0, 5);
                if (!valid) return;
                const [hourRaw, minuteRaw] = digits.split(":");
                const hour = Math.min(23, Number(hourRaw || "0")), minute = Math.min(59, Number(minuteRaw || "0"));
                if (digits.length === 5) onChange(`${dateKey}T${pad(hour)}:${pad(minute)}`);
              }}
              className="h-8 w-14 bg-transparent text-center text-xs font-bold text-slate-700 outline-none font-num"
            />
          </div>
        )}
      </div>
      {hint && !error && <p className="mt-1 text-[10px] text-slate-400">{hint}</p>}
      {error && <p className="mt-1 text-[10px] font-bold text-rose-600">{error}</p>}

      {open && mounted && createPortal(
        <div
          role="dialog"
          aria-modal="false"
          aria-label={label ? `تقویم ${label}` : "تقویم شمسی"}
          data-jalali-popover={inputId}
          style={placement
            ? { position: "fixed", left: placement.left, top: placement.top, width: placement.width }
            : { position: "fixed", left: -9999, top: -9999, width: 304 }}
          className={cn("z-[60] max-h-[min(30rem,calc(100dvh-1rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 shadow-pop",
            align === "end" && "sm:origin-top-left")}
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <button type="button" aria-label="ماه قبل" onClick={() => setView(current => addJalaliMonths(current.jy, current.jm, -1))}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
              <ChevronRight size={15} />
            </button>
            <span className="text-xs font-extrabold text-slate-800">{monthLabel}</span>
            <button type="button" aria-label="ماه بعد" onClick={() => setView(current => addJalaliMonths(current.jy, current.jm, 1))}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
              <ChevronLeft size={15} />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-slate-400">
            {JALALI_WEEKDAYS_SHORT.map((day, index) => <span key={day} className={cn("py-1", index === 6 && "text-rose-400")}>{day}</span>)}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {grid.cells.map(key => {
              const jalali = toJalali(key);
              const inMonth = jalali.jm === view.jm && jalali.jy === view.jy;
              const isSelected = valid && key === dateKey;
              const isToday = key === today;
              const outOfRange = (minKey && key < minKey) || (maxKey && key > maxKey);
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!!outOfRange}
                  aria-label={formatJalaliDate(key, { weekday: true })}
                  aria-current={isSelected ? "date" : undefined}
                  aria-pressed={isSelected}
                  onClick={() => pickDay(key)}
                  className={cn("relative grid h-8 place-items-center rounded-md text-[11px] font-bold transition-colors font-num",
                    !inMonth && "text-slate-300",
                    inMonth && "text-slate-700 hover:bg-brand-50",
                    isToday && !isSelected && "ring-1 ring-inset ring-brand-300",
                    isSelected && "bg-brand-700 text-white shadow-sm hover:bg-brand-800",
                    outOfRange && "cursor-not-allowed text-slate-200 hover:bg-transparent")}
                >
                  {faDigits(jalali.jd)}
                </button>
              );
            })}
          </div>

          {withTime && (
            <div className="mt-2 rounded-lg bg-slate-50 p-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-[10px] font-bold text-slate-600"><Clock size={11} />ساعت (به‌وقت سازمان)</span>
                <span className="font-num text-[11px] font-extrabold text-slate-800">{faDigits(timePart || "۰۹:۰۰")}</span>
              </div>
              <input
                type="range" min={7} max={20} step={1} aria-label="ساعت کاری"
                value={Number(timePart.slice(0, 2) || 9)}
                onChange={event => valid && onChange(`${dateKey}T${pad(Number(event.target.value))}:${timePart.slice(3, 5) || "00"}`)}
                className="mt-1 w-full accent-brand-700"
              />
              <div className="mt-1 flex flex-wrap gap-1">
                {["08:00", "09:00", "10:00", "11:00", "14:00", "16:00", "18:00"].map(slot => (
                  <button key={slot} type="button" aria-pressed={timePart === slot}
                    onClick={() => { if (valid) onChange(`${dateKey}T${slot}`); else onChange(`${today}T${slot}`); }}
                    className={cn("rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold font-num",
                      timePart === slot ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100")}>
                    {faDigits(slot)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {presets && (
            <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
              {JALALI_PRESETS.map(preset => (
                <button key={preset.key} type="button"
                  onClick={() => { const key = preset.from(); setView(toJalali(key)); emit(key); if (!withTime) close(); }}
                  className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600 hover:bg-brand-50 hover:text-brand-800">
                  {preset.label}
                </button>
              ))}
              <button type="button" onClick={() => { setView(toJalali(today)); emit(today); if (!withTime) close(); }}
                className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700 hover:bg-slate-200">
                امروز
              </button>
            </div>
          )}

          <div className="mt-2 border-t border-slate-100 pt-2">
            <label className="block text-[9.5px] font-bold text-slate-500" htmlFor={`${inputId}-typed`}>ورود دستی تاریخ شمسی</label>
            <div className="mt-1 flex items-center gap-1">
              <input
                id={`${inputId}-typed`}
                type="text"
                dir="ltr"
                inputMode="numeric"
                placeholder="۱۴۰۵/۰۹/۱۳"
                value={typedValue}
                onFocus={() => { setEditing(true); setTyped(valid ? `${selectedJalali!.jy}/${pad(selectedJalali!.jm)}/${pad(selectedJalali!.jd)}` : ""); }}
                onChange={event => { setEditing(true); setTyped(event.target.value); }}
                onBlur={commitTyped}
                onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); commitTyped(); if (!withTime) close(); } }}
                className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-center text-[11px] font-bold text-slate-700 outline-none focus:border-brand-400 font-num"
              />
              <button type="button" onClick={() => { commitTyped(); if (!withTime) close(); }}
                className="h-8 shrink-0 rounded-lg bg-brand-700 px-2 text-[10px] font-bold text-white hover:bg-brand-800">
                ثبت
              </button>
            </div>
            {valid && <p className="mt-1 text-[9.5px] text-slate-400">{jalaliRelativeLabel(dateKey, today)} · {formatJalaliDate(dateKey, { weekday: true })}</p>}
          </div>

          <p className="mt-1.5 text-center text-[9px] text-slate-400">تقویم شمسی · هفته از شنبه · ارزش ذخیره‌شده در داده میلادی است</p>
          {withTime && (
            <button type="button" onClick={() => close()} className="mt-1 h-8 w-full rounded-lg bg-brand-700 text-[10px] font-bold text-white hover:bg-brand-800">
              تأیید
            </button>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Month navigation for Jalali calendars (used by pages that need a month switcher). */
export function JalaliMonthNav({ jy, jm, onChange, label }: { jy: number; jm: number; onChange: (next: { jy: number; jm: number }) => void; label?: string }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="ماه قبل" onClick={() => onChange(addJalaliMonths(jy, jm, -1))}
        className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><ChevronRight size={14} /></button>
      <span className="min-w-[6.5rem] text-center text-[11px] font-extrabold text-slate-700">{label ?? `${JALALI_MONTHS[jm - 1]} ${faDigits(jy)}`}</span>
      <button type="button" aria-label="ماه بعد" onClick={() => onChange(addJalaliMonths(jy, jm, 1))}
        className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><ChevronLeft size={14} /></button>
    </div>
  );
}
