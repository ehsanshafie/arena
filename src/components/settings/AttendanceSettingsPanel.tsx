"use client";
// ─── تنظیمات حضور و غیاب ───
// Two things a general manager must be able to change without a deploy:
//   1. the policy (which punch types are allowed, radii, grace, overtime threshold, shift clock)
//   2. the fixed places (دفتر فروش، انبار، شعبه) and who may punch there
// Everything is stored server-side via /attendance/settings so every device agrees.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, MapPin, PencilLine, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, CardHeader, Input, Select, Skeleton, Textarea, useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import { BusinessTimeInput } from "@/components/ui/BusinessTimeInput";
import type { AttendanceSettings, WorkLocation } from "@/lib/types";

type Visitor = { id: string; name: string; initials: string; avatarColor: string };
type Payload = { settings: AttendanceSettings; locations: WorkLocation[]; visitors: Visitor[]; canManage: boolean };

const POLICY_FIELDS: Array<{ key: keyof AttendanceSettings; label: string; hint: string; unit: string; min: number; max: number }> = [
  { key: "visitRadiusM", label: "شعاع مجاز ویزیت", hint: "فاصلهٔ مجاز از فروشگاه برنامهٔ روز", unit: "متر", min: 30, max: 3000 },
  { key: "officeRadiusM", label: "شعاع مجاز دفتر / مکان ثابت", hint: "فاصلهٔ مجاز از درِ محل ثابت", unit: "متر", min: 30, max: 3000 },
  { key: "maxAccuracyM", label: "حداکثر خطای GPS", hint: "دقت پایین‌تر از این مقدار پذیرفته نمی‌شود", unit: "متر", min: 20, max: 2000 },
  { key: "graceMinutes", label: "مهلت تأخیر", hint: "تا این مدت بعد از شروع شیفت، تأخیر ثبت نمی‌شود", unit: "دقیقه", min: 0, max: 120 },
  { key: "standardDailyMinutes", label: "ساعت استاندارد روزانه", hint: "مبنای محاسبهٔ تعهد و کسری ساعت", unit: "دقیقه", min: 240, max: 720 },
  { key: "overtimeAfterMinutes", label: "آستانهٔ اضافه‌کاری", hint: "بیش از این مدت در روز، اضافه‌کاری محاسبه می‌شود", unit: "دقیقه", min: 240, max: 960 },
];

const TOGGLES: Array<{ key: keyof AttendanceSettings; label: string; hint: string }> = [
  { key: "allowVisitPunch", label: "ثبت در محل ویزیت‌های برنامهٔ روز", hint: "ویزیتور در هر یک از فروشگاه‌های همان روز می‌تواند ثبت کند" },
  { key: "allowOfficePunch", label: "ثبت در دفتر / مکان‌های ثابت", hint: "برای مراجعهٔ اداری، تحویل کالا یا روزهایی که مسیر ندارد" },
  { key: "fixedStaffUseOffice", label: "پرسنل ثابت هم از مکان‌های ثابت استفاده کنند", hint: "اگر خاموش باشد، فقط مکان پیش‌فرض (اولین مکان فعال) معتبر است" },
  { key: "allowWithoutGps", label: "اجازهٔ ثبت بدون GPS (با تأیید مدیر)", hint: "برای دستگاه‌های قدیمی؛ همهٔ این ثبت‌ها در گزارش برچسب می‌خورند" },
];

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

  const saveSettings = useMutation({
    mutationFn: (payload: AttendanceSettings) => api.post<AttendanceSettings>("/attendance/settings", { action: "saveSettings", settings: payload }),
    onSuccess: () => {
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: ["attendance-settings"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-all"] });
      toast("سیاست حضور و غیاب ذخیره شد", "success");
    },
    onError: error => toast(error instanceof Error ? error.message : "ذخیره انجام نشد", "error"),
  });

  const saveLocation = useMutation({
    mutationFn: (location: Partial<WorkLocation>) => api.post<WorkLocation>("/attendance/settings", { action: "saveLocation", location }),
    onSuccess: () => {
      setEditingLocation(null);
      queryClient.invalidateQueries({ queryKey: ["attendance-settings"] });
      toast("مکان ثبت ذخیره شد", "success");
    },
    onError: error => toast(error instanceof Error ? error.message : "مکان ذخیره نشد", "error"),
  });

  const deleteLocation = useMutation({
    mutationFn: (id: string) => api.post("/attendance/settings", { action: "deleteLocation", id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance-settings"] });
      toast("مکان حذف شد", "success");
    },
    onError: error => toast(error instanceof Error ? error.message : "حذف نشد", "error"),
  });

  if (query.isLoading) return <div className="space-y-2"><Skeleton className="h-40" /><Skeleton className="h-56" /></div>;
  if (!settings || !data) return <Card className="p-4 text-[11px] text-rose-700">تنظیمات حضور بارگذاری نشد.</Card>;

  const patch = (key: keyof AttendanceSettings, value: number | string | boolean) => setDraft({ ...settings, [key]: value });
  const dirty = !!draft;

  return (
    <div className="space-y-2.5">
      {/* ─── Policy ─── */}
      <Card className="p-4">
        <CardHeader title="سیاست ثبت حضور" subtitle="این تنظیمات همهٔ دستگاه‌ها را هم‌زمان تغییر می‌دهد و مبنای محاسبهٔ گزارش مدیریتی است" icon={ShieldCheck}
          action={data.canManage ? <Button size="sm" disabled={!dirty || saveSettings.isPending} onClick={() => saveSettings.mutate(settings)}><Save size={13} />{saveSettings.isPending ? "در حال ذخیره…" : "ذخیره"}</Button> : <Badge tone="slate">فقط نمایش</Badge>} />

        <div className="mt-3 space-y-1.5">
          {TOGGLES.map(item => (
            <label key={item.key} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 transition-colors hover:border-brand-200">
              <span className="min-w-0">
                <span className="block text-[11.5px] font-bold text-slate-700">{item.label}</span>
                <span className="block text-[9.5px] leading-4 text-slate-400">{item.hint}</span>
              </span>
              <button type="button" role="switch" aria-checked={!!settings[item.key]} aria-label={item.label}
                disabled={!data.canManage}
                onClick={() => patch(item.key, !settings[item.key])}
                className={cn("relative mt-1 h-5 w-9 shrink-0 rounded-full transition-colors", settings[item.key] ? "bg-brand-600" : "bg-slate-200", !data.canManage && "opacity-50")}>
                <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", settings[item.key] ? "right-[18px]" : "right-0.5")} />
              </button>
            </label>
          ))}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {POLICY_FIELDS.map(field => (
            <div key={field.key}>
              <label className="mb-1 block text-[10px] font-bold text-slate-600">{field.label} <span className="text-[9px] font-normal text-slate-400">({field.unit})</span></label>
              <Input type="number" min={field.min} max={field.max} disabled={!data.canManage}
                value={String(settings[field.key] ?? "")}
                onChange={event => patch(field.key, Number(event.target.value))} className="font-num" />
              <p className="mt-0.5 text-[9px] leading-3.5 text-slate-400">{field.hint}</p>
            </div>
          ))}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {([["shiftStart", "شروع شیفت پیش‌فرض"], ["shiftEnd", "پایان شیفت پیش‌فرض"]] as const).map(([key, label]) => (
            <div key={key}>
              <BusinessTimeInput label={label} value={String(settings[key])} disabled={!data.canManage}
                min="05:00" max="23:00" onChange={value => patch(key, value)} />
            </div>
          ))}
        </div>
      </Card>

      {/* ─── Fixed locations ─── */}
      <Card className="p-4">
        <CardHeader title="مکان‌های ثابت ثبت حضور" subtitle="دفتر فروش، انبار یا شعبه‌ها — ویزیتور می‌تواند در این مکان‌ها هم ثبت کند" icon={Building2}
          action={data.canManage ? <Button size="sm" variant="secondary" onClick={() => setEditingLocation({ name: "", address: "", lat: 32.6721, lng: 51.7005, radiusM: settings.officeRadiusM, active: true, visitorIds: [], note: "" })}><Plus size={13} />مکان جدید</Button> : undefined} />

        <div className="mt-3 space-y-1.5">
          {data.locations.map(location => (
            <div key={location.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-800">
                  <MapPin size={12} className="text-brand-700" />{location.name}
                  <Badge tone={location.active ? "green" : "slate"}>{location.active ? "فعال" : "غیرفعال"}</Badge>
                </p>
                <p className="truncate text-[9.5px] text-slate-400">{location.address || "بدون آدرس"} · شعاع {toFaDigits(location.radiusM)} متر · {location.visitorIds.length ? `${toFaDigits(location.visitorIds.length)} ویزیتور اختصاصی` : "همهٔ پرسنل"}</p>
                {location.note && <p className="text-[9px] text-slate-400">{location.note}</p>}
              </div>
              {data.canManage && (
                <div className="flex gap-1">
                  <button type="button" aria-label={`ویرایش ${location.name}`} onClick={() => setEditingLocation(location)} className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><PencilLine size={12} /></button>
                  <button type="button" aria-label={`حذف ${location.name}`} disabled={location.id === "loc-hq" || deleteLocation.isPending}
                    title={location.id === "loc-hq" ? "مکان پیش‌فرض قابل حذف نیست" : undefined}
                    onClick={() => deleteLocation.mutate(location.id)} className="grid h-7 w-7 place-items-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40"><Trash2 size={12} /></button>
                </div>
              )}
            </div>
          ))}
          {data.locations.length === 0 && <p className="py-4 text-center text-[10.5px] text-slate-400">هنوز مکانی تعریف نشده است.</p>}
        </div>
      </Card>

      {editingLocation && (
        <Card className="border-brand-200 p-4">
          <CardHeader title={editingLocation.id ? "ویرایش مکان" : "مکان ثابت جدید"} subtitle="مختصات دقیق و شعاع را وارد کنید؛ ثبت فقط داخل این محدوده پذیرفته می‌شود" icon={MapPin} />
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div><label className="mb-1 block text-[10px] font-bold text-slate-600">نام مکان</label>
              <Input value={editingLocation.name ?? ""} onChange={event => setEditingLocation({ ...editingLocation, name: event.target.value })} placeholder="مثلاً دفتر فروش اصفهان" /></div>
            <div><label className="mb-1 block text-[10px] font-bold text-slate-600">شعاع مجاز (متر)</label>
              <Input type="number" min={30} max={3000} value={editingLocation.radiusM ?? 200} onChange={event => setEditingLocation({ ...editingLocation, radiusM: Number(event.target.value) })} className="font-num" /></div>
            <div className="sm:col-span-2"><label className="mb-1 block text-[10px] font-bold text-slate-600">آدرس</label>
              <Input value={editingLocation.address ?? ""} onChange={event => setEditingLocation({ ...editingLocation, address: event.target.value })} /></div>
            <div><label className="mb-1 block text-[10px] font-bold text-slate-600">عرض جغرافیایی (lat)</label>
              <Input dir="ltr" className="text-left font-num" value={String(editingLocation.lat ?? "")} onChange={event => setEditingLocation({ ...editingLocation, lat: Number(event.target.value) })} /></div>
            <div><label className="mb-1 block text-[10px] font-bold text-slate-600">طول جغرافیایی (lng)</label>
              <Input dir="ltr" className="text-left font-num" value={String(editingLocation.lng ?? "")} onChange={event => setEditingLocation({ ...editingLocation, lng: Number(event.target.value) })} /></div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-bold text-slate-600">محدود به ویزیتورهای خاص <span className="font-normal text-slate-400">(خالی = برای همه)</span></label>
              <Select multiple value={editingLocation.visitorIds ?? []} className="h-24"
                onChange={event => setEditingLocation({ ...editingLocation, visitorIds: Array.from(event.target.selectedOptions).map(option => option.value) })}>
                {data.visitors.map(visitor => <option key={visitor.id} value={visitor.id}>{visitor.name}</option>)}
              </Select>
            </div>
            <div className="sm:col-span-2"><label className="mb-1 block text-[10px] font-bold text-slate-600">یادداشت</label>
              <Textarea rows={2} value={editingLocation.note ?? ""} onChange={event => setEditingLocation({ ...editingLocation, note: event.target.value })} /></div>
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
              <input type="checkbox" checked={editingLocation.active ?? true} onChange={event => setEditingLocation({ ...editingLocation, active: event.target.checked })} className="h-4 w-4 rounded border-slate-300" />
              فعال باشد
            </label>
          </div>
          <div className="mt-3 flex gap-2">
            <Button size="sm" disabled={saveLocation.isPending || (editingLocation.name ?? "").trim().length < 2} onClick={() => saveLocation.mutate(editingLocation)}><Save size={13} />ذخیره مکان</Button>
            <Button size="sm" variant="secondary" onClick={() => setEditingLocation(null)}>انصراف</Button>
          </div>
        </Card>
      )}
    </div>
  );
}

export default AttendanceSettingsPanel;
