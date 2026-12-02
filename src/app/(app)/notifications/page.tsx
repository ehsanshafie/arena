"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell, CheckCheck, Radio, UserX, MapPinOff, Route as RouteIcon, Clock3, CalendarX2, ShoppingCart,
  UserPlus, ListTodo, CalendarClock, ShieldAlert, PackageCheck, Hourglass, UserRoundX, TriangleAlert, type LucideIcon,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Card, CardHeader, Badge, Button, DemoBadge, useToast, Spinner, EmptyState } from "@/components/ui";
import { cn, formatJalali, toFaDigits } from "@/lib/format";
import type { AppNotification, NotificationCategory } from "@/lib/types";

const CATEGORY_META: Record<NotificationCategory, { label: string; icon: LucideIcon; tone: string }> = {
  visitor_offline: { label: "قطعی ویزیتور", icon: UserX, tone: "bg-rose-50 text-rose-600" },
  gps_unavailable: { label: "عدم دسترسی GPS", icon: MapPinOff, tone: "bg-rose-50 text-rose-600" },
  route_deviation: { label: "انحراف از مسیر", icon: RouteIcon, tone: "bg-amber-50 text-amber-600" },
  late_arrival: { label: "تأخیر ورود", icon: Clock3, tone: "bg-amber-50 text-amber-600" },
  missed_visit: { label: "ویزیت از دست رفته", icon: CalendarX2, tone: "bg-amber-50 text-amber-600" },
  credit_exceeded: { label: "عبور از سقف اعتبار", icon: TriangleAlert, tone: "bg-rose-50 text-rose-600" },
  new_order: { label: "سفارش جدید", icon: ShoppingCart, tone: "bg-emerald-50 text-emerald-600" },
  order_approval: { label: "نیازمند تأیید", icon: PackageCheck, tone: "bg-violet-50 text-violet-600" },
  new_customer: { label: "مشتری جدید", icon: UserPlus, tone: "bg-sky-50 text-sky-600" },
  task_overdue: { label: "وظیفه معوق", icon: ListTodo, tone: "bg-orange-50 text-orange-600" },
  attendance_issue: { label: "حضور و غیاب", icon: CalendarClock, tone: "bg-slate-100 text-slate-500" },
  territory_violation: { label: "تخطی از قلمرو", icon: ShieldAlert, tone: "bg-rose-50 text-rose-600" },
  long_stop: { label: "توقف طولانی", icon: Hourglass, tone: "bg-amber-50 text-amber-600" },
  customer_inactive: { label: "مشتری بدون خرید", icon: UserRoundX, tone: "bg-orange-50 text-orange-600" },
};

const PRIORITY_BADGE = { high: { label: "بحرانی", tone: "rose" as const }, medium: { label: "متوسط", tone: "amber" as const }, low: { label: "عادی", tone: "sky" as const } };

export default function NotificationsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [category, setCategory] = useState<string>("");
  const [priority, setPriority] = useState<string>("");
  const [unreadOnly, setUnreadOnly] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["notifications-all", category, priority, unreadOnly],
    queryFn: () => api.get<{ items: AppNotification[]; unreadCount: number }>("/notifications", {
      per_page: 50,
      category: category || undefined,
      priority: priority || undefined,
      unread: unreadOnly ? "1" : undefined,
    }).then(r => r.data),
  });

  const markAll = useMutation({
    mutationFn: () => api.post("/notifications", { action: "mark_all_read" }),
    onSuccess: () => { toast("همه اعلان‌ها خوانده شد", "success"); qc.invalidateQueries({ queryKey: ["notifications-all"] }); qc.invalidateQueries({ queryKey: ["notifications-topbar"] }); },
  });
  const markOne = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => api.patch(`/notifications/${id}`, { read }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["notifications-all"] }); qc.invalidateQueries({ queryKey: ["notifications-topbar"] }); },
  });

  const items = data?.items ?? [];
  const unread = data?.unreadCount ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Bell size={20} className="text-brand-700" />مرکز اعلان‌ها</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{unread > 0 ? <><b className="text-rose-600 font-num">{toFaDigits(unread)}</b> اعلان خوانده‌نشده</> : "همه اعلان‌ها خوانده شده‌اند"} · <DemoBadge className="mr-1" /></p>
        </div>
        <Button variant="secondary" onClick={() => markAll.mutate()} disabled={unread === 0 || markAll.isPending}><CheckCheck size={15} />همه را خوانده‌ام</Button>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => { setCategory(""); }} className={cn("rounded-full border px-3 py-1.5 text-[10px] font-bold", !category ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500 hover:border-brand-400")}>همه رویدادها</button>
          {Object.entries(CATEGORY_META).map(([key, meta]) => (
            <button key={key} onClick={() => setCategory(category === key ? "" : key)}
              className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[10px] font-bold transition-colors", category === key ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500 hover:border-brand-400")}>
              <meta.icon size={11} />{meta.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          {(["", "high", "medium", "low"] as const).map(p => (
            <button key={p || "all"} onClick={() => setPriority(p)} className={cn("rounded-full border px-3 py-1 text-[10px] font-bold", priority === p ? "border-slate-700 bg-slate-800 text-white" : "border-slate-200 text-slate-500")}>
              {p === "" ? "همه اولویت‌ها" : PRIORITY_BADGE[p].label}
            </button>
          ))}
          <label className="mr-auto flex cursor-pointer items-center gap-2 text-[11px] font-bold text-slate-600">
            <input type="checkbox" className="accent-[#276e54]" checked={unreadOnly} onChange={e => setUnreadOnly(e.target.checked)} />
            فقط خوانده‌نشده‌ها
          </label>
        </div>
      </Card>

      {/* List */}
      {isLoading ? <Spinner label="در حال بارگذاری اعلان‌ها…" /> : (
        <div className="space-y-2">
          {items.map(n => {
            const meta = CATEGORY_META[n.category];
            const prio = PRIORITY_BADGE[n.priority];
            return (
              <div key={n.id} className={cn("flex items-start gap-3 rounded-2xl border p-3 transition-colors", n.read ? "border-slate-100 bg-white/60" : "border-slate-200 bg-white shadow-card")}>
                <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", meta?.tone)}>{meta ? <meta.icon size={18} /> : <Radio size={18} />}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11.5px] font-extrabold text-slate-800">{n.title}</p>
                    <Badge tone={prio.tone}>{prio.label}</Badge>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-brand-600" aria-label="خوانده‌نشده" />}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-600">{n.body}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-3 text-[9px] text-slate-400">
                    <span className="font-num">{formatJalali(n.createdAt, true)}</span>
                    {n.entityType === "order" && <Link href="/orders?status=pending_approval" className="font-bold text-brand-700 hover:underline">مشاهده سفارش مرتبط ←</Link>}
                    {n.entityType === "visitor" && <Link href="/visitors" className="font-bold text-brand-700 hover:underline">مشاهده ویزیتور ←</Link>}
                    {n.entityType === "customer" && <Link href="/customers" className="font-bold text-brand-700 hover:underline">مشاهده مشتری ←</Link>}
                  </p>
                </div>
                <button onClick={() => markOne.mutate({ id: n.id, read: !n.read })}
                  className="shrink-0 rounded-lg border border-slate-100 px-2 py-1.5 text-[9px] font-bold text-slate-500 hover:border-brand-300 hover:text-brand-700">
                  {n.read ? "خوانده‌نشده کن" : "خوانده شد"}
                </button>
              </div>
            );
          })}
          {!items.length && <EmptyState title="اعلانی یافت نشد" description="با فیلترهای انتخابی، اعلانی ثبت نشده است." icon={Bell} />}
        </div>
      )}
    </div>
  );
}
