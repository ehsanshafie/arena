"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Card, Spinner } from "@/components/ui";
import { toFaDigits } from "@/lib/format";
import type { DocumentKind, DocumentRelations } from "@/lib/related-documents";

export function RelatedGroups({ data }: { data:DocumentRelations }) {
  return data.groups.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data.groups.map(g=><section key={g.kind} className="rounded-xl border border-slate-200 bg-white p-3"><h3 className="text-xs font-extrabold text-slate-700">{g.label} <span className="text-slate-400">({toFaDigits(g.total)})</span></h3><ul className="mt-2 divide-y divide-slate-100">{g.items.slice(0,10).map((item,index)=><li key={`${item.id}-${index}`}><Link href={item.href} className="block min-h-11 rounded-lg px-2 py-2 hover:bg-brand-50 focus-visible:outline focus-visible:outline-brand-700"><b className="block text-xs text-brand-800">{item.label} ←</b><span className="mt-1 block text-[11px] leading-5 text-slate-500">{item.detail}</span></Link></li>)}</ul>{g.items.length>10 && <details className="mt-2 text-xs"><summary className="cursor-pointer font-bold text-brand-700">نمایش {toFaDigits(g.items.length-10)} مورد دیگر</summary><ul className="mt-2 max-h-80 divide-y divide-slate-100 overflow-y-auto">{g.items.slice(10).map((item,index)=><li key={`${item.id}-${index}`}><Link href={item.href} className="block min-h-11 rounded-lg px-2 py-2 hover:bg-brand-50"><b className="block text-xs text-brand-800">{item.label} ←</b><span className="mt-1 block text-[11px] leading-5 text-slate-500">{item.detail}</span></Link></li>)}</ul></details>}</section>)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">سند مرتبط قابل نمایشی ثبت نشده است.</p>;
}
export function RelatedDocuments({kind,id}:{kind:DocumentKind;id:string}) {
  const query=useQuery({queryKey:["related-documents",kind,id],queryFn:()=>api.get<DocumentRelations>(`/related/${kind}/${encodeURIComponent(id)}`).then(r=>r.data)});
  return <Card className="p-4"><div className="mb-3 flex items-center gap-2"><Link2 size={17} className="text-brand-700"/><div><h2 className="text-sm font-extrabold text-slate-800">اسناد و اطلاعات مرتبط</h2><p className="mt-1 text-[11px] text-slate-500">پیوندهای ثبت‌شده، در محدودهٔ دسترسی شما</p></div></div>{query.isLoading ? <Spinner label="در حال دریافت ارتباط‌ها…"/> : query.isError || !query.data || !Array.isArray(query.data.groups) ? <p role="alert" className="text-xs text-rose-700">دریافت ارتباط‌ها ممکن نشد. <button className="underline" onClick={()=>void query.refetch()}>تلاش دوباره</button></p> : <RelatedGroups data={query.data}/>}</Card>;
}
