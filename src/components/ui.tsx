"use client";
// Cheraghestan design system — single import surface for reusable UI primitives.
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Loader2, X, CheckCircle2, AlertCircle, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/format";

/* ─── Button ─── */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export function Button({ variant = "primary", size = "md", className, children, ...rest }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  const variants: Record<BtnVariant, string> = {
    primary: "bg-brand-700 text-white hover:bg-brand-800 shadow-sm",
    secondary: "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 shadow-sm",
    ghost: "text-slate-600 hover:bg-slate-100",
    danger: "bg-rose-600 text-white hover:bg-rose-700 shadow-sm",
    success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm",
  };
  const sizes = { sm: "h-8 px-3 text-xs gap-1.5", md: "h-9 px-4 text-sm gap-2", lg: "h-11 px-5 text-sm gap-2" };
  return (
    <button
      className={cn("inline-flex min-h-11 items-center justify-center rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap sm:min-h-0", variants[variant], sizes[size], className)}
      {...rest}>{children}</button>
  );
}

/* ─── Badge ─── */
export function Badge({ tone = "slate", className, children, title }: { tone?: "green" | "rose" | "amber" | "sky" | "slate" | "violet" | "emerald"; className?: string; children: React.ReactNode; title?: string }) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    sky: "bg-sky-50 text-sky-700 border-sky-200",
    slate: "bg-slate-100 text-slate-600 border-slate-200",
    violet: "bg-violet-50 text-violet-700 border-violet-200",
  };
  return <span title={title} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", tones[tone], className)}>{children}</span>;
}

/* ─── Card ─── */
export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-xl2 border border-slate-200/80 bg-white shadow-card", className)}>{children}</div>;
}
export function CardHeader({ title, subtitle, action, icon: Icon }: { title: string; subtitle?: string; action?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
      <div className="flex items-center gap-2.5 min-w-0">
        {Icon && <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon size={16} /></div>}
        <div className="min-w-0">
          <h3 className="text-[13px] font-bold text-slate-800 truncate">{title}</h3>
          {subtitle && <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ─── Form primitives ─── */
export const Label = ({ children }: { children: React.ReactNode }) =>
  <label className="mb-1 block text-[11px] font-bold text-slate-600">{children}</label>;

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn("h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-[13px] placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none sm:h-9", className)} {...rest} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn("min-h-[70px] w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-[13px] placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none", className)} {...rest} />;
});

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn("h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2 text-[13px] focus:border-brand-500 focus:bg-white focus:outline-none sm:h-9", className)} {...rest}>
      {children}
    </select>
  );
});

/* ─── Modal ─── */
export function Modal({ open, onClose, title, children, footer, size = "md" }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl";
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    if (open) window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative z-10 w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-pop", widths[size])}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-3.5 backdrop-blur rounded-t-2xl">
          <h3 className="text-sm font-extrabold text-slate-800">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="بستن"><X size={18} /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-slate-100 bg-white/95 px-5 py-3 backdrop-blur rounded-b-2xl">{footer}</div>}
      </div>
    </div>
  );
}

/* ─── Tabs ─── */
export function Tabs({ tabs, active, onChange }: { tabs: Array<{ key: string; label: string; count?: number }>; active: string; onChange: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-slate-200">
      {tabs.map(t => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={cn("relative px-3.5 py-2 text-[12px] font-bold transition-colors rounded-t-lg",
            active === t.key ? "text-brand-800" : "text-slate-500 hover:text-slate-700")}>
          {t.label}{typeof t.count === "number" && <span className="mr-1.5 rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">{t.count}</span>}
          {active === t.key && <span className="absolute bottom-[-1px] right-0 left-0 h-[2.5px] rounded-full bg-brand-600" />}
        </button>
      ))}
    </div>
  );
}

/* ─── Kpi Card ─── */
export function KpiCard({ label, value, icon: Icon, tone = "brand", hint, onClick }: {
  label: string; value: React.ReactNode; icon: LucideIcon; tone?: "brand" | "sky" | "amber" | "rose" | "emerald" | "slate" | "violet";
  hint?: string; onClick?: () => void;
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-700", sky: "bg-sky-50 text-sky-700", amber: "bg-amber-50 text-amber-700",
    rose: "bg-rose-50 text-rose-700", emerald: "bg-emerald-50 text-emerald-700", slate: "bg-slate-100 text-slate-600", violet: "bg-violet-50 text-violet-700",
  };
  const Comp = onClick ? "button" : "div";
  return (
    <Comp onClick={onClick} className={cn("group rounded-xl2 border border-slate-200/80 bg-white p-3.5 text-right shadow-card transition-all", onClick && "card-hover cursor-pointer")}>
      <div className="flex items-center justify-between gap-2">
        <div className={cn("grid h-9 w-9 place-items-center rounded-lg", tones[tone])}><Icon size={17} /></div>
        {hint && <span className="text-[10px] text-slate-400">{hint}</span>}
      </div>
      <div className="mt-2 text-lg font-extrabold leading-6 text-slate-800 font-num">{value}</div>
      <div className="mt-0.5 text-[11px] font-semibold text-slate-500 group-hover:text-brand-700">{label}</div>
    </Comp>
  );
}

/* ─── States ─── */
export function EmptyState({ title, description, icon: Icon }: { title: string; description?: string; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {Icon && <div className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400"><Icon size={22} /></div>}
      <p className="text-[13px] font-bold text-slate-600">{title}</p>
      {description && <p className="max-w-sm text-[11px] leading-5 text-slate-400">{description}</p>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-12 text-slate-400 text-[12px]"><Loader2 className="animate-spin" size={18} />{label ?? "در حال بارگذاری..."}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4 w-full", className)} />;
}

export function DemoBadge({ className }: { className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-800", className)}>DEMO</span>;
}

/* ─── Toast ─── */
type Toast = { id: number; message: string; tone: "success" | "error" | "info" };
const ToastCtx = createContext<(message: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4200);
  }, []);
  const icons = { success: CheckCircle2, error: AlertCircle, info: Info };
  const colors = { success: "text-emerald-600 border-emerald-200", error: "text-rose-600 border-rose-200", info: "text-sky-600 border-sky-200" };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-4 z-[100] flex w-80 flex-col gap-2">
        {toasts.map(t => {
          const Icon = icons[t.tone];
          return (
            <div key={t.id} className={cn("toast-in pointer-events-auto flex items-start gap-2 rounded-xl border bg-white p-3 text-[12px] font-semibold text-slate-700 shadow-pop", colors[t.tone])}>
              <Icon size={16} className="mt-0.5 shrink-0" />
              <span className="leading-5">{t.message}</span>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

/* ─── Avatar with initials ─── */
export function Avatar({ name, initials, color, size = 36 }: { name: string; initials: string; color: string; size?: number }) {
  return (
    <div className="grid shrink-0 select-none place-items-center rounded-full font-bold text-white" style={{ width: size, height: size, background: color, fontSize: size * 0.36 }} title={name} aria-label={name}>
      {initials}
    </div>
  );
}
