"use client";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  BarChart3, Banknote, ShoppingCart, Gauge, FileDown, Wallet, Receipt, MapPin, Users, Shapes, Building2,
  Wand2, Save, Trash2, BookmarkCheck,
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LabelList,
} from "recharts";
import { api } from "@/infrastructure/api/client";
import { Card, CardHeader, Badge, Button, Tabs, Spinner, useToast } from "@/components/ui";
import { formatToman, formatJalali, toFaDigits } from "@/lib/format";
import { VISITOR_STATUS_LABELS, type VisitorStatus } from "@/lib/types";

interface SalesReport {
  days: number; totalSales: number; totalOrders: number;
  byDay: Array<{ date: string; sales: number }>;
  byVisitor: Array<{ visitorId: string; name: string; orders: number; sales: number }>;
  byCustomer: Array<{ customerId: string; name: string; orders: number; sales: number }>;
  productBreakdown: Array<{ category: string; revenue: number; qty: number }>;
  conversion: { totalOrders: number; avgOrderValue: number; visitConversionRate: number | null };
}
interface VisitorsReport { visitors: Array<{ visitorId: string; name: string; status: VisitorStatus; visits: number; completed: number; missed: number; conversionRate: number; orders: number; sales: number; avgOrderValue: number; distanceKm: number; workingHours: number }> }
interface CustomReportResult { metric: string; dimension: string; days: number; metricLabel: string; dimensionLabel: string; rows: Array<{ key: string; label: string; value: number; orders: number }> }
interface ReportTemplate { id: string; name: string; metric: string; dimension: string; days: number; createdAt: string; createdBy: string }
interface TerritoriesReport { territories: Array<{ id: string; name: string; color: string; status: string; customers: number; locatedCustomers: number; coveragePct: number; orders: number; sales: number; visits: number; completedVisits: number; visitCompletionRate: number }> }

const BAR_COLORS = ["#276e54", "#1d6fb8", "#c97f10", "#7c3aed", "#be123d", "#0e7490", "#4d7c0f", "#b45309", "#0369a1"];

export default function ReportsPage() {
  const toast = useToast();
  const [tab, setTab] = useState("sales");
  const [days, setDays] = useState(30);

  const salesQ = useQuery({ queryKey: ["reports-sales", days], queryFn: () => api.get<SalesReport>("/reports/sales", { days }).then(r => r.data), enabled: tab === "sales" });
  const visitorsQ = useQuery({ queryKey: ["reports-visitors"], queryFn: () => api.get<VisitorsReport>("/reports/visitors").then(r => r.data), enabled: tab === "visitors" });
  const territoriesQ = useQuery({ queryKey: ["reports-territories"], queryFn: () => api.get<TerritoriesReport>("/reports/territories").then(r => r.data), enabled: tab === "territories" });
  const qc = useQueryClient();
  // ── Custom report builder state ──
  const [cbMetric, setCbMetric] = useState<"sales" | "orders" | "avgOrderValue" | "items" | "visits" | "visitCompletionRate">("sales");
  const [cbDim, setCbDim] = useState<"day" | "visitor" | "customer" | "territory" | "productCategory" | "brand" | "orderStatus" | "paymentMethod" | "priceTier">("day");
  const [cbDays, setCbDays] = useState(30);
  const [cbResult, setCbResult] = useState<CustomReportResult | null>(null);
  const [cbRunning, setCbRunning] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const templatesQ = useQuery({ queryKey: ["report-templates"], queryFn: () => api.get<ReportTemplate[]>("/report-templates").then(r => r.data), enabled: tab === "custom" });
  const runCustom = async (metric = cbMetric, dimension = cbDim, days = cbDays) => {
    setCbRunning(true);
    try {
      const res = await api.post<CustomReportResult>("/reports/custom", { metric, dimension, days });
      setCbResult(res.data);
    } catch (e) {
      toast(e instanceof Error ? e.message : "اجرای گزارش ممکن نشد", "error");
    } finally {
      setCbRunning(false);
    }
  };
  const saveTemplate = useMutation({
    mutationFn: () => api.post("/report-templates", { name: templateName.trim(), metric: cbMetric, dimension: cbDim, days: cbDays }),
    onSuccess: () => { toast("الگو ذخیره شد", "success"); setTemplateName(""); qc.invalidateQueries({ queryKey: ["report-templates"] }); },
    onError: e => toast(e instanceof Error ? e.message : "خطا در ذخیره الگو", "error"),
  });
  const deleteTemplate = useMutation({
    mutationFn: (id: string) => api.delete(`/report-templates?id=${encodeURIComponent(id)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["report-templates"] }),
    onError: e => toast(e instanceof Error ? e.message : "حذف ممکن نشد (فقط سازنده یا مدیرعامل)", "error"),
  });

  const exportCsv = (filename: string, header: string, rows: Array<Array<string | number>>) => {
    const csv = "﻿" + [header, ...rows.map(r => r.map(x => `"${String(x).replaceAll('"', '""')}"`).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
    toast("فایل CSV دانلود شد", "success");
  };

  const sales = salesQ.data;
  const maxProduct = useMemo(() => Math.max(1, ...(sales?.productBreakdown.map(p => p.revenue) ?? [1])), [sales]);

  const tabs = [
    { key: "sales", label: "گزارش فروش" },
    { key: "visitors", label: "عملکرد ویزیتورها" },
    { key: "territories", label: "عملکرد قلمروها" },
    { key: "custom", label: "ساخت گزارش سفارشی" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><BarChart3 size={20} className="text-brand-700" />گزارش‌ها و تحلیل‌ها</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">تحلیل دادهٔ نمایشی؛ فروش و میانگین بر اساس سفارش تأییدشده، در آماده‌سازی یا تحویل‌شده و تاریخ ثبت است، نه وصول وجه. تعداد سفارش و تعداد قلم در گزارش سفارشی همهٔ وضعیت‌ها را شامل می‌شوند.</p>
        </div>
        {tab === "sales" && (
          <div className="flex items-center gap-2">
            <select value={days} onChange={e => setDays(Number(e.target.value))} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] shadow-sm" aria-label="بازه گزارش">
              <option value={7}>۷ روز اخیر</option><option value={14}>۱۴ روز اخیر</option><option value={30}>۳۰ روز اخیر</option><option value={60}>۶۰ روز اخیر</option><option value={90}>۹۰ روز اخیر</option>
            </select>
            <Button variant="secondary" onClick={() => sales && exportCsv("cheraghestan-sales-by-visitor.csv", "ویزیتور,تعداد سفارش,فروش (تومان)", sales.byVisitor.map(v => [v.name, v.orders, v.sales]))}><FileDown size={15} />CSV</Button>
          </div>
        )}
        {tab === "visitors" && (
          <Button variant="secondary" onClick={() => visitorsQ.data && exportCsv("cheraghestan-visitors.csv", "ویزیتور,ویزیت,تکمیل,از دست رفته,نرخ تبدیل٪,سفارش,فروش (تومان),مسافت (km),ساعات کاری", visitorsQ.data.visitors.map(v => [v.name, v.visits, v.completed, v.missed, v.conversionRate, v.orders, v.sales, v.distanceKm, v.workingHours]))}><FileDown size={15} />CSV</Button>
        )}
        {tab === "custom" && (
          <Button variant="secondary" disabled={!cbResult} onClick={() => cbResult && exportCsv(`cheraghestan-custom-${cbResult.metric}-by-${cbResult.dimension}.csv`, `${cbResult.dimensionLabel},${cbResult.metricLabel}`, cbResult.rows.map(r => [r.label, r.value]))}><FileDown size={15} />CSV</Button>
        )}
        {tab === "territories" && (
          <Button variant="secondary" onClick={() => territoriesQ.data && exportCsv("cheraghestan-territories.csv", "قلمرو,مشتری,پوشش٪,سفارش,فروش (تومان),ویزیت,تکمیل٪", territoriesQ.data.territories.map(t => [t.name, t.customers, t.coveragePct, t.orders, t.sales, t.visits, t.visitCompletionRate]))}><FileDown size={15} />CSV</Button>
        )}
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {/* ── Sales tab ── */}
      {tab === "sales" && (salesQ.isLoading || !sales ? <Spinner label="در حال محاسبه گزارش فروش…" /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {[
              { label: `فروش ${toFaDigits(sales.days)} روز اخیر`, value: formatToman(sales.totalSales, true), icon: Banknote, cls: "text-emerald-700 bg-emerald-50" },
              { label: "تعداد سفارش‌های تأییدشده", value: toFaDigits(sales.totalOrders), icon: Receipt, cls: "text-violet-700 bg-violet-50" },
              { label: "میانگین ارزش سفارش", value: formatToman(sales.conversion.avgOrderValue, true), icon: Gauge, cls: "text-sky-700 bg-sky-50" },
              { label: "تبدیل ویزیت تکمیل‌شده به سفارش تأییدشده", value: sales.conversion.visitConversionRate == null ? "—" : `${toFaDigits(sales.conversion.visitConversionRate)}٪`, icon: ShoppingCart, cls: "text-amber-700 bg-amber-50" },
            ].map(x => (
              <Card key={x.label} className="flex items-center gap-3 p-3">
                <div className={`grid h-11 w-11 place-items-center rounded-xl ${x.cls}`}><x.icon size={19} /></div>
                <div className="min-w-0"><div className="truncate text-[13px] font-extrabold text-slate-800 font-num">{x.value}</div><div className="text-[9.5px] font-semibold text-slate-500">{x.label}</div></div>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-3">
              <CardHeader title="فروش روزانه" subtitle="تاریخ ثبت سفارش‌های تأییدشده؛ زمان محلی سازمان" icon={Banknote} />
              <div className="p-3" dir="ltr">
                <ResponsiveContainer width="100%" height={230}>
                  <AreaChart data={sales.byDay}>
                    <defs><linearGradient id="salesRep" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#276e54" stopOpacity={0.35} /><stop offset="95%" stopColor="#276e54" stopOpacity={0.03} /></linearGradient></defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e6" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: "#64748b" }} tickFormatter={(d: string) => formatJalali(d).slice(5)} stroke="#e2e8f0" />
                    <YAxis tick={{ fontSize: 9, fill: "#64748b" }} width={46} tickFormatter={(v: number) => `${Math.round(v / 1e6)}M`} stroke="#e2e8f0" />
                    <Tooltip formatter={(v) => [formatToman(Number(v)), "فروش"]} labelFormatter={(l) => formatJalali(String(l))} contentStyle={{ borderRadius: 12, fontSize: 11 }} />
                    <Area type="monotone" dataKey="sales" stroke="#276e54" strokeWidth={2.4} fill="url(#salesRep)" name="فروش" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="xl:col-span-2">
              <CardHeader title="فروش به تفکیک دسته کالا" subtitle="ارزش فروش اقلام" icon={ShoppingCart} />
              <div className="space-y-2 p-4">
                {sales.productBreakdown.slice(0, 7).map(p => (
                  <div key={p.category}>
                    <div className="mb-0.5 flex items-center justify-between text-[10px] font-semibold text-slate-600"><span>{p.category}</span><span className="font-num">{formatToman(p.revenue, true)}</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(p.revenue / maxProduct) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="فروش به تفکیک ویزیتور" icon={Users} action={<Link href="/visitors" className="text-[10px] font-bold text-brand-700 hover:underline">مدیریت ویزیتورها</Link>} />
              <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
                <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">#</th><th className="px-3 py-2">ویزیتور</th><th className="px-3 py-2">سفارش</th><th className="px-3 py-2">فروش</th></tr></thead>
                <tbody>{sales.byVisitor.map((v, i) => (
                  <tr key={v.visitorId} className="border-b border-slate-50 hover:bg-slate-50">
                    <td className="px-3 py-2 font-num text-slate-400">{toFaDigits(i + 1)}</td>
                    <td className="px-3 py-2"><Link href={`/visitors/${v.visitorId}`} className="font-bold text-slate-700 hover:text-brand-700">{v.name}</Link></td>
                    <td className="px-3 py-2 font-num text-slate-600">{toFaDigits(v.orders)}</td>
                    <td className="px-3 py-2 font-bold font-num text-slate-800">{formatToman(v.sales, true)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            </Card>

            <Card>
              <CardHeader title={`مشتریان برتر (${toFaDigits(sales.days)} روز)`} icon={Building2} />
              <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
                <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">#</th><th className="px-3 py-2">مشتری</th><th className="px-3 py-2">سفارش</th><th className="px-3 py-2">فروش</th></tr></thead>
                <tbody>{sales.byCustomer.map((c, i) => (
                  <tr key={c.customerId} className="border-b border-slate-50 hover:bg-slate-50">
                    <td className="px-3 py-2 font-num text-slate-400">{toFaDigits(i + 1)}</td>
                    <td className="px-3 py-2"><Link href={`/customers/${c.customerId}`} className="font-bold text-slate-700 hover:text-brand-700">{c.name}</Link></td>
                    <td className="px-3 py-2 font-num text-slate-600">{toFaDigits(c.orders)}</td>
                    <td className="px-3 py-2 font-bold font-num text-slate-800">{formatToman(c.sales, true)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            </Card>
          </div>
        </div>
      ))}

      {/* ── Visitors tab ── */}
      {tab === "visitors" && (visitorsQ.isLoading || !visitorsQ.data ? <Spinner label="در حال محاسبه عملکرد ویزیتورها…" /> : (
        <div className="space-y-4">
          <Card>
            <CardHeader title="فروش ویزیتورها" subtitle="سفارش‌های تأییدشده، در آماده‌سازی یا تحویل‌شده" icon={Users} />
            <div className="p-3" dir="ltr">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={visitorsQ.data.visitors} margin={{ left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e6" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 9, fill: "#64748b" }} stroke="#e2e8f0" interval={0} tickFormatter={(n: string) => n.split(" ")[0]} />
                  <YAxis tick={{ fontSize: 9, fill: "#64748b" }} width={46} tickFormatter={(v: number) => `${Math.round(v / 1e6)}M`} stroke="#e2e8f0" />
                  <Tooltip formatter={(v) => [formatToman(Number(v)), "فروش"]} contentStyle={{ borderRadius: 12, fontSize: 11 }} />
                  <Bar dataKey="sales" name="فروش" radius={[5, 5, 0, 0]}>
                    {visitorsQ.data.visitors.map((v, i) => <Cell key={v.visitorId} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card>
            <CardHeader title="جدول عملکرد ویزیتورها" subtitle="تبدیل: درصد ویزیت‌های تکمیل‌شده با سفارش تأییدشده؛ تعداد سفارش شامل همهٔ وضعیت‌هاست" icon={BarChart3} />
            <div className="overflow-x-auto">
              <table className="w-full text-right text-[10.5px]">
                <thead><tr className="border-b border-slate-100 text-[9.5px] text-slate-400"><th className="px-3 py-2">ویزیتور</th><th className="px-3 py-2">وضعیت</th><th className="px-3 py-2">ویزیت</th><th className="px-3 py-2">تکمیل</th><th className="px-3 py-2">از دست رفته</th><th className="px-3 py-2">نرخ تبدیل</th><th className="px-3 py-2">سفارش</th><th className="px-3 py-2">فروش</th><th className="px-3 py-2">مسافت</th><th className="px-3 py-2">ساعات</th></tr></thead>
                <tbody>
                  {visitorsQ.data.visitors.map(v => (
                    <tr key={v.visitorId} className="border-b border-slate-50 hover:bg-slate-50">
                      <td className="px-3 py-2"><Link href={`/visitors/${v.visitorId}`} className="font-bold text-slate-700 hover:text-brand-700">{v.name}</Link></td>
                      <td className="px-3 py-2"><Badge tone={v.status === "offline" ? "rose" : "green"}>{VISITOR_STATUS_LABELS[v.status]}</Badge></td>
                      <td className="px-3 py-2 font-num text-slate-600">{toFaDigits(v.visits)}</td>
                      <td className="px-3 py-2 font-num text-emerald-700">{toFaDigits(v.completed)}</td>
                      <td className="px-3 py-2 font-num text-rose-600">{toFaDigits(v.missed)}</td>
                      <td className="px-3 py-2 font-num text-slate-600">{toFaDigits(v.conversionRate)}٪</td>
                      <td className="px-3 py-2 font-num text-slate-600">{toFaDigits(v.orders)}</td>
                      <td className="px-3 py-2 font-bold font-num text-slate-800">{formatToman(v.sales, true)}</td>
                      <td className="px-3 py-2 font-num text-slate-500">{toFaDigits(v.distanceKm)} km</td>
                      <td className="px-3 py-2 font-num text-slate-500">{toFaDigits(v.workingHours)} h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ))}

      {/* ── Territories tab ── */}
      {tab === "territories" && (territoriesQ.isLoading || !territoriesQ.data ? <Spinner label="در حال محاسبه عملکرد قلمروها…" /> : (
        <div className="space-y-4">
          <Card>
            <CardHeader title="فروش به تفکیک قلمرو" icon={Shapes} />
            <div className="p-3" dir="ltr">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={territoriesQ.data.territories} layout="vertical" margin={{ left: 8, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e6" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 9, fill: "#64748b" }} tickFormatter={(v: number) => `${Math.round(v / 1e6)}M`} stroke="#e2e8f0" />
                  <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 9, fill: "#475569" }} stroke="#e2e8f0" />
                  <Tooltip formatter={(v) => [formatToman(Number(v)), "فروش"]} contentStyle={{ borderRadius: 12, fontSize: 11 }} />
                  <Bar dataKey="sales" radius={[0, 5, 5, 0]}>
                    {territoriesQ.data.territories.map(t => <Cell key={t.id} fill={t.color} />)}
                    <LabelList dataKey="customers" position="right" fontSize={9} fill="#94a3b8" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <div className="grid gap-3 md:grid-cols-2">
            {territoriesQ.data.territories.map(t => (
              <Card key={t.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0"><span className="h-6 w-1.5 rounded-full" style={{ background: t.color }} /><h3 className="truncate text-[12px] font-extrabold text-slate-800">{t.name}</h3></div>
                  <span className="flex items-center gap-1 text-[9px] text-slate-400"><MapPin size={9} />{toFaDigits(t.locatedCustomers)}/{toFaDigits(t.customers)} دارای مختصات</span>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                  {[["مشتری", toFaDigits(t.customers)], ["پوشش", `${toFaDigits(t.coveragePct)}٪`], ["ویزیت", toFaDigits(t.visits)], ["تکمیل", `${toFaDigits(t.visitCompletionRate)}٪`]].map(([l, v]) => (
                    <div key={String(l)} className="rounded-lg bg-slate-50 p-2"><div className="text-[12px] font-extrabold text-slate-800 font-num">{v}</div><div className="text-[8.5px] text-slate-400">{l}</div></div>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between text-[10.5px]">
                  <span className="text-slate-400">فروش دوره</span>
                  <span className="font-extrabold text-slate-800 font-num">{formatToman(t.sales, true)}</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ))}

      {/* ── Custom report builder tab ── */}
      {tab === "custom" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-4">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700"><Wand2 size={15} className="text-brand-700" />ساخت گزارش سفارشی</h3>
            <p className="mt-1 text-[9.5px] leading-5 text-slate-400">متریک × بعد × بازه — محاسبهٔ زنده از دادهٔ فعلی (دمو). برای دادهٔ واقعی، همین محاسبه باید در Laravel با GROUP BY و ایندکس اجرا شود.</p>
            <div className="mt-3 space-y-2.5">
              <div><label className="mb-1 block text-[10px] font-bold text-slate-500" htmlFor="cb-metric">متریک</label>
                <select id="cb-metric" value={cbMetric} onChange={e => setCbMetric(e.target.value as typeof cbMetric)} className="h-9 w-full rounded-lg border border-slate-200 px-2 text-[11px]">
                  <option value="sales">فروش (ریال)</option><option value="orders">تعداد سفارش</option><option value="avgOrderValue">میانگین مبلغ سفارش</option><option value="items">تعداد قلم</option><option value="visits">تعداد ویزیت</option><option value="visitCompletionRate">نرخ تکمیل ویزیت (٪)</option>
                </select></div>
              <div><label className="mb-1 block text-[10px] font-bold text-slate-500" htmlFor="cb-dim">بعد (گروه‌بندی)</label>
                <select id="cb-dim" value={cbDim} onChange={e => setCbDim(e.target.value as typeof cbDim)} className="h-9 w-full rounded-lg border border-slate-200 px-2 text-[11px]">
                  <option value="day">روز</option><option value="visitor">ویزیتور</option><option value="customer">مشتری</option><option value="territory">قلمرو</option><option value="productCategory">رده کالا</option><option value="brand">برند</option><option value="orderStatus">وضعیت سفارش</option><option value="paymentMethod">روش پرداخت</option><option value="priceTier">لیست قیمت مشتری</option>
                </select></div>
              <div><label className="mb-1 block text-[10px] font-bold text-slate-500" htmlFor="cb-days">بازه (روز اخیر)</label>
                <select id="cb-days" value={cbDays} onChange={e => setCbDays(Number(e.target.value))} className="h-9 w-full rounded-lg border border-slate-200 px-2 text-[11px]">
                  <option value={7}>۷ روز</option><option value={14}>۱۴ روز</option><option value={30}>۳۰ روز</option><option value={60}>۶۰ روز</option><option value={90}>۹۰ روز</option><option value={180}>۱۸۰ روز</option><option value={365}>۳۶۵ روز</option>
                </select></div>
              <Button onClick={() => runCustom()} disabled={cbRunning} className="w-full gap-1.5"><Wand2 size={14} />{cbRunning ? "در حال محاسبه…" : "اجرای گزارش"}</Button>
              <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2.5">
                <input value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="نام الگو برای ذخیره…" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-[10.5px]" aria-label="نام الگو" />
                <Button variant="secondary" size="sm" disabled={templateName.trim().length < 2 || saveTemplate.isPending} onClick={() => saveTemplate.mutate()} title="ذخیره این ترکیب به‌عنوان الگو"><Save size={13} />ذخیره</Button>
              </div>
              {templatesQ.data && templatesQ.data.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[9px] font-bold text-slate-400">الگوهای ذخیره‌شده</p>
                  {templatesQ.data.map(t => (
                    <div key={t.id} className="flex items-center gap-1.5 rounded-lg border border-slate-100 px-2 py-1">
                      <BookmarkCheck size={12} className="shrink-0 text-brand-600" />
                      <button className="min-w-0 flex-1 truncate text-right text-[9.5px] font-semibold text-slate-600 hover:text-brand-700" title={`${t.metric} × ${t.dimension} — ${t.days} روز`} onClick={() => { setCbMetric(t.metric as typeof cbMetric); setCbDim(t.dimension as typeof cbDim); setCbDays(t.days); runCustom(t.metric as typeof cbMetric, t.dimension as typeof cbDim, t.days); }}>{t.name}</button>
                      <span className="font-num shrink-0 text-[8px] text-slate-400">{toFaDigits(t.days)} روز</span>
                      <button onClick={() => deleteTemplate.mutate(t.id)} className="shrink-0 rounded p-1 text-slate-300 hover:text-rose-500" aria-label="حذف الگو"><Trash2 size={11} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
          <Card className="p-4 lg:col-span-2">
            <h3 className="text-[12px] font-extrabold text-slate-700">نتیجه</h3>
            {!cbResult && <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-6 text-center text-[10.5px] text-slate-400">هنوز اجرا نشده — متریک و بعد را انتخاب و «اجرای گزارش» را بزنید.</p>}
            {cbResult && (
              cbResult.rows.length === 0
                ? <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-6 text-center text-[10.5px] text-slate-400">در این بازه داده‌ای ثبت نشده است.</p>
                : <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-right text-[10.5px]">
                      <thead><tr className="border-b border-slate-100 text-slate-400"><th className="py-1.5 font-bold">{cbResult.dimensionLabel}</th><th className="py-1.5 font-bold">{cbResult.metric === "visits" || cbResult.metric === "visitCompletionRate" ? "ویزیت" : "سفارش"}</th><th className="py-1.5 font-bold">{cbResult.metricLabel}</th><th className="w-40" /></tr></thead>
                      <tbody>
                        {cbResult.rows.map(r => {
                          const max = Math.max(1, ...cbResult.rows.map(x => Math.abs(x.value)));
                          const href = cbResult.dimension === "visitor" && r.key !== "all" ? `/visitors/${encodeURIComponent(r.key)}` : cbResult.dimension === "customer" && r.key !== "all" ? `/customers/${encodeURIComponent(r.key)}` : cbResult.dimension === "day" ? `/visit-planner?date=${encodeURIComponent(r.key)}` : null;
                          return (
                            <tr key={r.key} className="border-b border-slate-50">
                              <td className="py-1.5 font-semibold text-slate-700">{href ? <Link className="text-brand-700 hover:underline" href={href}>{cbResult.dimension === "day" ? formatJalali(r.label) : r.label}</Link> : r.label}</td>
                              <td className="py-1.5 font-num text-slate-500">{toFaDigits(r.orders)}</td>
                              <td className="py-1.5 font-num font-bold text-slate-800">{cbResult.metric === "sales" || cbResult.metric === "avgOrderValue" ? formatToman(r.value, true) : toFaDigits(r.value)}{cbResult.metric === "visitCompletionRate" ? "٪" : ""}</td>
                              <td className="py-1.5"><div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(Math.abs(r.value) / max) * 100}%` }} /></div></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
