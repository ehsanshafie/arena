"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Shapes, Plus, Users, Building2, Wallet, ClipboardCheck, Pencil, Trash2, ShieldCheck, MapPin,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Card, Badge, Modal, Input, Label, Select, Textarea, DemoBadge, useToast, Spinner } from "@/components/ui";
import { cn, formatToman, toFaDigits } from "@/lib/format";
import { ISFAHAN_DISTRICTS } from "@/infrastructure/mock/reference-data";
import type { Territory } from "@/lib/types";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";

const TerritoryMap = dynamic(() => import("@/components/map/TerritoryMap").then(m => m.TerritoryMap), {
  ssr: false,
  loading: () => <div className="grid h-56 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-[10px] text-slate-400">در حال بارگذاری نقشه قلمروها…</div>,
});

interface EnrichedTerritory extends Territory {
  customerCount: number; sales: number; visitCount: number;
  visitors: Array<{ id: string; name: string }>;
}
interface TerritoryReport { id: string; coveragePct: number; visitCompletionRate: number; locatedCustomers: number }

const PRIORITY_LABEL: Record<number, { label: string; tone: "rose" | "amber" | "slate" }> = {
  1: { label: "اولویت ۱", tone: "rose" }, 2: { label: "اولویت ۲", tone: "amber" }, 3: { label: "اولویت ۳", tone: "slate" },
};

const octagon = (lng: number, lat: number, rLng = 0.028, rLat = 0.022): [number, number][] =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 8 + 0.2;
    const j = 0.8 + ((i * 37) % 40) / 100;
    return [+(lng + Math.cos(a) * rLng * j).toFixed(6), +(lat + Math.sin(a) * rLat * j).toFixed(6)] as [number, number];
  });

export default function TerritoriesPage() {
  const qc = useQueryClient();
  const access = useAccess();
  const canEditTerritories = access.canEdit("territories");
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EnrichedTerritory | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", description: "", color: "#276e54", priority: 2, districtIdx: 0 });

  const { data: territories = [], isLoading } = useQuery({ queryKey: ["territories-enriched"], queryFn: () => api.get<EnrichedTerritory[]>("/territories").then(r => r.data) });
  const { data: reports } = useQuery({ queryKey: ["reports-territories"], queryFn: () => api.get<{ territories: TerritoryReport[] }>("/reports/territories").then(r => r.data.territories) });
  const reportMap = useMemo(() => new Map((reports ?? []).map(r => [r.id, r])), [reports]);

  const openCreate = () => { setEditing(null); setForm({ name: "", description: "", color: "#276e54", priority: 2, districtIdx: 0 }); setFormOpen(true); };
  const openEdit = (t: EnrichedTerritory) => { setEditing(t); setForm({ name: t.name, description: t.description, color: t.color, priority: t.priority, districtIdx: 0 }); setFormOpen(true); };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) return api.patch(`/territories/${editing.id}`, { name: form.name, description: form.description, color: form.color, priority: Number(form.priority) });
      const district = ISFAHAN_DISTRICTS[form.districtIdx];
      return api.post("/territories", { name: form.name, description: form.description, color: form.color, priority: Number(form.priority), polygon: octagon(district.lng, district.lat) });
    },
    onSuccess: () => { toast(editing ? "قلمرو بروزرسانی شد" : "قلمرو جدید ایجاد شد", "success"); setFormOpen(false); qc.invalidateQueries({ queryKey: ["territories-enriched"] }); },
    onError: () => toast("خطا در ذخیره قلمرو", "error"),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/territories/${id}`),
    onSuccess: () => { toast("قلمرو حذف شد", "info"); setDeleteId(null); qc.invalidateQueries({ queryKey: ["territories-enriched"] }); },
    onError: () => toast("خطا در حذف قلمرو", "error"),
  });

  const totals = useMemo(() => ({
    customers: territories.reduce((s, t) => s + t.customerCount, 0),
    sales: territories.reduce((s, t) => s + t.sales, 0),
    visits: territories.reduce((s, t) => s + t.visitCount, 0),
  }), [territories]);

  if (isLoading) return <Spinner label="در حال بارگذاری قلمروها…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Shapes size={20} className="text-brand-700" />قلمروهای فروش</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{toFaDigits(territories.length)} قلمرو فعال · {toFaDigits(totals.customers)} مشتری پوشش داده شده · فروش کل: <b className="font-num">{formatToman(totals.sales, true)}</b> · <DemoBadge className="mr-1" /></p>
          <ReadOnlyNotice feature="territories" className="mt-2" />
        </div>
        <div className="flex items-center gap-2">
          <Link href="/map"><Button variant="secondary"><MapPin size={15} />مشاهده روی نقشه</Button></Link>
          {canEditTerritories && <Button onClick={openCreate}><Plus size={15} />قلمرو جدید</Button>}
        </div>
      </div>

      <TerritoryMap territories={territories} />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {territories.map(t => {
          const rep = reportMap.get(t.id);
          const pr = PRIORITY_LABEL[t.priority] ?? PRIORITY_LABEL[3];
          return (
            <Card key={t.id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: t.color }} />
                  <div className="min-w-0">
                    <h3 className="text-[12px] font-extrabold leading-5 text-slate-800">{t.name}</h3>
                    <p className="mt-0.5 line-clamp-2 text-[9px] leading-4 text-slate-400">{t.description}</p>
                  </div>
                </div>
                <Badge tone={pr.tone}>{pr.label}</Badge>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[9.5px]">
                <div className="rounded-lg bg-slate-50 p-2"><div className="flex items-center justify-center gap-1 text-slate-400"><Building2 size={10} />مشتری</div><div className="mt-0.5 text-[13px] font-extrabold text-slate-800 font-num">{toFaDigits(t.customerCount)}</div></div>
                <div className="rounded-lg bg-slate-50 p-2"><div className="flex items-center justify-center gap-1 text-slate-400"><Wallet size={10} />فروش</div><div className="mt-0.5 text-[11px] font-extrabold text-slate-800 font-num">{(t.sales / 1e6).toFixed(0)}M</div></div>
                <div className="rounded-lg bg-slate-50 p-2"><div className="flex items-center justify-center gap-1 text-slate-400"><ClipboardCheck size={10} />ویزیت</div><div className="mt-0.5 text-[13px] font-extrabold text-slate-800 font-num">{toFaDigits(t.visitCount)}</div></div>
              </div>

              <div className="mt-2 space-y-1 text-[9px] text-slate-500">
                <div className="flex items-center justify-between"><span>پوشش موقعیت مشتریان</span><span className="font-num font-bold">{toFaDigits(rep?.coveragePct ?? 0)}٪</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${rep?.coveragePct ?? 0}%`, background: t.color }} /></div>
                <div className="flex items-center justify-between pt-1"><span>نرخ تکمیل ویزیت</span><span className="font-num font-bold">{toFaDigits(rep?.visitCompletionRate ?? 0)}٪</span></div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1">
                <Users size={10} className="text-slate-400" />
                {t.visitors.map(v => <span key={v.id} className="rounded-full bg-brand-50 px-2 py-0.5 text-[9px] font-bold text-brand-800">{v.name}</span>)}
                {!t.visitors.length && <span className="text-[9px] text-slate-400">بدون ویزیتور تخصیصی</span>}
              </div>

              <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-700"><ShieldCheck size={11} />{t.status === "active" ? "فعال" : "غیرفعال"}</span>
                <div className="flex gap-1">
                  <button onClick={() => openEdit(t)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="ویرایش قلمرو"><Pencil size={13} /></button>
                  <button onClick={() => setDeleteId(t.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="حذف قلمرو"><Trash2 size={13} /></button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Create/Edit modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? "ویرایش قلمرو" : "ایجاد قلمرو جدید"}
        footer={<><Button variant="secondary" onClick={() => setFormOpen(false)}>انصراف</Button><Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || form.name.trim().length < 2}>{editing ? "ذخیره تغییرات" : "ایجاد قلمرو"}</Button></>}>
        <div className="space-y-3">
          <div><Label>نام قلمرو *</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="مثال: شمال‌شرق (جی – خواجو)" /></div>
          <div><Label>توضیحات</Label><Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>رنگ نمایشی</Label><input type="color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} className="h-9 w-full cursor-pointer rounded-lg border border-slate-200" /></div>
            <div><Label>اولویت</Label><Select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: Number(e.target.value) }))}><option value={1}>اولویت ۱ (بحرانی)</option><option value={2}>اولویت ۲ (عادی)</option><option value={3}>اولویت ۳ (کم‌ترافیک)</option></Select></div>
          </div>
          {!editing && (
            <div><Label>مرکز تقریبی قلمرو (اصفهان)</Label>
              <Select value={form.districtIdx} onChange={e => setForm(f => ({ ...f, districtIdx: Number(e.target.value) }))}>
                {ISFAHAN_DISTRICTS.map((d, i) => <option key={d.name} value={i}>{d.name}</option>)}
              </Select>
              <p className="mt-1 text-[9px] text-slate-400">مرز قلمرو به‌صورت هشت‌ضلعی حول این مرکز و با شعاع تقریبی ۳ کیلومتر ترسیم می‌شود. پس از ایجاد، مدیر سامانه می‌تواند مرزها را ویرایش کند.</p>
            </div>
          )}
        </div>
      </Modal>

      {/* Delete confirm */}
      <Modal open={deleteId != null} onClose={() => setDeleteId(null)} title="حذف قلمرو" size="sm"
        footer={<><Button variant="secondary" onClick={() => setDeleteId(null)}>انصراف</Button><Button variant="danger" onClick={() => deleteId && deleteMutation.mutate(deleteId)}>حذف قلمرو</Button></>}>
        <p className="text-[12px] leading-6 text-slate-600">این قلمرو و مرز جغرافیایی آن حذف می‌شود. مشتریان تخصیص‌یافته بدون قلمرو می‌شوند. این عملیات در حالت نمایشی ذخیره نمی‌ماند.</p>
      </Modal>
    </div>
  );
}
