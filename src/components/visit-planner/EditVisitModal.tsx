"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api, ApiError } from "@/infrastructure/api/client";
import { tehranDateKey } from "@/lib/attendance";
import { toFaDigits } from "@/lib/format";
import { jalaliMonth, jalaliMonthDays } from "@/lib/visit-planning";
import { Button, Modal, useToast } from "@/components/ui";

export interface EditableVisit { visitId: string; title: string; at: string; purpose: string }
type Change = { action: "reschedule"; date: string; time: string; purpose: string; expectedPlannedAt: string; requestId: string } | { action: "cancel"; expectedPlannedAt: string; requestId: string };
const months = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
export function EditVisitModal({ visit, timezone, onClose }: { visit: EditableVisit; timezone: string; onClose: () => void }) {
  const initialDate = tehranDateKey(new Date(visit.at));
  const [date, setDate] = useState(initialDate);
  const [month, setMonth] = useState(() => { const j = jalaliMonth(initialDate); return { year: j.jy, month: j.jm }; });
  const [time, setTime] = useState(() => new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(visit.at)));
  const [purpose, setPurpose] = useState(visit.purpose);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<Change | null>(null);
  const qc = useQueryClient(), toast = useToast();
  const mutation = useMutation({
    mutationFn: (change: Change) => api.patch(`/visit-planner/visits/${visit.visitId}`, change),
    onSuccess: (_, change) => { pending.current = null; setUncertain(false); ["calendar-overview", "visit-planner", "visits-all", "visit", "visitor-dashboard", "routes-all", "customer"].forEach(key => void qc.invalidateQueries({ queryKey: [key] })); toast(change.action === "cancel" ? "ویزیت لغو شد" : "برنامهٔ مراجعه تغییر کرد", "success"); onClose(); },
    onError: e => { const ambiguous = !(e instanceof ApiError) || e.status === 0 || e.status >= 500; setUncertain(ambiguous); if (!ambiguous) pending.current = null; setError(e instanceof Error ? e.message : "ثبت تغییرات ممکن نشد"); },
  });
  const locked = mutation.isPending || uncertain;
  const submit = (action: "cancel" | "reschedule") => {
    if (!pending.current) {
      const common = { expectedPlannedAt: visit.at, requestId: `edit-${crypto.randomUUID()}` };
      pending.current = action === "cancel" ? { action, ...common } : { action, date, time, purpose: purpose.trim(), ...common };
    }
    mutation.mutate(pending.current);
  };
  const grid = jalaliMonthDays(month.year, month.month), selected = jalaliMonth(date);
  const moveMonth = (direction: number) => { const total = month.year * 12 + month.month - 1 + direction; setMonth({ year: Math.floor(total / 12), month: total % 12 + 1 }); };
  return <Modal open title={`تغییر برنامهٔ ${visit.title}`} onClose={() => { if (!locked) onClose(); }} size="lg" footer={<><Button variant="secondary" disabled={locked} onClick={onClose}>بازگشت</Button>{uncertain ? <Button disabled={mutation.isPending} onClick={() => submit(pending.current!.action)}>تلاش دوباره با همین تغییر</Button> : <Button disabled={mutation.isPending || !time || purpose.trim().length < 2} onClick={() => submit("reschedule")}>ذخیرهٔ زمان و هدف</Button>}</>}>
    <div className="space-y-4"><p className="text-xs leading-6 text-slate-600">تاریخ و ساعت جدید را انتخاب کنید. ترتیب مقصدهای دارای ویزیت با ساعت جدید هماهنگ می‌شود؛ مقصدهای بدون ساعت جای خود را حفظ می‌کنند. فقط ویزیت شروع‌نشده و بدون سفارش قابل تغییر است.</p>
      <div className="rounded-xl border border-slate-200 p-3"><div className="flex items-center justify-between"><b className="text-sm text-slate-800">{months[month.month - 1]} {toFaDigits(month.year)}</b><div className="flex"><button type="button" disabled={locked} aria-label="ماه قبل در ویرایش" onClick={() => moveMonth(-1)} className="grid h-10 w-10 place-items-center"><ChevronRight size={18} /></button><button type="button" disabled={locked} aria-label="ماه بعد در ویرایش" onClick={() => moveMonth(1)} className="grid h-10 w-10 place-items-center"><ChevronLeft size={18} /></button></div></div><div className="grid grid-cols-7 text-center">{["ش", "ی", "د", "س", "چ", "پ", "ج"].map((day, i) => <span key={i} className="py-2 text-xs text-slate-500">{day}</span>)}{grid.cells.map(day => { const j = jalaliMonth(day); return <button key={day} type="button" disabled={locked} aria-label={`انتخاب ${toFaDigits(j.jy)}/${toFaDigits(j.jm)}/${toFaDigits(j.jd)}`} aria-pressed={day === date} onClick={() => { setDate(day); setMonth({ year: j.jy, month: j.jm }); }} className={`min-h-10 rounded-lg text-sm ${day === date ? "bg-brand-700 font-bold text-white" : j.jm === month.month ? "text-slate-700 hover:bg-slate-100" : "text-slate-300"}`}>{toFaDigits(j.jd)}</button>; })}</div></div>
      <p className="text-xs font-bold text-slate-700">تاریخ انتخاب‌شده: {toFaDigits(selected.jd)} {months[selected.jm - 1]} {toFaDigits(selected.jy)}</p><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold text-slate-700">ساعت به وقت {timezone}<input aria-label="ساعت جدید" type="time" dir="ltr" value={time} disabled={locked} onChange={e => setTime(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-bold text-slate-700">هدف مراجعه<input aria-label="هدف مراجعه" maxLength={120} value={purpose} disabled={locked} onChange={e => setPurpose(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label></div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs leading-6 text-rose-700">{error} {uncertain && "نتیجهٔ درخواست مشخص نیست؛ با همین دکمه دوباره تلاش کنید."}</p>}
      {!locked && <div className="rounded-lg border border-rose-100 p-3">{confirmCancel ? <div className="flex flex-wrap items-center gap-2"><p className="w-full text-xs leading-5 text-rose-700">ویزیت لغو و مقصد، در صورت نداشتن ویزیت دیگر، از مسیر این روز حذف می‌شود. ادامه می‌دهید؟</p><Button variant="danger" disabled={mutation.isPending} onClick={() => submit("cancel")}>بله، لغو ویزیت</Button><Button variant="secondary" onClick={() => setConfirmCancel(false)}>انصراف</Button></div> : <button type="button" className="min-h-10 text-xs font-bold text-rose-700 underline" onClick={() => setConfirmCancel(true)}>لغو این ویزیت</button>}</div>}
    </div>
  </Modal>;
}
