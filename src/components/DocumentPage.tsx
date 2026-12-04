"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/store/auth";
import { api } from "@/infrastructure/api/client";
import { Card, DemoBadge, Spinner } from "@/components/ui";
import { RelatedGroups } from "@/components/RelatedDocuments";
import type { DocumentKind, DocumentRelations } from "@/lib/related-documents";
const base:Partial<Record<DocumentKind,{href:string;label:string}>>={task:{href:"/tasks",label:"وظایف"},route:{href:"/routes",label:"مسیرها"},product:{href:"/products",label:"کالاها"},promotion:{href:"/promotions",label:"پروموشن‌ها"},form:{href:"/settings",label:"تنظیمات"},"form-response":{href:"/visits",label:"ویزیت‌ها"}};
export function DocumentPage({kind}:{kind:DocumentKind}) {
  const {id}=useParams<{id:string}>();
  const user=useAuth(s=>s.user);
  const query=useQuery({queryKey:["related-documents",kind,id],queryFn:()=>api.get<DocumentRelations>(`/related/${kind}/${encodeURIComponent(id)}`).then(r=>r.data)});
  const parent=kind === "route" && user?.role === "visitor" ? {href:"/my-route",label:"مسیر من"} : base[kind];
  if(query.isLoading)return <Spinner label="در حال دریافت سند…"/>;
  if(query.isError || !query.data)return <Card className="p-6 text-sm text-slate-600"><p role="alert">سند یافت نشد یا در محدودهٔ دسترسی شما نیست.</p><Link href={parent?.href??"/dashboard"} className="mt-3 inline-flex min-h-11 items-center font-bold text-brand-700 underline">بازگشت به {parent?.label??"داشبورد"}</Link></Card>;
  return <div className="mx-auto max-w-6xl space-y-4"><div className="flex items-center justify-between"><Link href={parent?.href??"/dashboard"} className="inline-flex min-h-11 items-center text-sm font-bold text-brand-700">← {parent?.label??"داشبورد"}</Link><DemoBadge/></div><Card className="p-5"><p className="text-xs font-bold text-brand-700">{query.data.subtitle}</p><h1 className="mt-2 text-xl font-extrabold text-slate-800">{query.data.title}</h1><p className="mt-2 text-xs leading-6 text-slate-500">سندهای زیر براساس ارتباط ثبت‌شده و دسترسی شما نمایش داده می‌شوند.</p>{query.data.dateHref && <Link href={query.data.dateHref} className="mt-2 inline-flex min-h-11 items-center text-xs font-bold text-brand-700 underline">مشاهدهٔ این روز در تقویم جامع</Link>}{query.data.details.length > 0 && <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{query.data.details.map(d=><div key={d.label} className="rounded-lg bg-slate-50 p-3"><dt className="text-[11px] text-slate-500">{d.label}</dt><dd className="mt-1 text-sm font-bold text-slate-700">{d.value}</dd></div>)}</dl>}</Card><section><h2 className="mb-3 text-sm font-extrabold text-slate-800">اطلاعات و اسناد مرتبط</h2><RelatedGroups data={query.data}/></section></div>;
}
