"use client";

import { useState } from "react";
import Link from "next/link";
import { businessTimeToIso } from "@/lib/visit-planning";
import { tehranDateKey } from "@/lib/attendance";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, CheckCircle2, ClipboardCheck, MapPin, Phone, PlayCircle, ShoppingCart, UserRound } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, DemoBadge, Input, Modal, Select, Spinner, Textarea, useToast } from "@/components/ui";
import { formatJalali, formatToman } from "@/lib/format";
import { ORDER_STATUS_LABELS, VISIT_STATUS_LABELS, type Customer, type Order, type User, type Visit } from "@/lib/types";
import { VisitFormFillModal } from "@/components/visits/VisitFormFillModal";

type VisitDetail = Visit & { customer: Customer | null; visitor: User | null; order: Order | null };
const RESULTS = ["سفارش ثبت شد", "پیش‌نویس سفارش ثبت شد", "نیاز به پیگیری", "عدم نیاز به خرید", "مشتری در دسترس نبود", "سایر"];

export default function VisitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const [result, setResult] = useState("");
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [missedOpen, setMissedOpen] = useState(false);
  const query = useQuery({ queryKey: ["visit", id], queryFn: () => api.get<VisitDetail>(`/visits/${id}`).then(r => r.data) });
  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/visits/${id}`, body),
    onSuccess: (_, body) => {
      toast(body.status === "completed" ? "نتیجهٔ ویزیت ثبت شد" : body.status === "missed" ? "عدم مراجعه ثبت شد" : "ویزیت شروع شد", "success");
      setMissedOpen(false);
      void qc.invalidateQueries({ queryKey: ["visit", id] });
      void qc.invalidateQueries({ queryKey: ["visits-all"] });
      void qc.invalidateQueries({ queryKey: ["visitor-dashboard"] });
      void qc.invalidateQueries({ queryKey: ["customer"] });
      void qc.invalidateQueries({ queryKey: ["tasks-all"] });
    },
    onError: error => toast(error instanceof Error ? error.message : "ثبت تغییرات ممکن نشد", "error"),
  });
  if (query.isLoading) return <Spinner label="در حال دریافت ویزیت…" />;
  if (query.isError || !query.data) return <Card className="p-6 text-center"><p className="text-sm text-slate-700">دریافت ویزیت ممکن نشد.</p><Button className="mt-4" variant="secondary" onClick={() => void query.refetch()}>تلاش دوباره</Button></Card>;
  const visit = query.data;
  const customer = visit.customer;
  const canStart = visit.status === "planned" || visit.status === "assigned";
  const inProgress = visit.status === "in_progress";
  const completed = visit.status === "completed";
  const followUpDueAt = dueDate ? businessTimeToIso(dueDate, "12:00") : null;
  const orderLink = `/orders/new?customer=${encodeURIComponent(visit.customerId)}&visit=${encodeURIComponent(visit.id)}&visitor=${encodeURIComponent(visit.visitorId)}`;
  return <div className="mx-auto max-w-5xl space-y-4 pb-4">
    <div className="flex items-center justify-between"><Link href="/dashboard" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-slate-600 hover:text-brand-700"><ArrowRight size={16} />برنامهٔ روز</Link><DemoBadge /></div>
    <section className="rounded-2xl bg-gradient-to-l from-[#123b30] to-[#276e54] p-5 text-white shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold text-emerald-100">ویزیت مشتری · {formatJalali(visit.plannedAt, true)}</p><h1 className="mt-2 text-xl font-extrabold sm:text-2xl">{customer?.name ?? "مشتری"}</h1><p className="mt-2 text-sm text-emerald-50/80">{visit.purpose}</p></div><Badge tone={completed ? "green" : inProgress ? "sky" : "amber"}>{VISIT_STATUS_LABELS[visit.status]}</Badge></div>
      <div className="mt-5 flex flex-wrap gap-2">
        {customer?.phones[0] && <a href={`tel:${customer.phones[0]}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-4 text-sm font-bold hover:bg-white/20"><Phone size={16} />تماس</a>}
        <Link href={`/customers/${visit.customerId}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-4 text-sm font-bold hover:bg-white/20"><UserRound size={16} />پروندهٔ مشتری</Link>
      </div>
      {customer?.address && <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-emerald-50/80"><MapPin size={15} className="mt-1 shrink-0" />{customer.address}</p>}
    </section>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,.75fr)]">
      <div className="space-y-4">
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><ClipboardCheck size={20} /></span><div><h2 className="font-extrabold text-slate-800">۱. مراجعه به مشتری</h2><p className="mt-1 text-xs leading-6 text-slate-500">پس از رسیدن، ویزیت را شروع کنید. موقعیت ثبت‌شده در این دمو شبیه‌سازی‌شده است.</p></div></div>
          {canStart && <div className="mt-4 flex flex-wrap gap-2"><Button className="w-full sm:w-auto" disabled={update.isPending} onClick={() => update.mutate({ status: "in_progress" })}><PlayCircle size={16} />شروع ویزیت</Button><Button variant="secondary" className="w-full sm:w-auto" disabled={update.isPending} onClick={() => setMissedOpen(true)}>مراجعه انجام نشد</Button></div>}
          {(inProgress || completed) && <p className="mt-4 flex items-center gap-2 text-sm font-bold text-emerald-700"><CheckCircle2 size={16} />{completed ? "ویزیت تکمیل شده است" : "ویزیت شروع شده است"}</p>}
          {!canStart && !inProgress && !completed && <p className="mt-3 text-sm text-slate-500">این ویزیت در وضعیت {VISIT_STATUS_LABELS[visit.status]} است.</p>}
        </Card>
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><ShoppingCart size={20} /></span><div><h2 className="font-extrabold text-slate-800">۲. سفارش مشتری <span className="text-xs font-normal text-slate-400">(اختیاری)</span></h2><p className="mt-1 text-xs leading-6 text-slate-500">در صورت خرید، سفارش را برای همین مشتری و ویزیت ثبت کنید.</p></div></div>
          {visit.order ? <Link href={`/orders/${visit.order.id}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-sm font-bold text-emerald-800">مشاهدهٔ سفارش {visit.order.code} · {ORDER_STATUS_LABELS[visit.order.status]} · {formatToman(visit.order.total, true)}</Link> : inProgress ? <Link href={orderLink} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-400 px-4 text-sm font-extrabold text-emerald-950 hover:bg-amber-300"><ShoppingCart size={16} />ثبت سفارش برای این ویزیت</Link> : <p className="mt-3 text-xs text-slate-400">{completed ? "سفارشی به این ویزیت متصل نشده است." : "پس از شروع ویزیت می‌توانید سفارش ثبت کنید."}</p>}
        </Card>
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><CheckCircle2 size={20} /></span><div><h2 className="font-extrabold text-slate-800">۳. ثبت نتیجه و پایان ویزیت</h2><p className="mt-1 text-xs leading-6 text-slate-500">نتیجه را انتخاب کنید و در صورت نیاز، پیگیری بعدی را برنامه‌ریزی کنید.</p></div></div>
          {inProgress && <div className="mt-4 space-y-3">
            <label className="block text-xs font-bold text-slate-700">نتیجهٔ مراجعه <span className="text-rose-600">*</span><Select className="mt-1" value={result} onChange={e => setResult(e.target.value)}><option value="">انتخاب نتیجه…</option>{RESULTS.map(r => <option key={r} disabled={(r === "سفارش ثبت شد" && (!visit.order || ["draft", "cancelled", "rejected"].includes(visit.order.status))) || (r === "پیش‌نویس سفارش ثبت شد" && visit.order?.status !== "draft")}>{r}</option>)}</Select></label>
            <label className="block text-xs font-bold text-slate-700">یادداشت <span className="font-normal text-slate-400">(اختیاری)</span><Textarea className="mt-1" maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="نیاز مشتری یا توافق انجام‌شده…" /></label>
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={followUp} onChange={e => setFollowUp(e.target.checked)} className="h-4 w-4 accent-emerald-700" />این مشتری نیاز به پیگیری دارد</label>
            {followUp && <label className="block text-xs font-bold text-slate-700">تاریخ پیگیری *<Input type="date" className="mt-1" dir="ltr" value={dueDate} onChange={e => setDueDate(e.target.value)} /><span className="mt-1 block font-normal leading-5 text-slate-500">با پایان ویزیت، یک وظیفهٔ پیگیری برای شما ساخته می‌شود.</span></label>}
            <Button className="w-full sm:w-auto" disabled={!result || (followUp && !followUpDueAt) || update.isPending} onClick={() => update.mutate({ status: "completed", result, notes: notes.trim(), followUpRequired: followUp, ...(followUp && followUpDueAt ? { followUpDueAt } : {}) })}><CheckCircle2 size={16} />ثبت نتیجه و پایان ویزیت</Button>
          </div>}
          {completed && <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-900"><p><b>نتیجه:</b> {visit.result || "ثبت نشده"}</p>{visit.notes && <p className="mt-1"><b>یادداشت:</b> {visit.notes}</p>}{visit.followUpRequired && <p className="mt-1">این مراجعه نیاز به پیگیری دارد. <Link className="font-bold underline" href="/tasks">مشاهدهٔ وظایف</Link></p>}<Link href="/my-route" className="mt-3 inline-flex min-h-11 items-center font-bold text-brand-800 underline">بازگشت به مسیر امروز</Link></div>}
          {!inProgress && !completed && <p className="mt-3 text-xs text-slate-400">پس از شروع ویزیت، فرم ثبت نتیجه فعال می‌شود.</p>}
        </Card>
      </div>
      <div className="space-y-4">
        <Card className="p-4"><h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-800"><CalendarClock size={17} className="text-brand-700" />اطلاعات مراجعه</h2><dl className="mt-3 space-y-3 text-xs text-slate-500"><div className="flex justify-between gap-2"><dt>زمان برنامه</dt><dd className="font-bold text-slate-700">{formatJalali(visit.plannedAt, true)}</dd></div><div className="flex justify-between gap-2"><dt>ویزیتور</dt><dd className="font-bold text-slate-700">{visit.visitor?.name ?? "—"}</dd></div><div className="flex justify-between gap-2"><dt>مانده‌حساب نمایشی</dt><dd className="font-bold text-slate-700">{customer ? formatToman(customer.outstandingBalance, true) : "—"}</dd></div></dl></Card>
        <Card className="p-4"><h2 className="text-sm font-extrabold text-slate-800">گزارش تکمیلی</h2><p className="mt-2 text-xs leading-6 text-slate-500">در صورت نیاز، فرم جزئیات ویزیت را جداگانه تکمیل کنید.</p><Button variant="secondary" className="mt-3 w-full" disabled={!inProgress && !completed} onClick={() => setFormOpen(true)}>باز کردن فرم گزارش</Button></Card>
      </div>
    </div>
    <Link href={`/visit-planner?date=${tehranDateKey(new Date(visit.plannedAt))}`} className="inline-flex min-h-11 items-center text-xs font-bold text-brand-700 underline">مشاهدهٔ این روز در تقویم جامع</Link>
    <RelatedDocuments kind="visit" id={id} />
    <Modal open={missedOpen} onClose={() => setMissedOpen(false)} title="ثبت عدم مراجعه" footer={<><Button variant="secondary" onClick={() => setMissedOpen(false)}>انصراف</Button><Button variant="danger" disabled={update.isPending} onClick={() => update.mutate({ status: "missed" })}>ثبت عدم مراجعه</Button></>}><p className="text-sm leading-6 text-slate-600">این ویزیت به‌عنوان مراجعه‌نشده ثبت شود؟ اگر مراجعه انجام شده، از گزینهٔ شروع ویزیت استفاده کنید.</p></Modal>
    <VisitFormFillModal onClose={() => setFormOpen(false)} visit={formOpen ? { id: visit.id, customerId: visit.customerId, customerName: customer?.name } : null} />
  </div>;
}
