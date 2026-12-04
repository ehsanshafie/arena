"use client";
// Shared affordances for configurable access: page guard + read-only banner + inline hint.
import { useEffect } from "react";
import { Eye, Lock, ShieldAlert } from "lucide-react";
import { useAccess, useAccessGuard } from "@/lib/use-access";
import { ACCESS_FEATURE_MAP, ACCESS_MODULES, type AccessLevel } from "@/lib/access-control";
import { cn } from "@/lib/format";

const MODULE_OF: Record<string, string> = Object.fromEntries(
  ACCESS_MODULES.flatMap(m => m.features.map(f => [f.key, m.label])),
);

/**
 * Blocks the current route when Settings → سطح دسترسی‌ها sets it to «بدون دسترسی».
 * Renders nothing itself; the shell keeps showing a short loading state meanwhile.
 */
export function AccessGuard() {
  const { allowed, redirect } = useAccessGuard();
  useEffect(() => { if (!allowed) redirect(); }, [allowed, redirect]);
  return null;
}

/** Explains that the area is visible but frozen (level = «فقط نمایش»). */
export function ReadOnlyNotice({ feature, className }: { feature?: string | null; className?: string }) {
  const { level, screen } = useAccess();
  const target = feature ?? screen.feature;
  if (!target) return null;
  const current = feature ? level(feature) : screen.level;
  if (current !== "view") return null;
  const meta = ACCESS_FEATURE_MAP[target];
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-6 text-amber-900", className)}>
      <Eye size={14} className="mt-1 shrink-0" />
      <span>
        <b className="font-extrabold">دسترسی فقط نمایش.</b>{" "}
        {meta ? `«${meta.label}»` : "این بخش"} توسط مدیر سامانه برای نقش شما فقط‌خواندنی تنظیم شده است
        {MODULE_OF[target] ? ` (زیرمجموعهٔ ${MODULE_OF[target]})` : ""}؛ دکمه‌های ثبت و ویرایش غیرفعال شده و درخواست‌های تغییر در سرور رد می‌شوند.
      </span>
    </div>
  );
}

/** Compact inline lock used next to disabled actions. */
export function LockedHint({ level, text = "برای این عملیات دسترسی ویرایش لازم است" }: { level: AccessLevel; text?: string }) {
  if (level !== "none") return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
      <Lock size={11} />{text}
    </span>
  );
}

/** Shown when a user reaches a hidden section through a stale link. */
export function NoAccessPanel({ title }: { title?: string }) {
  return (
    <div className="grid min-h-[40vh] place-items-center">
      <div className="max-w-md rounded-xl2 border border-slate-200 bg-white p-8 text-center shadow-card">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><ShieldAlert size={22} /></div>
        <h2 className="mt-3 text-sm font-extrabold text-slate-800">{title ?? "دسترسی به این بخش بسته است"}</h2>
        <p className="mt-1.5 text-[11px] leading-6 text-slate-500">
          مدیر سامانه در «تنظیمات ← سطح دسترسی‌ها» این بخش را برای نقش شما بدون دسترسی کرده است. در صورت نیاز، با سرپرست خود تماس بگیرید.
        </p>
      </div>
    </div>
  );
}
