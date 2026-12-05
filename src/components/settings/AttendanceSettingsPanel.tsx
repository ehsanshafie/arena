"use client";
// ─── تنظیمات حضور و غیاب ───
// Four blocks, in the order a general manager actually sets them up:
//   ۱) مکان‌های شرکت  — دفتر/شعبه/انبار با نقشه، GPS، شعاع مجاز و «چه کسانی اینجا ثبت کنند»
//   ۲) سیاست ثبت      — چه روش‌هایی مجاز است، شعاع و دقت GPS
//   ۳) شیفت‌ها        — ساعت شروع/پایان و مهلت تأخیر، جدا برای پرسنل ثابت و ویزیتور، + روزهای تعطیل
//   ۴) قوانین تأخیر/غیبت/اضافه‌کاری — ساعت استاندارد، آستانهٔ اضافه‌کاری، حداقل کار مفید، قاعدهٔ غیبت
// همهٔ این‌ها سمت سرور ذخیره می‌شوند تا همهٔ دستگاه‌ها و گزارش‌ها یک عدد ببینند.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2, CalendarOff, Clock3, MapPin, PencilLine, Plus, Save, ShieldCheck, Timer, Trash2, Users,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, CardHeader, Input, Select, Skeleton, Textarea, useToast } from "@/components/ui";
import { BusinessTimeInput } from "@/components/ui/BusinessTimeInput";
import { LocationPickerMap } from "@/components/settings/LocationPickerMap";
import { cn, toFaDigits } from "@/lib/format";
import type { AttendanceSettings, AttendanceShiftRule, WorkLocation } from "@/lib/types";

type Visitor = { id: string; name: string; initials: string; avatarColor: string };
type Payload = { settings: AttendanceSettings; locations: WorkLocation[]; visitors: Visitor[]; canManage: boolean };

const MODES = [
  { key: "route_visitor" as const, label: "ویزیتور میدانی" },
  { key: "fixed_staff" as const, label: "پرسنل ثابت / دفتر" },
];
const WEEKDAYS = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"] as const;
// Local on purpose: the week must still render even if a shared module fails to expose a
// name (that is exactly how this card once crashed with `reading 'Sat'` of undefined).
const DAY_LABEL: Record<string, string> = {
  Sat: "شنبه", Sun: "یکشنبه", Mon: "دوشنبه", Tue: "سه‌شنبه",
  Wed: "چهارشنبه", Thu: "پنجشنبه", Fri: "جمعه",
};

const RADIUS_FIELDS = [
  { key: "visitRadiusM" as const, label: "شعاع مجاز ثبت در فروشگاه", hint: "فاصلهٔ مجاز ویزیتور از درِ فروشگاه", max: 3000 },
  { key: "officeRadiusM" as const, label: "شعاع پیش‌فرض مکان شرکت", hint: "مبنای شعاع هر مکان؛ در هر مکان قابل تغییر است", max: 3000 },
  { key: "maxAccuracyM" as const, label: "حداکثر خطای مجاز GPS", hint: "دقت بدتر از این مقدار پذیرفته نمی‌شود", max: 2000 },
];

const RULE_FIELDS = [
  { key: "standardDailyMinutes" as const, label: "ساعت استاندارد روزانه", hint: "مبنای ساعت موظفی و کسری کار در گزارش ماهانه", max: 720 },
  { key: "overtimeAfterMinutes" as const, label: "شروع اضافه‌کاری بعد از", hint: "مدت حضور در روز که بعد از آن، اضافه‌کاری محاسبه می‌شود", max: 960 },
  { key: "minWorkMinutesForPresent" as const, label: "حداقل کار مفید برای «حضور»", hint: "کمتر از این مدت، روزِ کوتاه/ناقص علامت می‌خورد", max: 720 },
];

const TOGGLES = [
  { key: "allowVisitPunch" as const, label: "ثبت در محل فروشگاه‌های برنامهٔ روز", hint: "ویزیتور در هر یک از فروشگاه‌های همان روز می‌تواند ثبت کند" },
  { key: "allowOfficePunch" as const, label: "ثبت در مکان‌های شرکت", hint: "ویزیتور برای مراجعهٔ اداری/تحویل کالا هم بتواند در دفتر ثبت کند" },
  { key: "fixedStaffUseOffice" as const, label: "پرسنل ثابت از مکان‌های شرکت استفاده کنند", hint: "اگر خاموش شود، مکان شرکت برای پرسنل ثابت معتبر نیست" },
  { key: "allowWithoutGps" as const, label: "اجازهٔ ثبت بدون GPS", hint: "مثلاً وقتی دستگاه قدیمی است؛ این ثبت‌ها در گزارش برچسب «بدون تأیید» می‌گیرند" },
  { key: "absenceCountsWhenNoPunch" as const, label: "روز کاری بدون ثبت = غیبت", hint: "اگر خاموش شود، فقط «ثبت ناقص» گزارش می‌شود و غیبت شمرده نمی‌شود" },
];

const fmtHours = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return toFaDigits(rest ? `${hours}:${String(rest).padStart(2, "0")}` : `${hours}`) + " ساعت";
};

export function AttendanceSettingsPanel() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<AttendanceSettings | null>(null);
  const [editingLocation, setEditingLocation] = useState<Partial<WorkLocation> | null>(null);

  const query = useQuery({
    queryKey: ["attendance-settings"],
    queryFn: () => api.get<Payload>("/attendance/settings").then(response => response.data),
  });
  const data = query.data;
  const settings = draft ?? data?.settings ?? null;
  const canManage = !!data?.canManage;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["attendance-settings"] });
    queryClient.invalidateQueries({ queryKey: ["attendance-all"] });
    queryClient.invalidateQueries({ queryKey: ["attendance-report"] });
  };

  const saveSettings = useMutation({
    mutationFn: (payload: AttendanceSettings) => api.post<AttendanceSettings>("/attendance/settings", { action: "saveSettings", settings: payload }),
    onSuccess: () => { setDraft(null); refresh(); toast("تنظیمات حضور و غیاب ذخیره شد — روی همهٔ دستگاه‌ها اعمال می‌شود", "success"); },
    onError: error => toast(error instanceof Error ? error.message : "ذخیره انجام نشد", "error"),
  });

  const saveLocation = useMutation({
    mutationFn: (location: Partial<WorkLocation>) => api.post<WorkLocation>("/attendance/settings", { action: "saveLocation", location }),
    onSuccess: response => {
      setEditingLocation(null); refresh();
      toast(`مکان «${response.data.name}» ذخیره شد`, "success");
    },
    onError: error => toast(error instanceof Error ? error.message : "مکان ذخیره نشد", "error"),
  });

  const deleteLocation = useMutation({
    mutationFn: (id: string) => api.post("/attendance/settings", { action: "deleteLocation", id }),
    onSuccess: () => { refresh(); toast("مکان حذف شد", "success"); },
    onError: error => toast(error instanceof Error ? error.message : "حذف نشد", "error"),
  });

  if (query.isLoading) return <div className="space-y-2"><Skeleton className="h-56" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>;
  if (!settings || !data) return <Card className="p-4 text-[11px] text-rose-700">تنظیمات حضور بارگذاری نشد.</Card>;

  const patchSetting = (key: keyof AttendanceSettings, value: number | string | boolean | string[] | AttendanceSettings["shifts"]) =>
    setDraft({ ...settings, [key]: value });
  const patchShift = (mode: "fixed_staff" | "route_visitor", next: Partial<AttendanceShiftRule>) => {
    const base = settings.shifts ?? { fixed_staff: { workingDay: true, start: "08:00", end: "17:00", graceMinutes: settings.graceMinutes }, route_visitor: { workingDay: true, start: "08:30", end: "17:00", graceMinutes: settings.graceMinutes } };
    setDraft({ ...settings, shifts: { ...base, [mode]: { ...base[mode], ...next } } });
  };
  const toggleWeekend = (day: string) => {
    const current = Array.isArray(settings.weekendDays) ? settings.weekendDays : ["Fri"];
    patchSetting("weekendDays", current.includes(day) ? current.filter(item => item !== day) : [...current, day]);
  };
  const dirty = !!draft;
  const locations = Array.isArray(data.locations) ? data.locations : [];
  const weekendDays = Array.isArray(settings.weekendDays) ? settings.weekendDays : ["Fri"];
  const activeLocations = locations.filter(location => location.active).length;

  const startNewLocation = () => setEditingLocation({
    name: "", address: "", lat: 32.6721, lng: 51.7005, radiusM: settings.officeRadiusM,
    active: true, visitorIds: [], note: "",
  });

  return (
    <div className="space-y-2.5">
      {/* sticky save bar */}
      {dirty && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl2 border border-amber-300 bg-amber-50 px-3 py-2 shadow-sm">
          <span className="text-[10.5px] font-bold text-amber-900">تغییرات ذخیره نشده است — تا ذخیره نکنید، برای پرسنل اعمال نمی‌شود.</span>
          <div className="flex gap-1">
            <Button size="sm" variant="secondary" onClick={() => setDraft(null)}>انصراف</Button>
            <Button size="sm" disabled={saveSettings.isPending} onClick={() => saveSettings.mutate(settings)}>
              <Save size={13} />{saveSettings.isPending ? "در حال ذخیره…" : "ذخیره تنظیمات"}
            </Button>
          </div>
        </div>
      )}

      {/* ─── ۱) Company locations ─── */}
      <Card className="p-4">
        <CardHeader
          title="مکان‌های شرکت (دفتر فروش، شعبه، انبار)"
          subtitle="هر مکان با نقشه مشخص می‌شود؛ ورود و خروج فقط داخل شعاع همان مکان پذیرفته است"
          icon={Building2}
          action={canManage ? <Button size="sm" onClick={startNewLocation}><Plus size={13} />افزودن مکان</Button> : <Badge tone="slate">فقط نمایش</Badge>}
        />

        <div className="mt-2 flex flex-wrap gap-1.5 text-[9.5px]">
          <Badge tone={activeLocations ? "green" : "rose"}>{toFaDigits(activeLocations)} مکان فعال</Badge>
          <Badge tone="slate">برای پرسنل ثابت: {settings.fixedStaffUseOffice ? "مجاز" : "غیرفعال"}</Badge>
          <Badge tone="slate">برای ویزیتور: {settings.allowOfficePunch ? "مجاز" : "غیرفعال"}</Badge>
        </div>

        <div className="mt-2 space-y-1.5">
          {locations.map(location => (
            <div key={location.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-slate-800">
                  <MapPin size={12} className="text-brand-700" />{location.name}
                  <Badge tone={location.active ? "green" : "slate"}>{location.active ? "فعال" : "غیرفعال"}</Badge>
                  <span className="font-num text-[9px] font-normal text-slate-400" dir="ltr">{location.lat.toFixed(5)}, {location.lng.toFixed(5)}</span>
                </p>
                <p className="truncate text-[9.5px] text-slate-400">
                  {location.address || "بدون آدرس"} · شعاع {toFaDigits(location.radiusM)} متر ·{" "}
                  {location.visitorIds.length ? `${toFaDigits(location.visitorIds.length)} ویزیتور اختصاصی` : "همهٔ پرسنل"}
                </p>
                {location.note && <p className="text-[9px] text-slate-400">{location.note}</p>}
              </div>
              <div className="flex gap-1">
                {canManage && (
                  <button type="button" aria-label={`ویرایش ${location.name}`} onClick={() => setEditingLocation(location)}
                    className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><PencilLine size={12} /></button>
                )}
                <a href={`https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=17/${location.lat}/${location.lng}`}
                  target="_blank" rel="noreferrer"
                  className="grid h-7 place-items-center rounded-lg border border-slate-200 px-2 text-[9.5px] font-bold text-brand-700 hover:bg-brand-50">نقشه</a>
                {canManage && (
                  <button type="button" aria-label={`حذف ${location.name}`} disabled={deleteLocation.isPending}
                    onClick={() => deleteLocation.mutate(location.id)}
                    className="grid h-7 w-7 place-items-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40"><Trash2 size={12} /></button>
                )}
              </div>
            </div>
          ))}
          {locations.length === 0 && (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 px-3 py-4 text-center">
              <p className="text-[11px] font-bold text-amber-900">هنوز هیچ مکانی تعریف نشده است.</p>
              <p className="mt-0.5 text-[9.5px] text-amber-800">بدون مکان، پرسنل ثابت نمی‌توانند ورود/خروج ثبت کنند. با «افزودن مکان» دفتر را روی نقشه مشخص کنید.</p>
            </div>
          )}
        </div>

        {/* location editor */}
        {editingLocation && (
          <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/30 p-3">
            <CardHeader title={editingLocation.id ? `ویرایش «${editingLocation.name || "مکان"}»` : "مکان جدید شرکت"} subtitle="نام، موقعیت روی نقشه و شعاع مجاز را تعیین کنید" icon={MapPin} />
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-600">نام مکان</label>
                <Input value={editingLocation.name ?? ""} aria-label="نام مکان"
                  onChange={event => setEditingLocation({ ...editingLocation, name: event.target.value })} placeholder="مثلاً دفتر فروش اصفهان" />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-600">شعاع مجاز (متر)</label>
                <Input type="number" min={30} max={3000} value={editingLocation.radiusM ?? 200} aria-label="شعاع مجاز (متر)"
                  onChange={event => setEditingLocation({ ...editingLocation, radiusM: Number(event.target.value) })} className="font-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] font-bold text-slate-600">آدرس</label>
                <Input value={editingLocation.address ?? ""} aria-label="آدرس مکان"
                  onChange={event => setEditingLocation({ ...editingLocation, address: event.target.value })} placeholder="اصفهان، خیابان…" />
              </div>
            </div>

            <div className="mt-2">
              <LocationPickerMap
                lat={Number(editingLocation.lat ?? 32.6721)}
                lng={Number(editingLocation.lng ?? 51.7005)}
                radiusM={Number(editingLocation.radiusM ?? 200)}
                onChange={next => setEditingLocation(current => ({ ...current, ...next }))}
              />
            </div>

            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-600">عرض جغرافیایی (lat)</label>
                <Input dir="ltr" className="text-left font-num" value={String(editingLocation.lat ?? "")} aria-label="عرض جغرافیایی"
                  onChange={event => setEditingLocation({ ...editingLocation, lat: Number(event.target.value) })} />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-600">طول جغرافیایی (lng)</label>
                <Input dir="ltr" className="text-left font-num" value={String(editingLocation.lng ?? "")} aria-label="طول جغرافیایی"
                  onChange={event => setEditingLocation({ ...editingLocation, lng: Number(event.target.value) })} />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 flex items-center gap-1 text-[10px] font-bold text-slate-600"><Users size={11} />محدود به ویزیتورهای خاص <span className="font-normal text-slate-400">(خالی = همهٔ پرسنل)</span></label>
                <Select multiple value={editingLocation.visitorIds ?? []} className="h-24"
                  onChange={event => setEditingLocation({ ...editingLocation, visitorIds: Array.from(event.target.selectedOptions).map(option => option.value) })}>
                  {data.visitors.map(visitor => <option key={visitor.id} value={visitor.id}>{visitor.name}</option>)}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] font-bold text-slate-600">یادداشت</label>
                <Textarea rows={2} value={editingLocation.note ?? ""} aria-label="یادداشت مکان"
                  onChange={event => setEditingLocation({ ...editingLocation, note: event.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                <input type="checkbox" checked={editingLocation.active ?? true} onChange={event => setEditingLocation({ ...editingLocation, active: event.target.checked })} className="h-4 w-4 rounded border-slate-300" />
                فعال باشد (پرسنل می‌توانند در این مکان ثبت کنند)
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={saveLocation.isPending || (editingLocation.name ?? "").trim().length < 2} onClick={() => saveLocation.mutate(editingLocation)}>
                <Save size={13} />{saveLocation.isPending ? "در حال ذخیره…" : "ذخیره مکان"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setEditingLocation(null)}>انصراف</Button>
              {(editingLocation.name ?? "").trim().length < 2 && <span className="self-center text-[9.5px] text-rose-600">نام مکان (حداقل ۲ حرف) لازم است.</span>}
            </div>
          </div>
        )}
      </Card>

      {/* ─── ۲) punch policy ─── */}
      <Card className="p-4">
        <CardHeader title="سیاست ثبت ورود و خروج" subtitle="چه روش‌هایی مجاز باشد و شعاع جغرافیایی چقدر باشد" icon={ShieldCheck} />
        <div className="mt-3 space-y-1.5">
          {TOGGLES.map(item => (
            <label key={item.key} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 transition-colors hover:border-brand-200">
              <span className="min-w-0">
                <span className="block text-[11.5px] font-bold text-slate-700">{item.label}</span>
                <span className="block text-[9.5px] leading-4 text-slate-400">{item.hint}</span>
              </span>
              <button type="button" role="switch" aria-checked={!!settings[item.key]} aria-label={item.label}
                disabled={!canManage}
                onClick={() => patchSetting(item.key, !settings[item.key])}
                className={cn("relative mt-1 h-5 w-9 shrink-0 rounded-full transition-colors", settings[item.key] ? "bg-brand-600" : "bg-slate-200", !canManage && "opacity-50")}>
                <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", settings[item.key] ? "right-[18px]" : "right-0.5")} />
              </button>
            </label>
          ))}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {RADIUS_FIELDS.map(field => (
            <div key={field.key}>
              <label className="mb-1 block text-[10px] font-bold text-slate-600">{field.label} <span className="font-normal text-slate-400">(متر)</span></label>
              <Input type="number" min={20} max={field.max} disabled={!canManage} value={String(settings[field.key] ?? "")}
                aria-label={`${field.label} (متر)`}
                onChange={event => patchSetting(field.key, Number(event.target.value))} className="font-num" />
              <p className="mt-0.5 text-[9px] leading-3.5 text-slate-400">{field.hint}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* ─── ۳) shifts ─── */}
      <Card className="p-4">
        <CardHeader title="شیفت‌ها و روزهای کاری" subtitle="ساعت ورود/خروج و مهلت تأخیر، جدا برای هر نوع پرسنل" icon={Clock3} />
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {MODES.map(mode => {
            const rule = settings.shifts?.[mode.key] ?? { workingDay: true, start: settings.shiftStart, end: settings.shiftEnd, graceMinutes: settings.graceMinutes };
            return (
              <div key={mode.key} className="rounded-xl border border-slate-100 p-2.5">
                <p className="mb-1.5 flex items-center justify-between text-[11px] font-extrabold text-slate-700">
                  {mode.label}
                  <span className="font-num text-[9px] font-bold text-slate-400" dir="ltr">{rule.start}–{rule.end}</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <BusinessTimeInput label="شروع شیفت" value={rule.start} disabled={!canManage} min="04:00" max="12:00" onChange={value => patchShift(mode.key, { start: value })} />
                  <BusinessTimeInput label="پایان شیفت" value={rule.end} disabled={!canManage} min="10:00" max="23:00" onChange={value => patchShift(mode.key, { end: value })} />
                </div>
                <div className="mt-2">
                  <label className="mb-1 block text-[10px] font-bold text-slate-600">مهلت تأخیر (دقیقه)</label>
                  <Input type="number" min={0} max={120} disabled={!canManage} value={String(rule.graceMinutes)}
                    aria-label={`مهلت تأخیر (دقیقه) — ${mode.label}`}
                    onChange={event => patchShift(mode.key, { graceMinutes: Number(event.target.value) })} className="font-num" />
                  <p className="mt-0.5 text-[9px] leading-3.5 text-slate-400">ورود تا این مدت بعد از شروع شیفت، تأخیر حساب نمی‌شود. ورود دیرتر ⇒ تأخیر با تعداد دقیقه ثبت می‌شود.</p>
                </div>
                <label className="mt-2 flex items-center gap-2 text-[10.5px] font-semibold text-slate-600">
                  <input type="checkbox" disabled={!canManage} checked={rule.workingDay}
                    onChange={event => patchShift(mode.key, { workingDay: event.target.checked })} className="h-4 w-4 rounded border-slate-300" />
                  این نوع پرسنل در روزهای کاری هفته شیفت دارد
                </label>
              </div>
            );
          })}
        </div>

        <div className="mt-3 rounded-xl border border-slate-100 p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700"><CalendarOff size={12} className="text-brand-700" />روزهای تعطیل هفته</p>
          <p className="mt-0.5 text-[9px] text-slate-400">روزهای انتخاب‌شده جزو روزهای کاری گزارش و ساعت موظفی حساب نمی‌شوند؛ ثبت در آن‌ها هم لازم نیست.</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {WEEKDAYS.map(day => {
              const selected = weekendDays.includes(day);
              return (
                <button key={day} type="button" disabled={!canManage} onClick={() => toggleWeekend(day)}
                  aria-pressed={selected}
                  className={cn("rounded-lg border px-2.5 py-1 text-[10px] font-bold transition-colors",
                    selected ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-500 hover:bg-slate-50",
                    !canManage && "opacity-60")}>
                  {DAY_LABEL[day] ?? day} {selected ? "— تعطیل" : ""}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* ─── ۴) lateness / absence / overtime ─── */}
      <Card className="p-4">
        <CardHeader title="قوانین تأخیر، غیبت و اضافه‌کاری" subtitle="همین اعداد، مبنای محاسبهٔ گزارش روزانه و ماهانه‌اند" icon={Timer} />
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {RULE_FIELDS.map(field => (
            <div key={field.key}>
              <label className="mb-1 block text-[10px] font-bold text-slate-600">{field.label} <span className="font-normal text-slate-400">(دقیقه)</span></label>
              <Input type="number" min={30} max={field.max} step={15} disabled={!canManage} value={String(settings[field.key] ?? "")}
                aria-label={`${field.label} (دقیقه)`}
                onChange={event => patchSetting(field.key, Number(event.target.value))} className="font-num" />
              <p className="mt-0.5 text-[9px] leading-3.5 text-slate-400">{field.hint}</p>
            </div>
          ))}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[10px] font-bold text-slate-600">مهلت «خروج زودتر» <span className="font-normal text-slate-400">(دقیقه)</span></label>
            <Input type="number" min={0} max={120} step={5} disabled={!canManage} value={String(settings.earlyGraceMinutes ?? settings.graceMinutes)}
              aria-label="مهلت خروج زودتر (دقیقه)"
              onChange={event => patchSetting("earlyGraceMinutes", Number(event.target.value))} className="font-num" />
            <p className="mt-0.5 text-[9px] leading-3.5 text-slate-400">
              خروج تا این مدت پیش از پایان شیفت، «خروج زودتر» ثبت نمی‌شود. مستقل از مهلت تأخیر است (مثلاً تأخیر ۱۰ دقیقه، خروج زودتر ۳۰ دقیقه).
            </p>
          </div>
        </div>
        <div className="mt-2 grid gap-1.5 text-[10px] text-slate-600 sm:grid-cols-2">
          <p className="rounded-lg bg-slate-50 px-2.5 py-2">
            <b>ساعت موظفی روز:</b> {fmtHours(settings.standardDailyMinutes)} · <b>اضافه‌کاری پس از:</b> {fmtHours(settings.overtimeAfterMinutes)}
          </p>
          <p className="rounded-lg bg-slate-50 px-2.5 py-2">
            <b>غیبت:</b> {settings.absenceCountsWhenNoPunch ? "روز کاری بدون ثبت، غایب شمرده می‌شود" : "فقط ثبت ناقص گزارش می‌شود"} ·
            <b> خروج زودتر:</b> بیش از {toFaDigits(settings.earlyGraceMinutes ?? settings.graceMinutes)} دقیقه قبل از پایان شیفت
          </p>
        </div>
        {canManage && (
          <div className="mt-3 flex justify-end">
            <Button size="sm" disabled={!dirty || saveSettings.isPending} onClick={() => saveSettings.mutate(settings)}>
              <Save size={13} />{saveSettings.isPending ? "در حال ذخیره…" : "ذخیره تنظیمات"}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

export default AttendanceSettingsPanel;
