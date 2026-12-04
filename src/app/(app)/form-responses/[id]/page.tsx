"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/infrastructure/api/client";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { Card, Spinner, DemoBadge } from "@/components/ui";
import { formatJalali, toFaDigits } from "@/lib/format";
import { isValidImageDataUrl } from "@/lib/visit-forms";
import type { VisitFormResponse, CustomFieldValue } from "@/lib/types";

function Answer({value}: {value: CustomFieldValue}) {
  // Images are validated data URLs captured with the response, not remote assets.
  // eslint-disable-next-line @next/next/no-img-element
  if (typeof value === "string" && isValidImageDataUrl(value)) return <img src={value} alt="تصویر یا امضای ثبت‌شده" className="max-h-56 max-w-full rounded-lg object-contain" />;
  if (Array.isArray(value)) return <pre className="whitespace-pre-wrap break-words text-xs" dir="auto">{JSON.stringify(value, null, 2)}</pre>;
  return <span className="whitespace-pre-wrap break-words">{value == null || value === "" ? "—" : typeof value === "boolean" ? (value ? "بله" : "خیر") : String(value)}</span>;
}
export default function FormResponsePage() {
  const {id} = useParams<{id:string}>();
  const q = useQuery({queryKey:["form-response",id],queryFn:()=>api.get<VisitFormResponse>(`/visit-form-responses/${encodeURIComponent(id)}`).then(r=>r.data)});
  if(q.isLoading) return <Spinner label="در حال دریافت پاسخ…"/>;
  if(q.isError || !q.data) return <Card className="p-5"><p role="alert">پاسخ یافت نشد یا در محدودهٔ دسترسی شما نیست.</p><Link href="/visits" className="text-brand-700 underline">بازگشت به ویزیت‌ها</Link></Card>;
  const r=q.data, fields=r.formSnapshot?.fields;
  return <div className="mx-auto max-w-6xl space-y-4"><div className="flex items-center justify-between"><Link href={r.visitId ? `/visits/${encodeURIComponent(r.visitId)}` : "/visits"} className="inline-flex min-h-11 items-center font-bold text-brand-700">← بازگشت به ویزیت</Link><DemoBadge/></div>
    <Card className="p-5"><h1 className="text-xl font-extrabold">{r.formSnapshot?.name ?? "پاسخ فرم ویزیت"}</h1><p className="mt-2 text-xs text-slate-500">نسخهٔ {toFaDigits(r.formVersion)} · {formatJalali(r.submittedAt,true)}</p>
      {!fields && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">برای این پاسخ قدیمی، تصویر تعریف فرم ذخیره نشده است؛ کلیدهای اصلی نمایش داده می‌شوند و برچسب‌های فعلی به تاریخچه نسبت داده نمی‌شوند.</p>}
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">{Object.entries(r.answers).map(([key,value])=>{const field=fields?.find(f=>f.key===key); const label=field?.label ?? key; const display=field?.type === "select" && typeof value === "string" ? field.options.find(o=>o.value===value)?.label ?? value : value; return <div key={key} className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-2 text-sm text-slate-800"><Answer value={display}/></dd></div>})}</dl>
      {Object.keys(r.answers).length===0 && <p className="mt-3 text-xs text-slate-500">پاسخی ثبت نشده است.</p>}</Card><RelatedDocuments kind="form-response" id={id}/></div>;
}
