"use client";
// ─── گزارش مدیریتی حضور و غیاب ───
// One payload from /attendance/report feeds every tab, so the KPI, the table, the chart, the
// CSV and the print sheet can never disagree. All totals come from the server (never summed
// from a paginated client list).
import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, BadgeCheck, CalendarDays, ClipboardList, Clock3, FileSpreadsheet, Fingerprint,
  MapPin, PencilLine, Printer, Settings2, ShieldQuestion, TrendingUp, Users, Wallet,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, CardHeader, Input, Modal, Select, Skeleton, Tabs, Textarea, useToast } from "@/components/ui";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";
import { BusinessTimeInput } from "@/components/ui/BusinessTimeInput";
import { cn, formatJalali, formatTime, toFaDigits } from "@/lib/format";
import { addJalaliMonths, formatJalaliMonth, jalaliWeekday, startOfJalaliMonth, toJalali, todayKey } from "@/lib/jalali";
import { downloadCsv, hoursLabel, hoursShort } from "@/lib/export";
import type { Attendance, AttendanceMode, AttendanceSettings } from "@/lib/types";

type Row = {
  id: string; userId: string; name: string; role: string | null; mode: AttendanceMode; date: string;
  checkIn: string | null; checkOut: string | null; breakMinutes: number;
  workedMinutes: number | null; openMinutes: number | null; lateMinutes: number; earlyMinutes: number;
  overtimeMinutes: number; label: string; locationLabel: string; gpsVerified: boolean;
  manual: boolean; manualReason: string | null;
};
type Person = {
  userId: string; name: string; role: string | null; mode: AttendanceMode;
  days: number; presentDays: number; lateDays: number; absentDays: number; earlyDays: number;
  minutes: number; overtimeMinutes: number; lateMinutes: number; avgMinutes: number | null;
  lastCheckIn: string | null; attendancePct: number | null;
};
type Issue = { kind: string; severity: "info" | "warning" | "critical"; userId: string; userName: string; date: string; title: string; detail: string; minutes?: number };
type Payload = {
  range: { fromKey: string; toKey: string; monthKey: string; workingDays: number; days: number; todayKey: string };
  settings: AttendanceSettings;
  rows: Row[];
  daily: Array<{ date: string; minutes: number; openMinutes: number; records: number; late: number; absent: number; overtimeMinutes: number; people: number }>;
  people: Person[];
  totals: {
    records: number; people: number; workingDays: number; minutes: number; openMinutes: number;
    overtimeMinutes: number; lateDays: number; earlyDays: number; absentDays: number;
    avgMinutesPerDay: number | null; expectedMinutes: number; coveragePct: number | null; lateMinutes: number;
  };
  issues: Issue[];
  issueCounts: Record<string, number>;
  forecast: {
    projectedMinutes: number | null; dailyNeededMinutes: number | null; elapsedWorkingDays: number;
    totalWorkingDays: number; monthDays: number; expectedToDateMinutes: number; expectedMinutes: number;
    pace: number | null; verdict: string; note: string;
  };
};

const ISSUE_LABELS: Record<string, { label: string; hint: string }> = {
  open_shift: { label: "شیفت بسته‌نشده", hint: "خروج ثبت نشده — ساعت این روز در حقوق ناقص است" },
  no_gps: { label: "بدون تأیید GPS", hint: "ثبت از موقعیت معتبر انجام نشده" },
  long_day: { label: "روز بسیار طولانی", hint: "احتمال فراموشی ثبت خروج" },
  short_day: { label: "روز کوتاه", hint: "کمتر از ساعت استاندارد" },
  late: { label: "تأخیر", hint: "ورود بعد از مهلت مجاز" },
  no_record: { label: "بدون هیچ ثبت", hint: "در کل بازه هیچ رکوردی ندارد" },
};
const SEVERITY_TONE = { critical: "rose", warning: "amber", info: "slate" } as const;

/**
 * The last 18 Jalali months as `YYYY-MM` Gregorian keys (the API filters on Gregorian day
 * keys) labelled with the Persian month name — the same month the office calls «آذر».
 */
function monthOptions(count = 18) {
  const current = toJalali(todayKey());
  return Array.from({ length: count }, (_, index) => {
    const { jy, jm } = addJalaliMonths(current.jy, current.jm, -index);
    const key = startOfJalaliMonth(`${jy}-${String(jm).padStart(2, "0")}-01`).slice(0, 7);
    return { key, label: formatJalaliMonth({ jy, jm }, true) };
  });
}
function currentMonthKey() { return startOfJalaliMonth(todayKey()).slice(0, 7); }

function Kpi({ label, value, hint, icon: Icon, tone = "brand" }: { label: string; value: string; hint?: string; icon: typeof Clock3; tone?: string }) {
  const tones: Record<string, string> = {
    brand: "bg-brand-50 text-brand-700", emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600", rose: "bg-rose-50 text-rose-600", sky: "bg-sky-50 text-sky-600",
  };
  return (
    <Card className="flex items-start gap-2.5 p-3">
      <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", tones[tone])}><Icon size={16} /></div>
      <div className="min-w-0">
        <div className="font-num text-base font-extrabold leading-6 text-slate-800">{value}</div>
        <div className="text-[10px] font-bold text-slate-500">{label}</div>
        {hint && <div className="mt-0.5 text-[9px] leading-3.5 text-slate-400">{hint}</div>}
      </div>
    </Card>
  );
}

/** Tiny CSS bar chart — prints, needs no chart lib, and stacks with the table on mobile. */
function DailyBars({ daily }: { daily: Payload["daily"] }) {
  const max = Math.max(60, ...daily.map(day => day.minutes + day.openMinutes));
  return (
    <div className="flex items-end gap-[3px] overflow-x-auto pb-1 pt-2" style={{ minHeight: 96 }}>
      {daily.map(day => {
        const total = day.minutes + day.openMinutes;
        const height = Math.max(2, Math.round((total / max) * 76));
        const weekend = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day.date}T12:00:00Z`)) === "Fri";
        return (
          <div key={day.date} className="group flex min-w-[10px] flex-1 flex-col items-center justify-end gap-1" title={`${formatJalali(day.date)} · ${hoursLabel(total)} · ${toFaDigits(day.records)} ثبت`}>
            <span className="hidden text-[8px] font-bold text-slate-400 group-hover:block">{hoursShort(total)}</span>
            <div className={cn("w-full rounded-t-[2px]", weekend ? "bg-slate-200" : total === 0 ? "bg-slate-100" : day.late > 0 ? "bg-amber-400" : "bg-brand-500")} style={{ height }} />
            <span className="font-num text-[7px] text-slate-400">{day.date.slice(8)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function AttendanceReport({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"overview" | "daily" | "people" | "records" | "issues">("overview");
  const [month, setMonth] = useState(currentMonthKey);
  const [userId, setUserId] = useState("");
  const [mode, setMode] = useState("");
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [issueKind, setIssueKind] = useState<string>("");
  const [manualOpen, setManualOpen] = useState(false);

  const monthDays = useMemo(() => {
    const [year, mon] = month.split("-").map(Number);
    return new Date(Date.UTC(year, mon, 0)).getUTCDate();
  }, [month]);
  const fromKey = range?.from || `${month}-01`;
  const toKey = range?.to || `${month}-${String(monthDays).padStart(2, "0")}`;

  const query = useQuery({
    queryKey: ["attendance-report", month, fromKey, toKey, userId, mode],
    queryFn: () => api.get<Payload>("/attendance/report", { month, from: fromKey, to: toKey, userId: userId || undefined, mode: mode || undefined }).then(response => response.data),
  });

  const data = query.data;
  const issues = useMemo(() => data?.issues ?? [], [data?.issues]);
  const filteredIssues = useMemo(() => issueKind ? issues.filter(issue => issue.kind === issueKind) : issues, [issues, issueKind]);
  const peopleOptions = useMemo(() => [...new Map((data?.rows ?? []).map(row => [row.userId, row.name])).entries()], [data?.rows]);

  const exportRows = () => {
    if (!data) return;
    downloadCsv(`attendance-${fromKey}_${toKey}.csv`, [
      ["گزارش حضور و غیاب", data.settings.standardDailyMinutes ? `ساعت استاندارد روزانه ${hoursLabel(data.settings.standardDailyMinutes)}` : ""],
      ["بازه", formatJalali(fromKey), "تا", formatJalali(toKey), "روزهای کاری", data.range.workingDays],
      [],
      ["نام", "نوع ثبت", "تاریخ", "ورود", "خروج", "استراحت (دقیقه)", "ساعات کار", "تأخیر (دقیقه)", "خروج زودتر (دقیقه)", "اضافه‌کاری (دقیقه)", "وضعیت", "مکان", "GPS"],
      ...data.rows.map(row => [
        row.name, row.mode === "route_visitor" ? "مسیر ویزیت" : "محل ثابت", formatJalali(row.date),
        formatTime(row.checkIn), formatTime(row.checkOut), row.breakMinutes,
        row.workedMinutes != null ? hoursShort(row.workedMinutes) : "در حال کار",
        row.lateMinutes, row.earlyMinutes, row.overtimeMinutes, row.label,
        row.locationLabel, row.manual ? `دستی${row.manualReason ? ` (${row.manualReason})` : ""}` : row.gpsVerified ? "تأیید" : "بدون تأیید",
      ]),
      [],
      ["جمع بر اساس فرد", "روز حضور", "روز تأخیر", "روز غیبت", "ساعات کار", "اضافه‌کاری (ساعت)", "میانگین روزانه"],
      ...data.people.map(person => [person.name, person.presentDays, person.lateDays, person.absentDays, hoursShort(person.minutes), hoursShort(person.overtimeMinutes), person.avgMinutes != null ? hoursShort(person.avgMinutes) : "—"]),
    ]);
    toast("خروجی CSV گزارش آماده شد", "success");
  };

  if (query.isLoading) {
    return <div className="space-y-3"><Skeleton className="h-14" /><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-20" />)}</div><Skeleton className="h-72" /></div>;
  }
  if (query.error || !data) {
    return (
      <Card className="p-4 text-center">
        <p className="text-xs font-bold text-rose-700">{query.error instanceof Error ? query.error.message : "گزارش حضور بارگذاری نشد"}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => query.refetch()}>تلاش دوباره</Button>
      </Card>
    );
  }

  const totals = data.totals;
  const forecast = data.forecast;

  return (
    <div className="space-y-3 pb-8">
      {/* ─── Toolbar ─── */}
      <div className="no-print flex flex-wrap items-end gap-2 rounded-xl2 border border-slate-200 bg-white p-2.5 shadow-card">
        <div className="w-44">
          <label className="mb-1 block text-[9.5px] font-bold text-slate-500">ماه گزارشی</label>
          {/* A native month input would show a Gregorian month; a Jalali month list does not. */}
          <Select value={month} onChange={event => { setMonth(event.target.value); setRange(null); }}>
            {monthOptions().map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
          </Select>
        </div>
        <JalaliDatePicker value={range?.from ?? ""} onChange={value => setRange(current => ({ from: value, to: current?.to ?? "" }))} label="از تاریخ" className="w-40" />
        <JalaliDatePicker value={range?.to ?? ""} onChange={value => setRange(current => ({ from: current?.from ?? "", to: value }))} label="تا تاریخ" className="w-40" />
        <div className="w-40">
          <label className="mb-1 block text-[9.5px] font-bold text-slate-500">پرسنل / ویزیتور</label>
          <Select value={userId} onChange={event => setUserId(event.target.value)}>
            <option value="">همه افراد</option>
            {peopleOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </div>
        <div className="w-32">
          <label className="mb-1 block text-[9.5px] font-bold text-slate-500">نوع ثبت</label>
          <Select value={mode} onChange={event => setMode(event.target.value)}>
            <option value="">همه</option>
            <option value="route_visitor">مسیر ویزیت</option>
            <option value="fixed_staff">محل ثابت</option>
          </Select>
        </div>
        <div className="mr-auto flex items-center gap-1">
          {canManage && <Button size="sm" variant="secondary" onClick={() => setManualOpen(true)}><PencilLine size={12} />ثبت دستی</Button>}
          <Button size="sm" variant="secondary" onClick={exportRows}><FileSpreadsheet size={12} />CSV</Button>
          <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer size={12} />چاپ</Button>
          <Link href="/settings?section=attendance" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50"><MapPin size={12} />مکان شرکت و شیفت‌ها</Link>
          <Link href="/attendance" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50"><Fingerprint size={12} />ثبت حضور</Link>
        </div>
      </div>

      {/* The manager needs to know *where* the policy is edited; a bare toolbar link was not
          discoverable. This strip names the four things and links straight to the editor. */}
      <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl2 border border-brand-100 bg-brand-50/60 px-3 py-2">
        <span className="text-[10px] font-extrabold text-brand-900">تنظیم این گزارش:</span>
        <span className="text-[9.5px] text-brand-800">مکان شرکت و شعاع مجاز</span>
        <span className="text-[9px] text-brand-300">·</span>
        <span className="text-[9.5px] text-brand-800">ساعت شیفت و مهلت تأخیر</span>
        <span className="text-[9px] text-brand-300">·</span>
        <span className="text-[9.5px] text-brand-800">خروج زودتر و اضافه‌کاری</span>
        <span className="text-[9px] text-brand-300">·</span>
        <span className="text-[9.5px] text-brand-800">روزهای تعطیل و قاعدهٔ غیبت</span>
        <Link href="/settings?section=attendance"
          className="mr-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-brand-700 px-2.5 text-[10px] font-bold text-white hover:bg-brand-800">
          <Settings2 size={12} />ویرایش تنظیمات حضور
        </Link>
      </div>

      <p className="text-[10px] text-slate-500">
        {formatJalali(fromKey)} تا {formatJalali(toKey)} · {toFaDigits(data.range.workingDays)} روز کاری از {toFaDigits(data.range.days)} روز ·
        ساعت استاندارد روزانه {hoursLabel(data.settings.standardDailyMinutes)} · اضافه‌کاری از {hoursLabel(data.settings.overtimeAfterMinutes)} به بعد ·
        شیفت ویزیتور {toFaDigits(data.settings.shifts?.route_visitor?.start ?? data.settings.shiftStart)}–{toFaDigits(data.settings.shifts?.route_visitor?.end ?? data.settings.shiftEnd)}
        · شیفت پرسنل ثابت {toFaDigits(data.settings.shifts?.fixed_staff?.start ?? data.settings.shiftStart)}–{toFaDigits(data.settings.shifts?.fixed_staff?.end ?? data.settings.shiftEnd)}
      </p>

      <Tabs
        tabs={[
          { key: "overview", label: "مرور کل" },
          { key: "daily", label: "روز به روز", count: data.daily.filter(day => day.records > 0).length },
          { key: "people", label: "به تفکیک فرد", count: data.people.length },
          { key: "records", label: "ریز ثبت‌ها", count: data.rows.length },
          { key: "issues", label: "احتمالات و مغایرت‌ها", count: issues.length },
        ]}
        active={tab}
        onChange={key => setTab(key as typeof tab)}
      />

      {/* ─── Overview ─── */}
      {tab === "overview" && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="مجموع ساعات کار" value={hoursLabel(totals.minutes)} hint={`${toFaDigits(totals.people)} نفر · ${toFaDigits(totals.records)} ثبت`} icon={Clock3} />
            <Kpi label="روز حضور / غیبت" value={`${toFaDigits(totals.records - totals.absentDays)} / ${toFaDigits(totals.absentDays)}`} hint={`${toFaDigits(totals.lateDays)} روز با تأخیر`} icon={CalendarDays} tone="emerald" />
            <Kpi label="اضافه‌کاری" value={hoursLabel(totals.overtimeMinutes)} hint={`میانگین روزانه ${totals.avgMinutesPerDay != null ? hoursLabel(totals.avgMinutesPerDay) : "—"}`} icon={TrendingUp} tone="sky" />
            <Kpi label="تحقق ساعت مورد انتظار" value={totals.coveragePct != null ? `${toFaDigits(totals.coveragePct)}٪` : "—"} hint={`انتظار: ${hoursLabel(totals.expectedMinutes)}`} icon={BadgeCheck} tone={totals.coveragePct != null && totals.coveragePct >= 85 ? "emerald" : "amber"} />
          </div>

          <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader title="روند ساعات کاری روزانه" subtitle="ارتفاع میله = مجموع ساعات ثبت‌شدهٔ همهٔ افراد در آن روز؛ زرد = روز دارای تأخیر" icon={CalendarDays} />
              <div className="px-3 pb-3"><DailyBars daily={data.daily} /></div>
            </Card>
            <Card>
              <CardHeader title="پیش‌بینی ماه" subtitle={`بر مبنای ${toFaDigits(forecast.elapsedWorkingDays)} روز کاری سپری‌شده`} icon={TrendingUp} />
              <div className="space-y-2 px-3 pb-3 text-[11px]">
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2">
                  <span className="text-slate-500">وضعیت</span>
                  <Badge tone={forecast.pace == null ? "slate" : forecast.pace >= 1 ? "green" : forecast.pace >= 0.9 ? "sky" : "amber"}>{forecast.verdict}</Badge>
                </div>
                <div className="flex items-center justify-between"><span className="text-slate-500">ساعات ماه تا امروز</span><span className="font-num font-bold text-slate-800">{hoursLabel(data.daily.filter(day => day.date <= data.range.todayKey).reduce((sum, day) => sum + day.minutes, 0))}</span></div>
                <div className="flex items-center justify-between"><span className="text-slate-500">انتظار تا امروز</span><span className="font-num font-bold text-slate-800">{hoursLabel(forecast.expectedToDateMinutes)}</span></div>
                <div className="flex items-center justify-between"><span className="text-slate-500">پیش‌بینی پایان ماه</span><span className="font-num font-bold text-slate-800">{forecast.projectedMinutes != null ? hoursLabel(forecast.projectedMinutes) : "—"}</span></div>
                <div className="flex items-center justify-between"><span className="text-slate-500">نیاز روزانهٔ هر نفر</span><span className="font-num font-bold text-slate-800">{forecast.dailyNeededMinutes != null ? hoursLabel(forecast.dailyNeededMinutes) : "—"}</span></div>
                <p className="rounded-lg bg-brand-50/60 px-2.5 py-2 text-[9.5px] leading-4 text-brand-900">{forecast.note}</p>
              </div>
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="بیشترین ساعت کار" subtitle="به تفکیک فرد در همین بازه" icon={Users} />
              <div className="space-y-1.5 px-3 pb-3">
                {data.people.slice(0, 6).map(person => {
                  const max = Math.max(1, data.people[0]?.minutes ?? 1);
                  return (
                    <div key={person.userId} className="flex items-center gap-2">
                      <span className="w-24 shrink-0 truncate text-[10.5px] font-semibold text-slate-700">{person.name}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(3, (person.minutes / max) * 100)}%` }} />
                      </div>
                      <span className="w-16 shrink-0 text-left font-num text-[10px] font-bold text-slate-600">{hoursLabel(person.minutes)}</span>
                    </div>
                  );
                })}
                {data.people.length === 0 && <p className="py-4 text-center text-[10.5px] text-slate-400">در این بازه رکوردی نیست</p>}
              </div>
            </Card>
            <Card>
              <CardHeader title="احتمالات نیازمند بررسی" subtitle="ثبت‌های ناقص، بدون GPS، روزهای غیرعادی" icon={AlertTriangle} action={<button type="button" onClick={() => setTab("issues")} className="text-[10px] font-bold text-brand-700 hover:underline">مشاهدهٔ همه</button>} />
              <div className="space-y-1.5 px-3 pb-3">
                {issues.slice(0, 5).map((issue, index) => (
                  <div key={`${issue.kind}-${issue.userId}-${issue.date}-${index}`} className="flex items-start gap-2 rounded-lg border border-slate-100 px-2 py-1.5">
                    <AlertTriangle size={12} className={issue.severity === "critical" ? "mt-0.5 text-rose-600" : issue.severity === "warning" ? "mt-0.5 text-amber-500" : "mt-0.5 text-slate-400"} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-bold text-slate-700">{issue.title} — {issue.userName}</p>
                      <p className="text-[9px] text-slate-400">{formatJalali(issue.date)} · {issue.detail}</p>
                    </div>
                  </div>
                ))}
                {issues.length === 0 && <p className="py-4 text-center text-[10.5px] text-emerald-700">هیچ مغایرتی پیدا نشد ✓</p>}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ─── Daily ─── */}
      {tab === "daily" && (
        <Card className="overflow-hidden">
          <CardHeader title="گزارش روز به روز" subtitle="ساعات، تأخیر، غیبت و اضافه‌کاری هر روز — روزهای بدون ثبت هم نمایش داده می‌شوند" icon={CalendarDays} />
          <div className="overflow-x-auto">
            <table className="w-full text-[10.5px]">
              <thead className="bg-slate-50 text-[9.5px] text-slate-500">
                <tr>{["تاریخ", "روز", "افراد", "ثبت", "ساعات کار", "در حال کار", "تأخیر", "غیبت", "اضافه‌کاری"].map(head => <th key={head} className="whitespace-nowrap px-2 py-2 text-right font-bold">{head}</th>)}</tr>
              </thead>
              <tbody>
                {data.daily.map(day => {
                  const weekday = jalaliWeekday(day.date);
                  return (
                    <tr key={day.date} className={cn("border-t border-slate-100", day.records === 0 && "text-slate-300")}>
                      <td className="whitespace-nowrap px-2 py-1.5 font-num font-bold">{formatJalali(day.date)}</td>
                      <td className="px-2 py-1.5">{weekday}</td>
                      <td className="px-2 py-1.5 font-num">{toFaDigits(day.people)}</td>
                      <td className="px-2 py-1.5 font-num">{toFaDigits(day.records)}</td>
                      <td className="px-2 py-1.5 font-num font-bold text-slate-800">{hoursLabel(day.minutes)}</td>
                      <td className="px-2 py-1.5 font-num text-amber-600">{day.openMinutes ? hoursLabel(day.openMinutes) : "—"}</td>
                      <td className="px-2 py-1.5 font-num">{day.late ? <Badge tone="amber">{toFaDigits(day.late)}</Badge> : "—"}</td>
                      <td className="px-2 py-1.5 font-num">{day.absent ? <Badge tone="rose">{toFaDigits(day.absent)}</Badge> : "—"}</td>
                      <td className="px-2 py-1.5 font-num">{day.overtimeMinutes ? hoursLabel(day.overtimeMinutes) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-50 font-bold">
                <tr>
                  <td className="px-2 py-2" colSpan={3}>جمع بازه</td>
                  <td className="px-2 py-2 font-num">{toFaDigits(totals.records)}</td>
                  <td className="px-2 py-2 font-num">{hoursLabel(totals.minutes)}</td>
                  <td className="px-2 py-2 font-num">{hoursLabel(totals.openMinutes)}</td>
                  <td className="px-2 py-2 font-num">{toFaDigits(totals.lateDays)}</td>
                  <td className="px-2 py-2 font-num">{toFaDigits(totals.absentDays)}</td>
                  <td className="px-2 py-2 font-num">{hoursLabel(totals.overtimeMinutes)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {/* ─── People ─── */}
      {tab === "people" && (
        <Card className="overflow-hidden">
          <CardHeader title="ساعت کار به تفکیک فرد" subtitle="مبنای محاسبهٔ حقوق و اضافه‌کاری — میانگین‌ها روی روزهای حضور" icon={Wallet} />
          <div className="overflow-x-auto">
            <table className="w-full text-[10.5px]">
              <thead className="bg-slate-50 text-[9.5px] text-slate-500">
                <tr>{["نام", "نوع", "حضور", "تأخیر", "غیبت", "خروج زودتر", "ساعات کار", "میانگین روزانه", "اضافه‌کاری", "دقایق تأخیر", "درصد حضور"].map(head => <th key={head} className="whitespace-nowrap px-2 py-2 text-right font-bold">{head}</th>)}</tr>
              </thead>
              <tbody>
                {data.people.map(person => (
                  <tr key={person.userId} className="border-t border-slate-100 hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-2 py-1.5 font-bold text-slate-800">{person.name}</td>
                    <td className="px-2 py-1.5"><Badge tone={person.mode === "route_visitor" ? "sky" : "violet"}>{person.mode === "route_visitor" ? "ویزیتور" : "ثابت"}</Badge></td>
                    <td className="px-2 py-1.5 font-num text-emerald-700">{toFaDigits(person.presentDays)}</td>
                    <td className="px-2 py-1.5 font-num text-amber-600">{toFaDigits(person.lateDays)}</td>
                    <td className="px-2 py-1.5 font-num text-rose-600">{person.absentDays ? toFaDigits(person.absentDays) : "—"}</td>
                    <td className="px-2 py-1.5 font-num">{person.earlyDays ? toFaDigits(person.earlyDays) : "—"}</td>
                    <td className="px-2 py-1.5 font-num font-bold text-slate-800">{hoursLabel(person.minutes)}</td>
                    <td className="px-2 py-1.5 font-num">{person.avgMinutes != null ? hoursLabel(person.avgMinutes) : "—"}</td>
                    <td className="px-2 py-1.5 font-num">{person.overtimeMinutes ? hoursLabel(person.overtimeMinutes) : "—"}</td>
                    <td className="px-2 py-1.5 font-num">{person.lateMinutes ? toFaDigits(person.lateMinutes) : "—"}</td>
                    <td className="px-2 py-1.5">
                      {person.attendancePct != null
                        ? <Badge tone={person.attendancePct >= 90 ? "green" : person.attendancePct >= 75 ? "amber" : "rose"}>{toFaDigits(person.attendancePct)}٪</Badge>
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ─── Records ─── */}
      {tab === "records" && (
        <Card className="overflow-hidden">
          <CardHeader title="ریز ثبت‌های حضور" subtitle="ورود، خروج، استراحت، مکان ثبت و وضعیت تأیید GPS" icon={ClipboardList} />
          <div className="overflow-x-auto">
            <table className="w-full text-[10.5px]">
              <thead className="bg-slate-50 text-[9.5px] text-slate-500">
                <tr>{["نام", "تاریخ", "ورود", "خروج", "استراحت", "ساعات", "تأخیر", "وضعیت", "محل ثبت", "تأیید"].map(head => <th key={head} className="whitespace-nowrap px-2 py-2 text-right font-bold">{head}</th>)}</tr>
              </thead>
              <tbody>
                {data.rows.map(row => (
                  <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-2 py-1.5 font-bold text-slate-800">{row.name}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-num">{formatJalali(row.date)}</td>
                    <td className="px-2 py-1.5 font-num text-emerald-700">{formatTime(row.checkIn)}</td>
                    <td className="px-2 py-1.5 font-num text-rose-600">{formatTime(row.checkOut)}</td>
                    <td className="px-2 py-1.5 font-num">{row.breakMinutes ? `${toFaDigits(row.breakMinutes)}′` : "—"}</td>
                    <td className="px-2 py-1.5 font-num font-bold">{row.workedMinutes != null ? hoursLabel(row.workedMinutes) : row.openMinutes != null ? <span className="text-amber-600">{hoursLabel(row.openMinutes)} (باز)</span> : "—"}</td>
                    <td className="px-2 py-1.5 font-num">{row.lateMinutes ? toFaDigits(row.lateMinutes) : "—"}</td>
                    <td className="px-2 py-1.5"><Badge tone={row.label === "تأخیر" ? "amber" : row.label === "غایب" ? "rose" : row.label === "در حال کار" ? "sky" : row.label === "خروج زودتر" ? "violet" : "green"}>{row.label}</Badge></td>
                    <td className="max-w-[150px] truncate px-2 py-1.5 text-[9.5px] text-slate-500" title={row.locationLabel}>{row.locationLabel}</td>
                    <td className="px-2 py-1.5">
                      {row.manual ? <Badge tone="violet" title={row.manualReason ?? ""}>دستی</Badge>
                        : row.gpsVerified ? <Badge tone="sky">GPS</Badge> : <Badge tone="slate">بدون تأیید</Badge>}
                    </td>
                  </tr>
                ))}
                {data.rows.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-[10.5px] text-slate-400">در این بازه رکوردی وجود ندارد</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ─── Issues ─── */}
      {tab === "issues" && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => setIssueKind("")}
              className={cn("rounded-lg border px-2.5 py-1 text-[10px] font-bold", issueKind === "" ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
              همه ({toFaDigits(issues.length)})
            </button>
            {Object.entries(data.issueCounts).map(([kind, count]) => (
              <button key={kind} type="button" onClick={() => setIssueKind(kind)}
                className={cn("rounded-lg border px-2.5 py-1 text-[10px] font-bold", issueKind === kind ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-500 hover:bg-slate-50")}>
                {ISSUE_LABELS[kind]?.label ?? kind} ({toFaDigits(count)})
              </button>
            ))}
          </div>
          <Card className="divide-y divide-slate-100">
            {filteredIssues.map((issue, index) => (
              <div key={`${issue.kind}-${issue.userId}-${issue.date}-${index}`} className="flex items-start gap-2 px-3 py-2">
                <ShieldQuestion size={13} className={issue.severity === "critical" ? "mt-0.5 text-rose-600" : issue.severity === "warning" ? "mt-0.5 text-amber-500" : "mt-0.5 text-slate-400"} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold text-slate-800">{issue.title} · {issue.userName}</p>
                  <p className="text-[9.5px] text-slate-500">{formatJalali(issue.date)} — {issue.detail}</p>
                </div>
                <Badge tone={SEVERITY_TONE[issue.severity]}>{issue.severity === "critical" ? "بحرانی" : issue.severity === "warning" ? "هشدار" : "اطلاع"}</Badge>
              </div>
            ))}
            {filteredIssues.length === 0 && <p className="px-3 py-8 text-center text-[11px] text-emerald-700">موردی برای بررسی نیست ✓</p>}
          </Card>
          <p className="text-[9.5px] leading-4 text-slate-400">
            «احتمالات» یعنی مواردی که ممکن است در محاسبهٔ ساعت کار اشتباه ایجاد کنند: شیفت بسته‌نشده (خروج فراموش‌شده)، ثبت بدون GPS، روزهای بسیار کوتاه یا بلند، تأخیرهای قابل توجه و افرادی که هیچ ثبتی ندارند. برای هر مورد می‌توانید از «ثبت دستی» اصلاحیهٔ مستند ثبت کنید.
          </p>
        </div>
      )}

      {manualOpen && canManage && (
        <ManualEntryModal
          open={manualOpen}
          people={peopleOptions}
          onClose={() => setManualOpen(false)}
          onSaved={() => {
            setManualOpen(false);
            queryClient.invalidateQueries({ queryKey: ["attendance-report"] });
            queryClient.invalidateQueries({ queryKey: ["attendance-all"] });
            toast("ثبت دستی ذخیره شد", "success");
          }}
        />
      )}
    </div>
  );
}

/** «ثبت دستی» — the documented correction path when GPS was impossible. */
function ManualEntryModal({ open, people, onClose, onSaved }: {
  open: boolean; people: Array<[string, string]>; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [userId, setUserId] = useState(people[0]?.[0] ?? "");
  const [date, setDate] = useState(todayKey());
  const [checkIn, setCheckIn] = useState("08:30");
  const [checkOut, setCheckOut] = useState("17:00");
  const [breakMinutes, setBreakMinutes] = useState("30");
  const [reason, setReason] = useState("");

  const mutation = useMutation({
    mutationFn: () => api.post<Attendance>("/attendance", {
      action: "manual", userId, date, checkIn,
      checkOut: checkOut || null, breakMinutes: Number(breakMinutes) || 0, reason,
    }),
    onSuccess: () => onSaved(),
    onError: error => toast(error instanceof Error ? error.message : "ثبت دستی انجام نشد", "error"),
  });

  return (
    <Modal open={open} onClose={onClose} title="ثبت/اصلاح دستی حضور" footer={
      <>
        <Button variant="secondary" size="sm" onClick={onClose}>انصراف</Button>
        <Button size="sm" disabled={mutation.isPending || !userId || reason.trim().length < 3} onClick={() => mutation.mutate()}>
          {mutation.isPending ? "در حال ذخیره…" : "ذخیره"}
        </Button>
      </>
    }>
      <div className="space-y-2.5">
        <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[9.5px] leading-4 text-amber-800">
          این فرم برای وقتی است که ثبت با GPS ممکن نبوده (قطعی، فراموشی، دستگاه خراب). رکورد با برچسب «دستی» و نام شما در گزارش ثبت می‌شود.
        </p>
        <div>
          <label className="mb-1 block text-[10px] font-bold text-slate-600">پرسنل / ویزیتور</label>
          <Select value={userId} onChange={event => setUserId(event.target.value)}>
            {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </div>
        <div>
          <JalaliDatePicker value={date} onChange={setDate} label="تاریخ" max={todayKey()} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <BusinessTimeInput value={checkIn} onChange={setCheckIn} label="ورود" min="05:00" max="23:00" />
          <BusinessTimeInput value={checkOut} onChange={setCheckOut} label="خروج" min="05:00" max="23:00" />
          <div><label className="mb-1 block text-[10px] font-bold text-slate-600">استراحت (دقیقه)</label><Input type="number" min={0} max={600} value={breakMinutes} onChange={event => setBreakMinutes(event.target.value)} className="font-num" /></div>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold text-slate-600">دلیل اصلاح (اجباری — در گزارش دیده می‌شود)</label>
          <Textarea value={reason} onChange={event => setReason(event.target.value)} rows={2} placeholder="مثلاً: GPS در انبار جواب نداد، حضور با تأیید سرپرست" />
        </div>
      </div>
    </Modal>
  );
}

export default AttendanceReport;
