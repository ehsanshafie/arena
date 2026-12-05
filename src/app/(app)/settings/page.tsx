"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Settings, Building2, UserRound, Users, CalendarClock, MapPin, BellRing, Globe, Database, Plug2, Save, ShieldCheck, RotateCcw, TriangleAlert, Check, Layers, Siren, ClipboardList, CloudUpload, Tags, Fingerprint } from "lucide-react";
import { FieldBuilder } from "@/components/settings/FieldBuilder";
import { RulesManager } from "@/components/settings/RulesManager";
import { CatalogManager } from "@/components/settings/CatalogManager";
import { VisitFormBuilder } from "@/components/settings/VisitFormBuilder";
import { SyncCenter } from "@/components/settings/SyncCenter";
import { AttendanceSettingsPanel } from "@/components/settings/AttendanceSettingsPanel";
import { api } from "@/infrastructure/api/client";
import { Button, Card, CardHeader, Badge, Input, Label, useToast, DemoBadge } from "@/components/ui";
import { cn } from "@/lib/format";
import { PERMISSION_MATRIX, type Permission } from "@/lib/permissions";
import { ROLE_LABELS, type Role, type User } from "@/lib/types";
import { useAuth } from "@/lib/store/auth";
import { can } from "@/lib/permissions";
import { useAccess } from "@/lib/use-access";
import { AccessLevelsManager } from "@/components/settings/AccessLevelsManager";
import { NoAccessPanel, ReadOnlyNotice } from "@/components/access/AccessGuard";
import { PanelBoundary } from "@/components/settings/PanelBoundary";
import type { AccessLevel } from "@/lib/access-control";

const SECTIONS = [
  { key: "users", label: "سطوح دسترسی", icon: Users, feature: "settings_access", group: "امنیت و دسترسی" },
  { key: "company", label: "اطلاعات شرکت", icon: Building2, feature: "settings", group: "سازمان" },
  { key: "schedule", label: "برنامه کاری ویزیتورها", icon: CalendarClock, feature: "settings", group: "سازمان" },
  { key: "profile", label: "پروفایل کاربری", icon: UserRound, feature: "settings", group: "سازمان" },
  { key: "custom-fields", label: "فیلدهای سفارشی مشتری", icon: Layers, feature: "settings_fields", group: "سفارشی‌سازی" },
  { key: "catalog", label: "کاتالوگ بازار (برند و کالا)", icon: Tags, feature: "settings_fields", group: "سفارشی‌سازی" },
  { key: "rules", label: "قواعد و هشدارها", icon: Siren, feature: "settings_rules", group: "سفارشی‌سازی" },
  { key: "visit-forms", label: "فرم گزارش ویزیت", icon: ClipboardList, feature: "settings_forms", group: "سفارشی‌سازی" },
  { key: "visits", label: "تنظیمات بازدید و GPS", icon: MapPin, feature: "settings", group: "عملیات میدانی" },
  { key: "attendance", label: "حضور و غیاب و مکان‌های ثبت", icon: Fingerprint, feature: "settings", group: "عملیات میدانی" },
  { key: "notifications", label: "ترجیحات اعلان‌ها", icon: BellRing, feature: "settings", group: "عملیات میدانی" },
  { key: "map", label: "تنظیمات نقشه", icon: Globe, feature: "settings", group: "عملیات میدانی" },
  { key: "sync", label: "مرکز همگام‌سازی", icon: CloudUpload, feature: "settings_sync", group: "زیرساخت" },
  { key: "demo", label: "حالت نمایشی و داده‌ها", icon: Database, feature: "settings", group: "زیرساخت" },
  { key: "api", label: "اتصال API و Laravel", icon: Plug2, feature: "settings", group: "زیرساخت" },
] as const;

type SectionKey = typeof SECTIONS[number]["key"];

/** `?section=` of the current URL, validated against the known blocks. */
function readSectionFromLocation(): SectionKey | null {
  if (typeof window === "undefined") return null;
  const requested = new URLSearchParams(window.location.search).get("section");
  return SECTIONS.some(s => s.key === requested) ? requested as SectionKey : null;
}

/** A switch row. Declared at module scope so React keeps its identity across renders. */
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2.5 transition-colors hover:border-brand-200">
      <span className="text-[11.5px] font-semibold text-slate-600">{label}</span>
      <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-brand-600" : "bg-slate-200")}>
        <span className={cn("absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all", checked ? "right-6" : "right-1")} />
      </button>
    </label>
  );
}

// Local (per-browser) settings preferences. They are read lazily on first render — an
// effect would cause an extra render on mount and is flagged by the compiler.
const readLocal = (key: string): string | null => {
  try { return window.localStorage.getItem(`cheraghestan:${key}`); } catch { return null; }
};
const writeLocal = (key: string, value: string) => {
  try { window.localStorage.setItem(`cheraghestan:${key}`, value); } catch { /* storage disabled */ }
};
const useLocalSetting = (key: string, initial: string) => {
  const [value, setValue] = useState(() => readLocal(key) ?? initial);
  const save = (v: string) => { setValue(v); writeLocal(key, v); };
  return [value, save] as const;
};
const useLocalToggle = (key: string, initial: boolean) => {
  const [value, setValue] = useState(() => {
    const stored = readLocal(key);
    return stored == null ? initial : stored === "1";
  });
  const save = (v: boolean) => { setValue(v); writeLocal(key, v ? "1" : "0"); };
  return [value, save] as const;
};

const PERMISSION_LABEL: Partial<Record<Permission, string>> = {
  "dashboard.view": "مشاهده داشبورد", "map.view": "نقشه عملیات", "visitors.view": "مشاهده ویزیتورها", "visitors.manage": "مدیریت ویزیتورها",
  "customers.view": "مشاهده مشتریان", "customers.manage": "مدیریت مشتریان", "visits.view": "مشاهده ویزیت‌ها", "visits.manage": "مدیریت ویزیت‌ها",
  "orders.view": "مشاهده سفارشات", "orders.create": "ثبت سفارش", "orders.approve": "تأیید / رد سفارش", "orders.fulfill": "آماده‌سازی و تحویل سفارش", "routes.view": "مشاهده مسیرها", "routes.manage": "مدیریت و بهینه‌سازی مسیر",
  "territories.view": "مشاهده قلمروها", "territories.manage": "مدیریت قلمروها", "attendance.view": "مشاهده حضور و غیاب", "attendance.manage": "مدیریت حضور و غیاب",
  "tasks.view": "مشاهده وظایف", "tasks.manage": "مدیریت وظایف", "reports.view": "گزارش‌ها و تحلیل", "notifications.view": "مرکز اعلان‌ها",
  "settings.view": "مشاهده تنظیمات", "settings.manage": "مدیریت تنظیمات", "demo.reset": "بازنشانی داده دمو",
};

export default function SettingsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const access = useAccess();
  // Deep link: /settings?section=attendance opens that block directly (the sidebar entry
  // for «حضور و غیاب و مکان‌های ثبت» and the report page both link here). The section lives
  // in the URL so a shell remount (the sidebar links to /settings) doesn't reset it.
  // The URL is the source of truth for the open block, so a deep link from the sidebar
  // («مکان شرکت و شیفت‌ها») or the attendance report lands on the right card — and switching
  // blocks stays shareable.
  //
  // `useSearchParams()` must NOT be called in render here: this page is reachable through the
  // client shell, and a *client-side* query change (e.g. /attendance → /settings?section=…)
  // triggered Next 16's "useSearchParams should be wrapped in a suspense boundary", which the
  // route-level error.tsx turned into «بارگذاری این صفحه ممکن نشد». Reading location.search in
  // an effect avoids both the CSR bailout and the stale-state bug.
  const router = useRouter();
  const [section, setSectionState] = useState<SectionKey>(() => readSectionFromLocation() ?? "company");
  const search = typeof window === "undefined" ? "" : window.location.search;
  useEffect(() => {
    // Deferred by a tick: setting state synchronously inside an effect triggers the
    // set-state-in-effect lint rule and a cascading render on every mount.
    const sync = () => {
      const requested = readSectionFromLocation();
      if (requested) setSectionState(current => (current === requested ? current : requested));
    };
    const timer = window.setTimeout(sync, 0);
    return () => window.clearTimeout(timer);
  }, [search]);

  const setSection = (next: SectionKey) => {
    setSectionState(next);
    // the router keeps the App Router aware of the URL (so the sidebar highlight and
    // back/forward keep working) without remounting the shell.
    router.replace(`/settings?section=${next}`, { scroll: false });
  };
  const [showMatrix, setShowMatrix] = useState(false);

  const visibleSections = SECTIONS.filter(s => access.canView(s.feature));
  const activeSection = visibleSections.find(s => s.key === section) ?? visibleSections[0];
  const sectionLevel: AccessLevel = activeSection ? access.level(activeSection.feature) : "none";
  const readOnly = sectionLevel === "view";

  // Company
  const [companyName, setCompanyName] = useLocalSetting("company.name", "شرکت پخش لوازم الکتریکی چراغستان");
  const [companyAddress, setCompanyAddress] = useLocalSetting("company.address", "اصفهان، خیابان جی، مجتمع تجاری الکتریک، طبقه همکف");
  const [companyPhone, setCompanyPhone] = useLocalSetting("company.phone", "03134567890");
  const [companyEconomicCode, setCompanyEconomicCode] = useLocalSetting("company.economicCode", "411023456789");

  // Visit/GPS settings
  const [checkInRadius, setCheckInRadius] = useLocalSetting("visit.checkinRadius", "150");
  const [autoCheckout, setAutoCheckout] = useLocalToggle("visit.autoCheckout", true);
  const [gpsInterval, setGpsInterval] = useLocalSetting("gps.intervalSeconds", "30");
  const [gpsAccuracy, setGpsAccuracy] = useLocalSetting("gps.maxAccuracyMeters", "50");
  const [offlineAlert, setOfflineAlert] = useLocalSetting("gps.offlineAlertMinutes", "15");

  // Notification prefs
  const [notifOffline, setNotifOffline] = useLocalToggle("notif.offline", true);
  const [notifOrderApproval, setNotifOrderApproval] = useLocalToggle("notif.orderApproval", true);
  const [notifRouteDeviation, setNotifRouteDeviation] = useLocalToggle("notif.routeDeviation", true);
  const [notifMissedVisit, setNotifMissedVisit] = useLocalToggle("notif.missedVisit", true);
  const [notifTaskOverdue, setNotifTaskOverdue] = useLocalToggle("notif.taskOverdue", false);

  // Map settings
  const [defaultZoom, setDefaultZoom] = useLocalSetting("map.defaultZoom", "12");
  const [showCustomers, setShowCustomers] = useLocalToggle("map.showCustomers", true);
  const [showTerritories, setShowTerritories] = useLocalToggle("map.showTerritories", true);

  const [resetting, setResetting] = useState(false);
  const resetDemo = async () => {
    setResetting(true);
    try {
      await api.post("/demo/reset");
      toast("داده نمایشی بازنشانی شد. صفحه مجدداً بارگذاری می‌شود…", "success");
      window.setTimeout(() => window.location.reload(), 900);
    } catch {
      toast("بازنشانی با خطا مواجه شد", "error");
      setResetting(false);
    }
  };

  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-all"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data), enabled: section === "schedule" });
  const targetMutation = useMutation({
    mutationFn: ({ id, dailyTarget }: { id: string; dailyTarget: number }) => api.patch(`/visitors/${id}`, { dailyTarget }),
    onSuccess: () => { toast("تارگت روزانه ذخیره شد", "success"); qc.invalidateQueries({ queryKey: ["visitors-all"] }); },
  });

  const canReset = can(user?.role, "demo.reset");
  // Per-visitor editable daily targets; `overrides` only holds rows the user actually changed.
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const targets = useMemo<Record<string, number>>(
    () => Object.fromEntries(visitors.map(v => [v.id, overrides[v.id] ?? v.dailyTarget])),
    [visitors, overrides],
  );


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Settings size={20} className="text-brand-700" />تنظیمات سامانه</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">پیکربندی شرکت، کاربران، سطح دسترسی نقش‌ها، رهگیری و اتصال API</p>
        </div>
        <DemoBadge />
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        {/* Section nav */}
        <Card className="h-max p-2 lg:col-span-1">
          <nav className="flex flex-col gap-0.5" aria-label="بخش‌های تنظیمات">
            {visibleSections.map((s, i) => {
              const showGroup = i === 0 || visibleSections[i - 1].group !== s.group;
              const level = access.level(s.feature);
              const active = activeSection?.key === s.key;
              return (
                <div key={s.key}>
                  {showGroup && <div className="px-2 pb-1 pt-2 text-[8.5px] font-extrabold uppercase tracking-widest text-slate-400">{s.group}</div>}
                  <button onClick={() => setSection(s.key)}
                    className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-right text-[12px] font-bold transition-colors",
                      active ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-50")}>
                    <s.icon size={16} className={active ? "text-amber-300" : "text-slate-400"} />
                    <span className="flex-1 truncate">{s.label}</span>
                    {level === "view" && (
                      <span title="فقط نمایش" className={cn("rounded px-1 py-0.5 text-[8px] font-extrabold", active ? "bg-white/20 text-white" : "bg-sky-50 text-sky-700")}>نمایش</span>
                    )}
                  </button>
                </div>
              );
            })}
            {!visibleSections.length && <p className="px-3 py-6 text-center text-[11px] text-slate-400">دسترسی به هیچ بخشی از تنظیمات ندارید.</p>}
          </nav>
        </Card>

        {/* Section content */}
        <div className="lg:col-span-3 space-y-2.5">
          {!activeSection && <NoAccessPanel title="دسترسی تنظیمات بسته است" />}
          {activeSection && readOnly && <ReadOnlyNotice feature={activeSection.feature} />}
          {activeSection && (
            <fieldset disabled={readOnly} className="min-w-0 space-y-2.5 disabled:cursor-not-allowed">

          {activeSection?.key === "company" && (
            <Card className="p-5">
              <CardHeader title="اطلاعات شرکت" subtitle="اطلاعات روی پیش‌فاکتور و سربرگ درج می‌شود" icon={Building2} />
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><Label>نام شرکت</Label><Input value={companyName} onChange={e => setCompanyName(e.target.value)} /></div>
                <div className="sm:col-span-2"><Label>آدرس دفتر مرکزی و انبار</Label><Input value={companyAddress} onChange={e => setCompanyAddress(e.target.value)} /></div>
                <div><Label>تلفن</Label><Input dir="ltr" className="text-left font-num" value={companyPhone} onChange={e => setCompanyPhone(e.target.value)} /></div>
                <div><Label>کد اقتصادی</Label><Input dir="ltr" className="text-left font-num" value={companyEconomicCode} onChange={e => setCompanyEconomicCode(e.target.value)} /></div>
              </div>
              <Button className="mt-4" onClick={() => toast("اطلاعات شرکت ذخیره شد (محلی)", "success")}><Save size={14} />ذخیره اطلاعات</Button>
            </Card>
          )}

          {/* Each block is isolated: one broken card must not blank the whole page. */}
          {activeSection?.key === "attendance" && (
            <PanelBoundary title="حضور و غیاب و مکان‌های ثبت"><AttendanceSettingsPanel /></PanelBoundary>
          )}

          {activeSection?.key === "profile" && user && (
            <Card className="p-5">
              <CardHeader title="پروفایل کاربری" subtitle="حساب نمایشی متصل به سامانه" icon={UserRound} />
              <div className="mt-2 flex flex-wrap items-center gap-4">
                <div className="grid h-16 w-16 place-items-center rounded-2xl text-xl font-extrabold text-white" style={{ background: user.avatarColor }}>{user.initials}</div>
                <div>
                  <div className="text-[15px] font-extrabold text-slate-800">{user.name}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500"><Badge tone="amber">{ROLE_LABELS[user.role]}</Badge><span className="font-num" dir="ltr">{user.phone}</span></div>
                </div>
              </div>
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10.5px] leading-6 text-amber-800">
                <p className="flex items-center gap-1.5 font-extrabold"><TriangleAlert size={13} />حساب نمایشی</p>
                <p className="mt-1">این حساب صرفاً برای ارزیابی نسخه نمایشی است. در استقرار نهایی، ورود و مجوزها توسط بک‌اند Laravel (Sanctum + Policy) اعمال خواهد شد و نقش‌ها در توکن JWT حمل می‌شوند.</p>
              </div>
            </Card>
          )}

          {activeSection?.key === "users" && (
            <div className="space-y-2.5">
              <Card className="p-4">
                <CardHeader title="سطوح دسترسی — کنترل کامل نمایش یا ویرایش"
                  subtitle="برای سرپرست فروش و ویزیتور، هر بخش از سامانه را بین «بدون دسترسی»، «فقط نمایش» و «نمایش و ویرایش» تنظیم کنید"
                  icon={ShieldCheck} />
                <div className="mt-3"><AccessLevelsManager /></div>
              </Card>
              <Card className="p-4">
                <CardHeader title="جدول مرجع مجوزهای ثابت (فقط خواندنی)"
                  subtitle="ماتریس ثابت نقش‌ها برای مدیر عامل و مدیر عملیات — پایهٔ اعمال در بک‌اند Laravel"
                  icon={Users}
                  action={<Button size="sm" variant="secondary" onClick={() => setShowMatrix(v => !v)}>{showMatrix ? "بستن" : "نمایش جدول"}</Button>} />
                {showMatrix && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-right text-[10px]">
                      <thead><tr className="border-b border-slate-100 text-[9px] text-slate-400"><th className="px-2 py-2">مجوز</th>{(["general_manager", "sales_supervisor", "operations_manager", "visitor"] as Role[]).map(r => <th key={r} className="px-2 py-2">{ROLE_LABELS[r]}</th>)}</tr></thead>
                      <tbody>
                        {Object.entries(PERMISSION_LABEL).map(([perm, label]) => (
                          <tr key={perm} className="border-b border-slate-50">
                            <td className="px-2 py-1.5 font-semibold text-slate-600">{label}</td>
                            {(["general_manager", "sales_supervisor", "operations_manager", "visitor"] as Role[]).map(r => (
                              <td key={r} className="px-2 py-1.5">{PERMISSION_MATRIX[r].includes(perm as Permission) ? <Check size={13} className="text-emerald-600" /> : <span className="text-slate-300">—</span>}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2 text-[9px] leading-5 text-slate-400">این جدول قابلیت‌های پایهٔ هر نقش را نشان می‌دهد؛ سطح مؤثر نهایی از ترکیب «پیش‌فرض نقش + بازنویسی کاربر» در بخش بالا محاسبه می‌شود و همان مقدار در سرور اعمال می‌گردد.</p>
                  </div>
                )}
              </Card>
            </div>
          )}

          {activeSection?.key === "custom-fields" && (
            <Card className="p-5">
              <CardHeader title="فیلدهای سفارشی مشتری" subtitle="تعریف نامحدود فیلد بدون تغییر کد یا دیتابیس — مدیریت دسته‌بندی‌ها، برندها و تقاضای فروشگاه‌ها" icon={Layers} />
              <div className="mt-2"><FieldBuilder /></div>
            </Card>
          )}

          {activeSection?.key === "catalog" && (
            <Card className="p-5">
              <CardHeader title="کاتالوگ بازار" subtitle="فهرست مشترک برندها، کالاها و رده‌ها — نامحدود، بدون تکرار، ساخته‌شده از داده‌ی میدانی" icon={Tags} />
              <div className="mt-2"><CatalogManager /></div>
            </Card>
          )}

          {activeSection?.key === "rules" && (
            <Card className="p-5">
              <CardHeader title="قواعد و هشدارهای خودکار" subtitle="قانون‌گذاری بدون تغییر کد: GPS بی‌داده، توقف طولانی، ویزیت از دست‌رفته، تأیید معوق سفارش، مشتری غیرفعال و عبور از اعتبار — خروجی فقط اعلان است" icon={Siren} />
              <div className="mt-2"><RulesManager /></div>
            </Card>
          )}

          {activeSection?.key === "visit-forms" && (
            <Card className="p-5">
              <CardHeader title="فرم گزارش ویزیت" subtitle="تعریف فرم گزارش ویزیت بدون تغییر کد: سوالات، جدول کالا/رقبا، امضا و موقعیت GPS — نسخه‌بندی شده و قابل غیرفعال‌سازی" icon={ClipboardList} />
              <div className="mt-2"><VisitFormBuilder /></div>
            </Card>
          )}

          {activeSection?.key === "schedule" && (
            <Card className="p-5">
              <CardHeader title="برنامه کاری و تارگت ویزیتورها" subtitle="تارگت روزانه هر ویزیتور (تعداد ویزیت)" icon={CalendarClock} />
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-right text-[11px]">
                  <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-2 py-2">ویزیتور</th><th className="px-2 py-2">شماره</th><th className="px-2 py-2">تارگت روزانه</th><th className="px-2 py-2"></th></tr></thead>
                  <tbody>
                    {visitors.map(v => (
                      <tr key={v.id} className="border-b border-slate-50">
                        <td className="px-2 py-2 font-bold text-slate-700">{v.name}</td>
                        <td className="px-2 py-2 font-num text-slate-500" dir="ltr">{v.phone}</td>
                        <td className="px-2 py-2"><Input type="number" min={0} max={50} className="h-8 w-20 text-center font-num" value={targets[v.id] ?? v.dailyTarget} onChange={e => setOverrides(t => ({ ...t, [v.id]: Number(e.target.value) }))} /></td>
                        <td className="px-2 py-2"><Button size="sm" variant="secondary" onClick={() => targetMutation.mutate({ id: v.id, dailyTarget: targets[v.id] ?? v.dailyTarget })}>ذخیره</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[9px] text-slate-400">ساعات بالا پیش‌فرض دمو هستند، نه سیاست قطعی شرکت. شیفت‌ها، روزهای کاری و مختصات محل ثابت از تنظیمات محیطی حضور و غیاب تعیین می‌شوند و باید پیش از استقرار با مسئول سامانه تأیید شوند.</p>
            </Card>
          )}

          {activeSection?.key === "visits" && (
            <Card className="p-5 space-y-3">
              <CardHeader title="تنظیمات بازدید و GPS" subtitle="قواعد چک‌این/چک‌اوت میدانی" icon={MapPin} />
              <div><Label>شعاع مجاز چک‌این خودکار (متر)</Label><Input type="number" className="w-40 font-num text-left" dir="ltr" value={checkInRadius} onChange={e => setCheckInRadius(e.target.value)} /></div>
              <div><Label>تناوب ارسال موقعیت GPS (ثانیه)</Label><Input type="number" className="w-40 font-num text-left" dir="ltr" value={gpsInterval} onChange={e => setGpsInterval(e.target.value)} /></div>
              <div><Label>حداکثر خطای مجاز GPS (متر)</Label><Input type="number" className="w-40 font-num text-left" dir="ltr" value={gpsAccuracy} onChange={e => setGpsAccuracy(e.target.value)} /></div>
              <div><Label>هشدار آفلاین پس از (دقیقه)</Label><Input type="number" className="w-40 font-num text-left" dir="ltr" value={offlineAlert} onChange={e => setOfflineAlert(e.target.value)} /></div>
              <Toggle checked={autoCheckout} onChange={setAutoCheckout} label="خروج خودکار هنگام پایان شیفت (چک‌اوت خودکار)" />
              <Button onClick={() => toast("قواعد بازدید ذخیره شد (محلی)", "success")}><Save size={14} />ذخیره قواعد</Button>
            </Card>
          )}

          {activeSection?.key === "notifications" && (
            <Card className="p-5 space-y-3">
              <CardHeader title="ترجیحات اعلان‌ها" subtitle="کدام رویدادها اعلان ایجاد کنند" icon={BellRing} />
              <Toggle checked={notifOffline} onChange={setNotifOffline} label="آفلاین شدن ویزیتور" />
              <Toggle checked={notifOrderApproval} onChange={setNotifOrderApproval} label="سفارش در انتظار تأیید" />
              <Toggle checked={notifRouteDeviation} onChange={setNotifRouteDeviation} label="انحراف از مسیر تخصیص‌یافته" />
              <Toggle checked={notifMissedVisit} onChange={setNotifMissedVisit} label="ویزیت از دست رفته" />
              <Toggle checked={notifTaskOverdue} onChange={setNotifTaskOverdue} label="وظیفه سررسید گذشته" />
              <Button onClick={() => toast("ترجیحات اعلان‌ها ذخیره شد (محلی)", "success")}><Save size={14} />ذخیره ترجیحات</Button>
            </Card>
          )}

          {activeSection?.key === "map" && (
            <Card className="p-5 space-y-3">
              <CardHeader title="تنظیمات نقشه" subtitle="Tile provider و لایه‌های پیش‌فرض" icon={Globe} />
              <div><Label>زوم پیش‌فرض نقشه (۹ تا ۱۵)</Label><Input type="number" min={9} max={15} className="w-40 font-num text-left" dir="ltr" value={defaultZoom} onChange={e => setDefaultZoom(e.target.value)} /></div>
              <Toggle checked={showCustomers} onChange={setShowCustomers} label="نمایش مشتریان به‌صورت خوشه‌ای در بارگذاری" />
              <Toggle checked={showTerritories} onChange={setShowTerritories} label="نمایش مرز قلمروها در بارگذاری" />
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-[10px] leading-6 text-slate-500">
                <p className="font-bold text-slate-600">ارائه‌دهنده تایل نقشه</p>
                <p className="mt-1">پیش‌فرض: OpenStreetMap ({`https://tile.openstreetmap.org`}). استفادهٔ سنگین/تولیدی نیازمند تایل‌سرور اختصاصی یا سرویس دارای SLA است. کلیدهای خصوصی هرگز در باندل فرانت‌اند قرار نمی‌گیرند.</p>
                <p className="mt-1">ارائه‌دهنده مسیریابی: <b>Demo (هندسی، آفلاین)</b> — قابل تغییر به OSRM با <code dir="ltr" className="rounded bg-white px-1">NEXT_PUBLIC_ROUTING_PROVIDER=osrm</code></p>
              </div>
              <Button onClick={() => toast("تنظیمات نقشه ذخیره شد (محلی)", "success")}><Save size={14} />ذخیره تنظیمات نقشه</Button>
            </Card>
          )}

          {activeSection?.key === "sync" && <SyncCenter />}

          {activeSection?.key === "demo" && (
            <Card className="p-5">
              <CardHeader title="حالت نمایشی (DEMO MODE)" subtitle="مدیریت داده‌های ساختگی" icon={Database} />
              <div className="mt-2 space-y-3 text-[11px] leading-6 text-slate-600">
                <p>در این نسخه، تمام داده‌ها ساختگی (Isfahan demo seed) و در مرورگر/سرور توسعه ذخیره می‌شوند. تغییرات شما در سفارشات، مشتریان و وظایف در فایل <code dir="ltr" className="rounded bg-slate-100 px-1">data/demo-store.json</code> پایدار می‌ماند.</p>
                <p>با بازنشانی، همه تغییرات شما و رویدادهای شبیه‌سازی‌شده پاک شده و دیتاست اولیهٔ قطعی بازتولید می‌شود.</p>
              </div>
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-rose-700"><TriangleAlert size={14} />ناحیه خطر</p>
                <p className="mt-1 text-[10px] text-rose-600">بازنشانی داده‌های نمایشی غیرقابل بازگشت است.</p>
                <Button variant="danger" className="mt-2" onClick={resetDemo} disabled={resetting || !canReset}>
                  <RotateCcw size={14} className={resetting ? "animate-spin" : ""} />{resetting ? "در حال بازنشانی…" : "بازنشانی کامل داده دمو"}
                </Button>
                {!canReset && <p className="mt-1 text-[9px] text-rose-500">فقط مدیر عامل مجاز به بازنشانی داده‌هاست.</p>}
              </div>
            </Card>
          )}

          {activeSection?.key === "api" && (
            <Card className="p-5">
              <CardHeader title="اتصال به API و بک‌اند Laravel" subtitle="قرارداد اتصال نسخه تولید" icon={Plug2} />
              <div className="mt-2 space-y-3 text-[11px] leading-7 text-slate-600">
                <p>فرانت‌اند هرگز مستقیماً به منابع داده دسترسی ندارد؛ تمام درخواست‌ها از لایه <code dir="ltr" className="rounded bg-slate-100 px-1">/api/v1/*</code> عبور می‌کنند.</p>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 font-num text-[10px] leading-7 text-slate-600" dir="ltr">
                  <p>DATA_PROVIDER=<b>mock</b> <span className="text-slate-400"># ← laravel در تولید</span></p>
                  <p>LARAVEL_API_BASE_URL=https://panel.example.com/api</p>
                  <p>LARAVEL_API_VERSION=v1</p>
                  <p>LARAVEL_AUTH_STRATEGY=bearer <span className="text-slate-400"># Sanctum token</span></p>
                  <p>LARAVEL_API_TIMEOUT_MS=15000</p>
                </div>
                <p>برای اتصال واقعی: متغیرها را در <code dir="ltr" className="rounded bg-slate-100 px-1">.env.local</code> تنظیم کنید؛ رابط <code dir="ltr" className="rounded bg-slate-100 px-1">LaravelApiProvider</code> از قبل پیاده‌سازی شده و UI بدون تغییر کار خواهد کرد. مستند کامل API: <code dir="ltr" className="rounded bg-slate-100 px-1">docs/API.md</code> و راهنمای مهاجرت: <code dir="ltr" className="rounded bg-slate-100 px-1">docs/ARCHITECTURE.md</code> در مخزن پروژه.</p>
                <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-[10px] leading-6 text-sky-800">
                  <p className="font-extrabold">رویدادهای برخط (Realtime)</p>
                  <p className="mt-1">فرانت آماده اتصال به Laravel Reverb / Echo / Pusher-compatible است. قرارداد رویدادها (visitor.location.updated و …) در <code dir="ltr" className="rounded bg-white px-1">docs/REALTIME.md</code> مستند شده و شبیه‌ساز داخلی صرفاً جایگزین دموی آن است.</p>
                </div>
              </div>
            </Card>
          )}
            </fieldset>
          )}
        </div>
      </div>
    </div>
  );
}
