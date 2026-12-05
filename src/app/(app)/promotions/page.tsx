"use client";
// Promotions & free-goods admin — list, create, edit, duplicate, activate/deactivate,
// delete (auto-deactivates when the promo is used in orders) + a sample-cart rule preview.
// Visible to settings.view; all write operations require settings.manage (server-enforced).
import Link from "next/link";
import { businessTimeToIso } from "@/lib/visit-planning";
import { ATTENDANCE_TIMEZONE } from "@/lib/timezone";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Gift, Plus, Pencil, Copy, Trash2, Power, PowerOff, Eye, X } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Card, CardHeader, Badge, Modal, Input, Select, Label, Textarea, Spinner, useToast, DemoBadge, EmptyState } from "@/components/ui";
import { toFaDigits, formatJalali } from "@/lib/format";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { can } from "@/lib/permissions";
import { evaluatePromotions, type PromoCartLine } from "@/lib/promotions";
import type { Product, Promotion, PromotionKind } from "@/lib/types";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";

const KIND_LABELS: Record<PromotionKind, string> = {
  buy_x_get_y: "خرید X عدد ⇒ هدیه",
  buy_value_get_gift: "مبلغ سفارش بالای آستانه ⇒ هدیه",
  category_gift: "هدیه بر اساس رده کالا",
  brand_gift: "هدیه بر اساس برند",
};

interface TierRow { minQty: string; minValue: string; giftQty: string }
interface FormState {
  id?: string;
  name: string; description: string; kind: PromotionKind;
  priority: string; active: boolean; stackable: boolean;
  startsAt: string; endsAt: string;
  productId: string; category: string; brand: string;
  buyQty: string; minValue: string; useTiers: boolean;
  tiers: TierRow[];
  usageLimitTotal: string; usageLimitPerCustomer: string;
  customerIds: string[]; territoryIds: string[]; visitorIds: string[];
  giftProductId: string; giftQty: string;
}
const emptyForm: FormState = {
  name: "", description: "", kind: "buy_x_get_y", priority: "10", active: true, stackable: true,
  startsAt: "", endsAt: "", productId: "", category: "", brand: "", buyQty: "10", minValue: "100000000",
  useTiers: false, tiers: [{ minQty: "10", minValue: "100000000", giftQty: "1" }],
  usageLimitTotal: "", usageLimitPerCustomer: "", customerIds: [], territoryIds: [], visitorIds: [],
  giftProductId: "", giftQty: "1",
};
const toDatetimeLocal = (iso: string | null | undefined) => {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone:ATTENDANCE_TIMEZONE,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(iso)).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};
const fromDatetimeLocal = (v: string) => {
  if (!v) return null;
  const result=businessTimeToIso(v.slice(0,10),v.slice(11,16));
  if (!result) throw new Error("تاریخ یا ساعت پروموشن معتبر نیست");
  return result;
};

export default function PromotionsPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const canManage = can(user?.role, "settings.manage") && access.canEdit("promotions");

  const { data: promos = [], isLoading } = useQuery({
    queryKey: ["promotions-admin"],
    queryFn: () => api.get<Promotion[]>("/promotions").then(r => r.data),
  });
  const { data: visitors = [] } = useQuery({
    queryKey: ["visitors", "all"],
    queryFn: () => api.get<Array<{ id: string; name: string }>>("/visitors", { per_page: 50 }).then(r => r.data),
    staleTime: 60_000,
  });
  const { data: territories = [] } = useQuery({
    queryKey: ["territories", "all"],
    queryFn: () => api.get<Array<{ id: string; name: string }>>("/territories").then(r => r.data),
    staleTime: 60_000,
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["customers", "all-mini"],
    queryFn: () => api.get<Array<{ id: string; name: string }>>("/customers", { per_page: 200 }).then(r => r.data),
    staleTime: 60_000,
  });
  const [custFilter, setCustFilter] = useState("");
  const { data: products = [] } = useQuery({
    queryKey: ["products", "all"],
    queryFn: () => api.get<Product[]>("/products", { per_page: 200 }).then(r => r.data),
    staleTime: 60_000,
  });
  const productById = useMemo(() => new Map(products.map(p => [p.id, p] as const)), [products]);
  const categories = useMemo(() => [...new Set(products.map(p => p.category))], [products]);
  const brands = useMemo(() => [...new Set(products.map(p => p.brand))], [products]);

  const [form, setForm] = useState<FormState | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [preview, setPreview] = useState({ category: "", qty: "20", unitPrice: "100000" });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["promotions-admin"] });

  const save = useMutation({
    mutationFn: async (f: FormState) => {
      const tiers = f.useTiers
        ? f.tiers.map(t => ({ minQty: t.minQty ? Number(t.minQty) : null, minValue: t.minValue ? Number(t.minValue) : null, giftQty: Number(t.giftQty) || 1 })).filter(t => t.giftQty > 0)
        : null;
      const body: Record<string, unknown> = {
        name: f.name.trim(), description: f.description.trim(), kind: f.kind,
        priority: Number(f.priority) || 0, active: f.active, stackable: f.stackable,
        startsAt: fromDatetimeLocal(f.startsAt), endsAt: fromDatetimeLocal(f.endsAt),
        productId: f.productId || null, category: f.category || null, brand: f.brand || null,
        buyQty: f.useTiers || f.kind === "buy_value_get_gift" ? null : (f.buyQty ? Number(f.buyQty) : null),
        minValue: f.kind === "buy_value_get_gift" && !f.useTiers ? (f.minValue ? Number(f.minValue) : null) : null,
        tiers,
        usageLimitTotal: f.usageLimitTotal.trim() ? Number(f.usageLimitTotal) : null,
        usageLimitPerCustomer: f.usageLimitPerCustomer.trim() ? Number(f.usageLimitPerCustomer) : null,
        customerIds: f.customerIds.length ? f.customerIds : null,
        territoryIds: f.territoryIds.length ? f.territoryIds : null,
        visitorIds: f.visitorIds.length ? f.visitorIds : null,
        giftProductId: f.giftProductId, giftQty: Number(f.giftQty) || 1,
      };
      if (f.id) return api.patch(`/promotions/${f.id}`, body);
      return api.post("/promotions", body);
    },
    onSuccess: () => { toast(form?.id ? "پروموشن به‌روزرسانی شد" : "پروموشن ساخته شد", "success"); setForm(null); invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ذخیره پروموشن", "error"),
  });

  const toggle = useMutation({
    mutationFn: (p: Promotion) => api.patch(`/promotions/${p.id}`, { active: !p.active }),
    onSuccess: () => { toast("وضعیت پروموشن تغییر کرد", "success"); invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا", "error"),
  });

  const duplicate = useMutation({
    mutationFn: async (p: Promotion) => {
      const { id: _id, ...rest } = p as Promotion & { giftProductName?: string | null; triggerProductName?: string | null };
      return api.post("/promotions", { ...rest, name: `${p.name} (کپی)`, active: false, giftProductName: undefined, triggerProductName: undefined });
    },
    onSuccess: () => { toast("نسخهٔ غیرفعال پروموشن ساخته شد — پس از ویرایش فعالش کنید", "success"); invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در کپی", "error"),
  });

  const remove = useMutation({
    mutationFn: (p: Promotion) => api.delete(`/promotions/${p.id}`),
    onSuccess: (res) => { toast((res.data as { deactivated?: boolean; reason?: string }).deactivated ? (res.data as { reason?: string }).reason ?? "غیرفعال شد" : "پروموشن حذف شد", "success"); invalidate(); },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در حذف", "error"),
  });

  const openEdit = (p: Promotion) => setForm({
    id: p.id, name: p.name, description: p.description, kind: p.kind,
    priority: String(p.priority), active: p.active, stackable: p.stackable !== false,
    startsAt: toDatetimeLocal(p.startsAt), endsAt: toDatetimeLocal(p.endsAt),
    productId: p.productId ?? "", category: p.category ?? "", brand: p.brand ?? "",
    buyQty: p.buyQty != null ? String(p.buyQty) : "10", minValue: p.minValue != null ? String(p.minValue) : "100000000",
    usageLimitTotal: p.usageLimitTotal != null ? String(p.usageLimitTotal) : "",
    usageLimitPerCustomer: p.usageLimitPerCustomer != null ? String(p.usageLimitPerCustomer) : "",
    customerIds: p.customerIds ?? [], territoryIds: p.territoryIds ?? [], visitorIds: p.visitorIds ?? [],
    useTiers: !!p.tiers?.length,
    tiers: p.tiers?.length
      ? p.tiers.map(t => ({ minQty: t.minQty != null ? String(t.minQty) : "", minValue: t.minValue != null ? String(t.minValue) : "", giftQty: String(t.giftQty) }))
      : [{ minQty: "10", minValue: "100000000", giftQty: "1" }],
    giftProductId: p.giftProductId, giftQty: String(p.giftQty),
  });

  // sample-cart preview against the CURRENT draft (or a saved promo)
  const previewResult = useMemo(() => {
    if (!previewOpen) return null;
    const qty = Number(preview.qty) || 0;
    const unitPrice = Number(preview.unitPrice) || 0;
    const line: PromoCartLine = { productId: "preview-line", category: preview.category, brand: brands[0] ?? "", qty, unitPrice };
    const promosToUse = form && form.id ? promos.filter(p => p.id === form.id || true) : promos;
    return evaluatePromotions([line], promosToUse, productById);
  }, [previewOpen, preview, promos, productById, brands, form]);

  // "Now" for the status badges is sampled once and only re-read from a timer, so render
  // stays pure and a campaign whose window just opened/closed flips without a reload.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const statusOf = (p: Promotion) => {
    if (!p.active) return { label: "غیرفعال", tone: "slate" as const };
    if (p.startsAt && Date.parse(p.startsAt) > nowMs) return { label: "زمان‌بندی‌شده", tone: "sky" as const };
    if (p.endsAt && Date.parse(p.endsAt) < nowMs) return { label: "منقضی", tone: "rose" as const };
    return { label: "فعال", tone: "green" as const };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Gift size={20} className="text-brand-700" />هدایا و پروموشن‌ها</h1>
          <ReadOnlyNotice feature="promotions" className="mt-2" />
          <p className="mt-0.5 text-[11px] text-slate-500">مدیریت کمپین‌های هدیه — ارزش هدایا همیشه در سرور از مأخذ کالا محاسبه می‌شود</p>
        </div>
        <div className="flex items-center gap-2">
          <DemoBadge />
          {canManage && <Button size="sm" onClick={() => setForm({ ...emptyForm })}><Plus size={14} />پروموشن جدید</Button>}
        </div>
      </div>

      <Card>
        <CardHeader title={`کمپین‌ها (${toFaDigits(promos.length)})`} subtitle="اولویت بالاتر زودتر اعمال می‌شود؛ هر کالای هدیه فقط یک‌بار در سفارش اعطا می‌شود؛ ردهٔ عمیق‌تر برنده است" />
        {isLoading ? <Spinner /> : promos.length === 0 ? (
          <EmptyState title="پروموشنی تعریف نشده" description="یک کمپین هدیه بسازید؛ قوانینش در سفارش جدید اعمال می‌شود" icon={Gift} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-right text-[11px]">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] text-slate-400">
                  <th className="p-2">نام</th><th className="p-2">نوع</th><th className="p-2">اولویت</th><th className="p-2">هدیه</th><th className="p-2">دوره</th><th className="p-2">وضعیت</th>{canManage && <th className="p-2">عملیات</th>}
                </tr>
              </thead>
              <tbody>
                {promos.map(p => {
                  const st = statusOf(p);
                  const gift = productById.get(p.giftProductId);
                  return (
                    <tr key={p.id} className="border-b border-slate-50 align-middle hover:bg-slate-50/60">
                      <td className="p-2">
                        <Link href={`/promotions/${encodeURIComponent(p.id)}`} className="font-extrabold text-brand-700 hover:underline">{p.name} ←</Link>
                        <div className="max-w-56 truncate text-[9px] text-slate-400">{p.description}</div>
                      </td>
                      <td className="p-2 text-slate-500">{KIND_LABELS[p.kind]}</td>
                      <td className="p-2 font-num text-slate-600">{toFaDigits(p.priority)}</td>
                      <td className="p-2 text-slate-600">{gift?.name ?? p.giftProductId} × {toFaDigits(p.giftQty)}{p.tiers?.length ? <span className="mr-1 text-[8px] text-sky-600">+ ردهٔ‌بندی</span> : null}</td>
                      <td className="p-2 text-[9px] text-slate-400">{p.startsAt ? formatJalali(p.startsAt, true) : "—"} ← {p.endsAt ? formatJalali(p.endsAt, true) : "بدون انقضا"}
                        {(p.usageLimitTotal != null || p.usageLimitPerCustomer != null || p.customerIds?.length || p.territoryIds?.length || p.visitorIds?.length) ? <span className="mt-0.5 block font-bold text-violet-600">محدودیت/دامنه‌دار</span> : null}
                      </td>
                      <td className="p-2"><Badge tone={st.tone}>{st.label}</Badge></td>
                      {canManage && (
                        <td className="p-2">
                          <div className="flex items-center gap-1">
                            <button title={p.active ? "غیرفعال‌سازی" : "فعال‌سازی"} onClick={() => toggle.mutate(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">{p.active ? <PowerOff size={14} /> : <Power size={14} />}</button>
                            <button title="ویرایش" onClick={() => openEdit(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-700"><Pencil size={14} /></button>
                            <button title="کپی" onClick={() => duplicate.mutate(p)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Copy size={14} /></button>
                            <button title="حذف (در صورت استفاده: غیرفعال می‌شود)" onClick={() => { if (confirm(`حذف «${p.name}»؟ در صورت استفاده در سفارش‌ها به‌جای حذف، غیرفعال می‌شود.`)) remove.mutate(p); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ── Sample-cart rule preview ── */}
      <Card>
        <CardHeader icon={Eye} title="پیش‌نمایش قانون روی سبد نمونه" subtitle="یک سبد فرضی بسازید و ببینید کدام قوانین اعمال/رد می‌شوند — کد همان موتور واقعی سفارش است" />
        <div className="flex flex-wrap items-end gap-2 p-1">
          <div><Label>رده کالا</Label>
            <Select value={preview.category} onChange={e => setPreview(v => ({ ...v, category: e.target.value }))} className="h-9 w-44 text-[11px]">
              <option value="">— انتخاب —</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
          <div><Label>تعداد</Label><Input type="number" min={1} value={preview.qty} onChange={e => setPreview(v => ({ ...v, qty: e.target.value }))} className="h-9 w-24 text-[11px]" dir="ltr" /></div>
          <div><Label>قیمت واحد (ریال)</Label><Input type="number" min={0} value={preview.unitPrice} onChange={e => setPreview(v => ({ ...v, unitPrice: e.target.value }))} className="h-9 w-36 text-[11px]" dir="ltr" /></div>
          <Button size="sm" variant="ghost" onClick={() => setPreviewOpen(v => !v)}>{previewOpen ? "بستن پیش‌نمایش" : "اجرای پیش‌نمایش"}</Button>
        </div>
        {previewOpen && previewResult && (
          <div className="mt-2 grid gap-2 border-t border-slate-100 pt-2 text-[10px] md:grid-cols-3">
            <div>
              <div className="mb-1 font-extrabold text-emerald-700">اعمال‌شده ({toFaDigits(previewResult.applied.length)})</div>
              {previewResult.applied.length === 0 ? <p className="text-slate-400">هیچ</p> : previewResult.applied.map(a => <p key={a.promotion.id} className="text-slate-600">«{a.promotion.name}» → {toFaDigits(a.giftQty)} عدد {productById.get(a.giftProductId)?.name ?? a.giftProductId}</p>)}
            </div>
            <div>
              <div className="mb-1 font-extrabold text-amber-700">نزدیک به فعال‌شدن ({toFaDigits(previewResult.hints.length)})</div>
              {previewResult.hints.length === 0 ? <p className="text-slate-400">هیچ</p> : previewResult.hints.map(h => <p key={h.promotion.id} className="text-slate-600">«{h.promotion.name}»: {h.explanation}</p>)}
            </div>
            <div>
              <div className="mb-1 font-extrabold text-rose-700">ردشده ({toFaDigits(previewResult.skipped.length)})</div>
              {previewResult.skipped.length === 0 ? <p className="text-slate-400">هیچ</p> : previewResult.skipped.map(sk => <p key={sk.promotion.id} className="text-slate-600">«{sk.promotion.name}»: {sk.explanation}</p>)}
            </div>
          </div>
        )}
      </Card>

      {/* ── Create/Edit modal ── */}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "ویرایش پروموشن" : "پروموشن جدید"} size="lg"
        footer={<>
          <Button variant="ghost" size="sm" onClick={() => setForm(null)}>انصراف</Button>
          <Button size="sm" disabled={!form?.name.trim() || !form.giftProductId || save.isPending} onClick={() => form && save.mutate(form)}>{save.isPending ? "در حال ذخیره…" : "ذخیره"}</Button>
        </>}>
        {form && (
          <div className="grid gap-3 text-[11px] sm:grid-cols-2">
            <div className="sm:col-span-2"><Label>نام کمپین *</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="h-9 text-[11px]" autoFocus /></div>
            <div className="sm:col-span-2"><Label>توضیحات</Label><Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} className="text-[11px]" /></div>
            <div><Label>نوع قانون</Label>
              <Select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as PromotionKind })} className="h-9 text-[11px]">
                {(Object.keys(KIND_LABELS) as PromotionKind[]).map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
              </Select>
            </div>
            <div><Label>اولویت (بزرگ‌تر = زودتر اعمال می‌شود)</Label><Input type="number" value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className="h-9 text-[11px]" dir="ltr" /></div>

            {form.kind === "buy_x_get_y" && (
              <div className="sm:col-span-2"><Label>کالای محرک</Label>
                <Select value={form.productId} onChange={e => setForm({ ...form, productId: e.target.value })} className="h-9 text-[11px]">
                  <option value="">— انتخاب کالا —</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </div>
            )}
            {(form.kind === "category_gift" || form.kind === "buy_value_get_gift") && (
              <div><Label>رده کالا{form.kind === "buy_value_get_gift" ? " (اختیاری — کل سفارش)" : " *"}</Label><Input list="cats" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className="h-9 text-[11px]" placeholder="مثلاً سیم و کابل" /><datalist id="cats">{categories.map(c => <option key={c} value={c} />)}</datalist></div>
            )}
            {form.kind === "brand_gift" && (
              <div><Label>برند</Label><Input list="brands" value={form.brand} onChange={e => setForm({ ...form, brand: e.target.value })} className="h-9 text-[11px]" placeholder="مثلاً پارس‌اتوماسیون" /><datalist id="brands">{brands.map(b => <option key={b} value={b} />)}</datalist></div>
            )}

            <div className="sm:col-span-2">
              <label className="flex cursor-pointer items-center gap-2 text-[10px] font-bold text-slate-500"><input type="checkbox" checked={form.useTiers} onChange={e => setForm({ ...form, useTiers: e.target.checked })} />ردهٔ‌بندی آستانه‌ها (به‌جای آستانهٔ تکی)</label>
            </div>
            {form.useTiers ? (
              <div className="sm:col-span-2 space-y-1">
                <Label>رده‌ها — ردهٔ عمیق‌تر برنده است (هدایا جمع نمی‌شوند)</Label>
                {form.tiers.map((t, i) => (
                  <div key={i} className="flex items-center gap-1">
                    {form.kind === "buy_value_get_gift"
                      ? <Input type="number" placeholder="مبلغ مینیمم (ریال)" value={t.minValue} onChange={e => { const tiers = [...form.tiers]; tiers[i] = { ...t, minValue: e.target.value }; setForm({ ...form, tiers }); }} className="h-8 flex-1 text-[11px]" dir="ltr" />
                      : <Input type="number" placeholder="تعداد مینیمم" value={t.minQty} onChange={e => { const tiers = [...form.tiers]; tiers[i] = { ...t, minQty: e.target.value }; setForm({ ...form, tiers }); }} className="h-8 flex-1 text-[11px]" dir="ltr" />}
                    <Input type="number" placeholder="تعداد هدیه" value={t.giftQty} onChange={e => { const tiers = [...form.tiers]; tiers[i] = { ...t, giftQty: e.target.value }; setForm({ ...form, tiers }); }} className="h-8 w-24 text-[11px]" dir="ltr" />
                    <button onClick={() => setForm({ ...form, tiers: form.tiers.filter((_, j) => j !== i) })} className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500" aria-label="حذف رده"><X size={13} /></button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, tiers: [...form.tiers, { minQty: "", minValue: "", giftQty: "1" }] })}><Plus size={12} />افزودن رده</Button>
              </div>
            ) : form.kind === "buy_value_get_gift" ? (
              <div><Label>آستانهٔ مبلغ (ریال)</Label><Input type="number" value={form.minValue} onChange={e => setForm({ ...form, minValue: e.target.value })} className="h-9 text-[11px]" dir="ltr" /></div>
            ) : (
              <div><Label>تعداد محرک</Label><Input type="number" value={form.buyQty} onChange={e => setForm({ ...form, buyQty: e.target.value })} className="h-9 text-[11px]" dir="ltr" /></div>
            )}

            <div><Label>کالای هدیه *</Label>
              <Select value={form.giftProductId} onChange={e => setForm({ ...form, giftProductId: e.target.value })} className="h-9 text-[11px]">
                <option value="">— انتخاب —</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </div>
            <div><Label>تعداد هدیهٔ هر اعمال</Label><Input type="number" min={1} value={form.giftQty} onChange={e => setForm({ ...form, giftQty: e.target.value })} className="h-9 text-[11px]" dir="ltr" /></div>

            <div className="sm:col-span-2 rounded-xl border border-slate-100 bg-slate-50/60 p-2">
              <div className="mb-1.5 text-[9px] font-extrabold text-slate-500">سقف اعطا و دامنهٔ کمپین <span className="font-normal text-slate-400">(خالی = نامحدود / همه)</span></div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div><Label>سقف کل اعطا (تعداد بار)</Label><Input type="number" min={1} value={form.usageLimitTotal} onChange={e => setForm({ ...form, usageLimitTotal: e.target.value })} placeholder="مثلاً ۵۰۰" className="h-9 text-[11px]" dir="ltr" /></div>
                <div><Label>سقف اعطا برای هر مشتری</Label><Input type="number" min={1} value={form.usageLimitPerCustomer} onChange={e => setForm({ ...form, usageLimitPerCustomer: e.target.value })} placeholder="مثلاً ۱" className="h-9 text-[11px]" dir="ltr" /></div>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <div>
                  <Label>ویزیتورها</Label>
                  <div className="mt-1 max-h-24 space-y-0.5 overflow-y-auto rounded-lg border border-slate-100 bg-white p-1.5">
                    {visitors.map(v => (
                      <label key={v.id} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-slate-600"><input type="checkbox" checked={form.visitorIds.includes(v.id)} onChange={() => setForm({ ...form, visitorIds: form.visitorIds.includes(v.id) ? form.visitorIds.filter(x => x !== v.id) : [...form.visitorIds, v.id] })} />{v.name}</label>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>قلمروها</Label>
                  <div className="mt-1 max-h-24 space-y-0.5 overflow-y-auto rounded-lg border border-slate-100 bg-white p-1.5">
                    {territories.map(t => (
                      <label key={t.id} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-slate-600"><input type="checkbox" checked={form.territoryIds.includes(t.id)} onChange={() => setForm({ ...form, territoryIds: form.territoryIds.includes(t.id) ? form.territoryIds.filter(x => x !== t.id) : [...form.territoryIds, t.id] })} />{t.name}</label>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>مشتریان ({toFaDigits(form.customerIds.length)} انتخاب)</Label>
                  <input value={custFilter} onChange={e => setCustFilter(e.target.value)} placeholder="فیلتر نام…" className="mt-1 h-6 w-full rounded border border-slate-100 px-1.5 text-[9px] outline-none" />
                  <div className="mt-0.5 max-h-20 space-y-0.5 overflow-y-auto rounded-lg border border-slate-100 bg-white p-1.5">
                    {customers.filter(c => !custFilter.trim() || c.name.includes(custFilter.trim())).slice(0, 60).map(c => (
                      <label key={c.id} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-slate-600"><input type="checkbox" checked={form.customerIds.includes(c.id)} onChange={() => setForm({ ...form, customerIds: form.customerIds.includes(c.id) ? form.customerIds.filter(x => x !== c.id) : [...form.customerIds, c.id] })} />{c.name}</label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <JalaliDatePicker label="شروع (ساعت سازمان)" withTime value={form.startsAt} onChange={startsAt => setForm({ ...form, startsAt })} />
            <JalaliDatePicker label="پایان (ساعت سازمان)" withTime value={form.endsAt} onChange={endsAt => setForm({ ...form, endsAt })} />

            <label className="flex cursor-pointer items-center gap-2 text-[10px] font-bold text-slate-500"><input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />فعال باشد</label>
            <label className="flex cursor-pointer items-center gap-2 text-[10px] font-bold text-slate-500" title="اگر برنده شود، هیچ پروموشن دیگری در این سفارش اعمال نمی‌شود"><input type="checkbox" checked={form.stackable} onChange={e => setForm({ ...form, stackable: e.target.checked })} />قابل تجمیع با سایر پروموشن‌ها</label>
          </div>
        )}
      </Modal>
    </div>
  );
}
