"use client";
// ─── Business-time input (Jalali-friendly) ───────────────────────────────────
// Native <input type="time"> renders a 12/24-hour clock in the browser locale, shows
// Latin digits and leaks AM/PM in some locales. This keeps the same `HH:mm` value
// contract but shows Persian digits and enforces the 24-hour business clock.
import { useId, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/format";
import { faDigits, parseFaDigits } from "@/lib/jalali";

const pad = (value: number) => String(value).padStart(2, "0");

export function BusinessTimeInput({
  value, onChange, label, hint, error, disabled, min = "06:00", max = "23:00", id, className,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  id?: string;
  className?: string;
}) {
  const auto = useId();
  const inputId = id ?? `time-${auto.replace(/[:]/g, "")}`;
  const [hour, minute] = value.split(":");
  // Local draft so a half-typed time ("11:3") is never rewritten by the parent value.
  const [draft, setDraft] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) { setLastValue(value); setDraft(value); }

  const commit = (nextHour: number, nextMinute: number) => {
    const next = `${pad(Math.min(23, Math.max(0, nextHour)))}:${pad(Math.min(59, Math.max(0, nextMinute)))}`;
    if (next < min || next > max) return;
    setDraft(next);
    onChange(next);
  };

  return (
    <div className={className}>
      {label && <label htmlFor={inputId} className="mb-1 block text-xs font-bold text-slate-700">{label}</label>}
      <div className={cn("flex min-h-11 items-center gap-1 rounded-lg border bg-white px-2",
        error ? "border-rose-300" : "border-slate-200 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100",
        disabled && "opacity-60")}>
        <Clock size={13} className="shrink-0 text-brand-600" />
        <input
          id={inputId}
          type="text"
          dir="ltr"
          inputMode="numeric"
          disabled={disabled}
          aria-label={label ? `${label} (ساعت ۲۴ ساعته)` : "ساعت ۲۴ ساعته"}
          value={draft ? faDigits(draft) : ""}
          placeholder="۰۹:۰۰"
          onChange={event => {
            const digits = parseFaDigits(event.target.value).replace(/[^\d:]/g, "").slice(0, 5);
            setDraft(digits);
            if (digits.length >= 4) {
              const [h, m] = digits.replace(":", "").padEnd(4, "0").match(/(\d{2})(\d{2})/)!.slice(1);
              commit(Number(h), Number(m));
            }
          }}
          onBlur={() => setDraft(value)}
          className="h-9 min-w-0 flex-1 bg-transparent text-center text-xs font-bold text-slate-700 outline-none font-num"
        />
        <div className="flex shrink-0 flex-col">
          <button type="button" tabIndex={-1} disabled={disabled} aria-label="یک ساعت بعد"
            onClick={() => commit(Number(hour || 9) + 1, Number(minute || 0))}
            className="h-4 text-[8px] leading-none text-slate-400 hover:text-brand-700">▲</button>
          <button type="button" tabIndex={-1} disabled={disabled} aria-label="یک ساعت قبل"
            onClick={() => commit(Number(hour || 9) - 1, Number(minute || 0))}
            className="h-4 text-[8px] leading-none text-slate-400 hover:text-brand-700">▼</button>
        </div>
      </div>
      {hint && !error && <p className="mt-1 text-[10px] text-slate-400">{hint}</p>}
      {error && <p className="mt-1 text-[10px] font-bold text-rose-600">{error}</p>}
      <div className="mt-1 flex flex-wrap gap-1">
        {["08:00", "09:00", "10:00", "12:00", "14:00", "16:00", "18:00"].map(slot => (
          <button key={slot} type="button" disabled={disabled} aria-pressed={value === slot}
            onClick={() => { setDraft(slot); onChange(slot); }}
            className={cn("rounded-md border px-1.5 py-0.5 text-[9px] font-bold font-num",
              value === slot ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
            {faDigits(slot)}
          </button>
        ))}
      </div>
    </div>
  );
}
