"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BriefcaseBusiness, CalendarCheck2, Clock3, Coffee, FileDown, LogIn, LogOut, MapPin, Route, Settings2, UserCheck } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Badge, Button, Card, CardHeader, DemoBadge, Select, useToast } from "@/components/ui";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { ATTENDANCE_STATUS_LABELS, type AttendanceRecord, type AttendanceSelfState } from "@/lib/types";
import { formatJalali, formatTime, toFaDigits } from "@/lib/format";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";
import { Tabs } from "@/components/ui";
import { AttendanceReport } from "@/components/attendance/AttendanceReport";
import { todayKey } from "@/lib/jalali";

type AttendanceResponse = {
  items: AttendanceRecord[];
  summary: { totalRecords: number; todayPresent: number; todayLate: number; gpsVerifiedToday: number };
  self: AttendanceSelfState;
};

function readDeviceLocation(): Promise<{ lat: number; lng: number; accuracy: number }> {
  if (!navigator.geolocation) return Promise.reject(new Error("مرورگر شما دسترسی به GPS را پشتیبانی نمی‌کند"));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      position => resolve({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
      }),
      error => reject(new Error(error.code === error.PERMISSION_DENIED
        ? "اجازهٔ دسترسی به موقعیت مکانی داده نشد"
        : error.code === error.TIMEOUT ? "دریافت موقعیت GPS بیش از حد طول کشید" : "موقعیت GPS در دسترس نیست")),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  });
}

function SelfAttendanceCard({ self, name, canPunch = true }: { self: AttendanceSelfState; name: string; canPunch?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const record = self.record;
  const hasCheckedIn = !!record?.checkIn;
  const hasCheckedOut = !!record?.checkOut;
  const nextAction = !hasCheckedIn ? "check_in" : !hasCheckedOut ? "check_out" : null;
  const targets = (nextAction === "check_in" ? self.checkInTargets : self.checkOutTargets) ?? [];
  const target = targets[0] ?? (nextAction === "check_in" ? self.checkInTarget : self.checkOutTarget);
  const fallbackTargets = targets.length ? targets : target ? [target] : [];
  const actionMutation = useMutation({
    mutationFn: async (action: "check_in" | "check_out") => {
      const location = await readDeviceLocation();
      return api.post<AttendanceRecord>("/attendance", { action, location });
    },
    onSuccess: (_result, action) => {
      toast(action === "check_in" ? "ورود با موقعیت GPS ثبت شد" : "خروج با موقعیت GPS ثبت شد", "success");
      qc.invalidateQueries({ queryKey: ["attendance-all"] });
      qc.invalidateQueries({ queryKey: ["dashboard-overview"] });
    },
    onError: error => toast(error instanceof Error ? error.message : "ثبت حضور و غیاب انجام نشد", "error"),
  });
  const shiftText = self.shift.workingDay
    ? `${toFaDigits(self.shift.start)} تا ${toFaDigits(self.shift.end)} · مهلت تأخیر ${toFaDigits(self.shift.graceMinutes)} دقیقه${self.shift.source === "settings" ? " (طبق تنظیمات مدیر)" : ""}`
    : self.shift.closedReason ?? "امروز طبق برنامه، تعطیل است";

  return (
    <Card className="overflow-hidden border-brand-100">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-l from-brand-50/70 to-white px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-[13px] font-extrabold text-slate-800"><CalendarCheck2 size={16} className="text-brand-700" />ثبت حضور امروز</h2>
          <p className="mt-1 text-[10px] text-slate-500">{name} · {self.modeLabel} · برنامهٔ کاری: {shiftText}</p>
        </div>
        <Badge tone={record?.status === "late" ? "amber" : record?.status === "early_departure" ? "rose" : hasCheckedIn ? "green" : "slate"}>
          {hasCheckedOut ? "شیفت بسته شد" : hasCheckedIn ? "ورود ثبت شد" : "ورود ثبت نشده"}
        </Badge>
      </div>
      <div className="grid gap-3 p-4 md:grid-cols-[1fr_auto] md:items-center">
        <div className="space-y-2">
          <div className="flex items-start gap-2 text-[11px] text-slate-600">
            {self.mode === "route_visitor" ? <Route size={14} className="mt-0.5 shrink-0 text-brand-700" /> : <BriefcaseBusiness size={14} className="mt-0.5 shrink-0 text-brand-700" />}
            <div className="min-w-0">
              <b>{nextAction === "check_out" ? "مکان‌های مجاز ثبت خروج" : "مکان‌های مجاز ثبت ورود"}:</b>{" "}
              {fallbackTargets.length === 0 && (self.mode === "route_visitor" ? "برای امروز مسیر یا ویزیت دارای مختصات وجود ندارد" : "محل ثابت کار تنظیم نشده است")}
              {fallbackTargets.length > 0 && (
                <ul className="mt-1 flex flex-wrap gap-1">
                  {fallbackTargets.map((place, index) => (
                    <li key={`${place.kind}-${place.customerId ?? place.label}-${index}`}
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${place.kind === "office" ? "border-violet-200 bg-violet-50 text-violet-800" : "border-brand-100 bg-brand-50/60 text-brand-800"}`}>
                      {place.kind === "office" ? "دفتر / مکان ثابت" : "ویزیت"} · {place.label.replace(/^(ویزیت|دفتر \/ محل ثابت): /, "")}
                      {place.radiusM ? <span className="mr-1 font-num text-[9px] text-slate-400">{toFaDigits(place.radiusM)}م</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[9px] text-slate-400">در هر یک از این مکان‌ها که باشید، ثبت پذیرفته می‌شود؛ نزدیک‌ترین مکان به‌عنوان مقصد ثبت می‌شود.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[9px] text-slate-400">
            <span className="flex items-center gap-1"><MapPin size={10} />محدودهٔ مجاز {toFaDigits(self.radiusM)} متر</span>
            <span>خطای GPS حداکثر {toFaDigits(self.maxAccuracyM)} متر</span>
            {record?.checkIn && <span className="flex items-center gap-1"><LogIn size={10} />ورود: {formatTime(record.checkIn)}</span>}
            {record?.checkOut && <span className="flex items-center gap-1"><LogOut size={10} />خروج: {formatTime(record.checkOut)}</span>}
          </div>
          {self.mode === "route_visitor" && <p className="text-[9px] leading-4 text-slate-400">می‌توانید در هر یک از فروشگاه‌های برنامهٔ امروز یا در دفتر/مکان ثابت (اگر سیاست اجازه دهد) ثبت کنید. مرورگر هنگام فشردن دکمه، موقعیت واقعی دستگاه را می‌گیرد.</p>}
          {self.mode === "fixed_staff" && <p className="text-[9px] leading-4 text-slate-400">ثبت در محل‌های ثابت تعریف‌شده توسط مدیر و طبق برنامهٔ کاری انجام می‌شود. محل‌ها و ساعت‌ها از «تنظیمات ← حضور و غیاب» قابل تغییر است.</p>}
        </div>
        <Button
          className="min-w-44"
          disabled={!canPunch || !nextAction || !target || !self.shift.workingDay || actionMutation.isPending}
          title={canPunch ? undefined : "سطح دسترسی شما برای حضور و غیاب «فقط نمایش» است"}
          onClick={() => nextAction && actionMutation.mutate(nextAction)}
        >
          {actionMutation.isPending ? <Clock3 size={14} className="animate-pulse" /> : nextAction === "check_in" ? <LogIn size={14} /> : <LogOut size={14} />}
          {actionMutation.isPending ? "در حال دریافت GPS…" : nextAction === "check_in" ? "ثبت ورود با GPS" : nextAction === "check_out" ? "ثبت خروج با GPS" : "حضور امروز کامل شد"}
        </Button>
      </div>
      {record?.simulated && <div className="border-t border-amber-100 bg-amber-50 px-4 py-2 text-[9px] text-amber-800">این رکورد تاریخیِ نمایشی است؛ ثبت جدید از موقعیت واقعی دستگاه استفاده می‌کند.</div>}
    </Card>
  );
}

export default function AttendancePage() {
  const toast = useToast();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const canPunchAttendance = access.canEdit("attendance");

  const [view, setView] = useState<"self" | "report">("self");
  const [date, setDate] = useState("");
  const [userId, setUserId] = useState("");
  const [mode, setMode] = useState("");
  const canSeeReport = !isVisitorRole(user?.role);

  const { data, isLoading } = useQuery({
    queryKey: ["attendance-all"],
    queryFn: () => api.get<AttendanceResponse>("/attendance", { per_page: 100 }).then(r => r.data),
  });
  const records = useMemo(() => data?.items ?? [], [data?.items]);
  const userOptions = useMemo(() => [...new Map(records.map(record => [record.userId, record.userName])).entries()], [records]);
  const names = useMemo(() => new Map(userOptions), [userOptions]);
  const filtered = useMemo(() => records.filter(a => {
    if (date && a.date !== date) return false;
    if (userId && a.userId !== userId) return false;
    if (mode && a.mode !== mode) return false;
    return true;
  }), [records, date, userId, mode]);
  const hoursOf = (a: AttendanceRecord) => a.checkIn && a.checkOut
    ? Math.max(0, (new Date(a.checkOut).getTime() - new Date(a.checkIn).getTime() - a.breakMinutes * 60_000) / 3_600_000)
    : null;
  const totalHours = filtered.reduce((sum, a) => sum + (hoursOf(a) ?? 0), 0);

  const columns: ColumnDef<AttendanceRecord>[] = useMemo(() => [
    { accessorKey: "userName", header: ({ column }) => <SortableHeader label="پرسنل / ویزیتور" column={column} />, cell: ({ row }) => <span className="text-[11px] font-bold text-slate-700">{row.original.userName || names.get(row.original.userId) || "—"}</span> },
    { accessorKey: "mode", header: "روش ثبت", cell: ({ row }) => <Badge tone={row.original.mode === "route_visitor" ? "sky" : "violet"}>{row.original.mode === "route_visitor" ? "مسیر ویزیت" : "محل ثابت"}</Badge> },
    { accessorKey: "date", header: ({ column }) => <SortableHeader label="تاریخ" column={column} />, cell: ({ row }) => <Link href={`/visit-planner?date=${encodeURIComponent(row.original.date)}`} className="font-num text-[11px] font-bold text-brand-700 hover:underline">{formatJalali(row.original.date)}</Link> },
    { id: "in", header: "ورود", cell: ({ row }) => <span className="font-num text-[11px] text-emerald-700">{formatTime(row.original.checkIn)}</span> },
    { id: "out", header: "خروج", cell: ({ row }) => <span className="font-num text-[11px] text-rose-600">{formatTime(row.original.checkOut)}</span> },
    { id: "hours", header: "ساعات کاری", cell: ({ row }) => { const h = hoursOf(row.original); return <span className="font-num text-[11px] text-slate-700">{h != null ? `${toFaDigits(h.toFixed(1))} ساعت` : "در حال کار"}</span>; } },
    { accessorKey: "breakMinutes", header: "استراحت", cell: ({ row }) => <span className="flex items-center gap-1 font-num text-[10px] text-slate-500"><Coffee size={10} />{toFaDigits(row.original.breakMinutes)}′</span> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => <Badge tone={row.original.status === "late" ? "amber" : row.original.status === "early_departure" ? "rose" : row.original.status === "absent" ? "rose" : "green"}>{ATTENDANCE_STATUS_LABELS[row.original.status]}</Badge> },
    { accessorKey: "gpsVerified", header: "GPS", cell: ({ row }) => row.original.simulated
      ? <Badge tone="amber">دمو</Badge>
      : row.original.gpsVerified ? <Badge tone="sky" title={`دقت ورود: ${row.original.checkInAccuracyM ?? "—"} متر`}>تأیید</Badge> : <Badge tone="slate">ثبت‌نشده</Badge> },
  ], [names]);

  const exportCsv = () => {
    const header = "نام,نوع ثبت,تاریخ,ورود,خروج,ساعات کاری,وضعیت,GPS";
    const rows = filtered.map(a => [
      a.userName || names.get(a.userId) || "", a.mode === "route_visitor" ? "مسیر ویزیت" : "محل ثابت",
      formatJalali(a.date), formatTime(a.checkIn), formatTime(a.checkOut), hoursOf(a)?.toFixed(1) ?? "",
      ATTENDANCE_STATUS_LABELS[a.status], a.simulated ? "دمو" : a.gpsVerified ? "بله" : "خیر",
    ].map(value => `"${String(value).replaceAll('"', '""')}"`).join(","));
    const csv = "\uFEFF" + [header, ...rows].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "cheraghestan-attendance.csv"; anchor.click(); URL.revokeObjectURL(url);
    toast("فایل CSV دانلود شد", "success");
  };

  const summary = data?.summary;
  const isVisitor = user?.role === "visitor";
  if (view === "report") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><CalendarCheck2 size={20} className="text-brand-700" />حضور و غیاب</h1>
            <p className="mt-0.5 text-[11px] text-slate-500">گزارش مدیریتی ساعات کار، تأخیر، غیبت و اضافه‌کاری</p>
          </div>
        </div>
        <Tabs tabs={[{ key: "self", label: "ثبت و سوابق من" }, { key: "report", label: "گزارش مدیریتی" }]} active={view} onChange={key => setView(key as "self" | "report")} />
        <AttendanceReport canManage={canPunchAttendance} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><CalendarCheck2 size={20} className="text-brand-700" />حضور و غیاب</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">پرسنل ثابت در محل‌های تعریف‌شده؛ ویزیتورها در هر یک از فروشگاه‌های برنامهٔ روز یا دفتر · <DemoBadge className="mr-1" /></p>
          <ReadOnlyNotice feature="attendance" className="mt-2" />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {access.canView("settings") && (
            <Link href="/settings?section=attendance"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 text-[10.5px] font-bold text-brand-800 hover:bg-brand-100">
              <Settings2 size={13} />مکان‌های شرکت، شیفت و قوانین
            </Link>
          )}
          <Button variant="secondary" onClick={exportCsv}><FileDown size={15} />خروجی CSV</Button>
        </div>
      </div>

      {canSeeReport && (
        <Tabs tabs={[{ key: "self", label: "ثبت و سوابق من" }, { key: "report", label: "گزارش مدیریتی" }]} active={view} onChange={key => setView(key as "self" | "report")} />
      )}

      {data?.self && <SelfAttendanceCard self={data.self} name={user?.name ?? "کاربر"} canPunch={canPunchAttendance} />}

      {!isVisitor && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "حاضر امروز", value: summary?.todayPresent ?? 0, icon: UserCheck, cls: "text-emerald-600 bg-emerald-50" },
            { label: "تأخیر امروز", value: summary?.todayLate ?? 0, icon: Clock3, cls: "text-amber-600 bg-amber-50" },
            { label: "تأیید GPS امروز", value: summary?.gpsVerifiedToday ?? 0, icon: MapPin, cls: "text-sky-600 bg-sky-50" },
            { label: "مجموع ساعات (فیلتر)", value: `${toFaDigits(totalHours.toFixed(1))} ساعت`, icon: CalendarCheck2, cls: "text-brand-700 bg-brand-50" },
          ].map(item => (
            <Card key={item.label} className="flex items-center gap-3 p-3">
              <div className={`grid h-10 w-10 place-items-center rounded-xl ${item.cls}`}><item.icon size={18} /></div>
              <div><div className="text-lg font-extrabold text-slate-800 font-num">{typeof item.value === "number" ? toFaDigits(item.value) : item.value}</div><div className="text-[10px] font-semibold text-slate-500">{item.label}</div></div>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader title={isVisitor ? "سوابق حضور شما" : "سوابق حضور پرسنل و ویزیتورها"} subtitle="فیلتر بر اساس تاریخ، کاربر و نوع ثبت" icon={CalendarCheck2} />
        <DataTable
          data={filtered} columns={columns} isLoading={isLoading}
          emptyTitle="رکوردی یافت نشد" emptyHint="فیلتر تاریخ یا کاربر را تغییر دهید."
          toolbar={
            <>
              <JalaliDatePicker value={date} onChange={setDate} label="فیلتر تاریخ" max={todayKey()} className="w-44" />
              {!isVisitor && <Select value={userId} onChange={event => setUserId(event.target.value)} className="w-44" aria-label="پرسنل یا ویزیتور">
                <option value="">همه کاربران</option>
                {userOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </Select>}
              {!isVisitor && <Select value={mode} onChange={event => setMode(event.target.value)} className="w-36" aria-label="نوع ثبت حضور">
                <option value="">همه روش‌ها</option><option value="fixed_staff">محل ثابت</option><option value="route_visitor">مسیر ویزیت</option>
              </Select>}
            </>
          }
        />
      </Card>
    </div>
  );
}

/** مدیر و سرپرست گزارش می‌بینند؛ ویزیتور فقط سوابق خودش را. */
function isVisitorRole(role: string | undefined) {
  return role === "visitor";
}
