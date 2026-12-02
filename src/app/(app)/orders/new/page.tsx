"use client";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  ArrowRight, Search, ShoppingCart, Trash2, Minus, Plus, Save, Send, UserRound, Building2, Package,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Card, Badge, Input, Select, Textarea, DemoBadge, useToast, EmptyState } from "@/components/ui";
import { cn, formatToman, toFaDigits } from "@/lib/format";
import type { Customer, Product, User } from "@/lib/types";

interface CartLine { product: Product; qty: number; discountPct: number; }

const CATEGORY_TONE: Record<string, string> = {
  "سیم و کابل": "bg-amber-50 text-amber-700", "روشنایی": "bg-yellow-50 text-yellow-700",
  "آیفون تصویری": "bg-sky-50 text-sky-700", "قفل برقی": "bg-slate-100 text-slate-600",
  "فن و تهویه": "bg-teal-50 text-teal-700", "کلید و پریز": "bg-violet-50 text-violet-700",
  "محافظ و حفاظت": "bg-rose-50 text-rose-700", "آسانسور و پروژه‌ای": "bg-orange-50 text-orange-700", "لوله و حفاظ": "bg-lime-50 text-lime-700",
};

function NewOrderInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const [customerId, setCustomerId] = useState(searchParams.get("customer") ?? "");
  const [visitorId, setVisitorId] = useState("");
  const [visitId, setVisitId] = useState("");
  const [notes, setNotes] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);

  const { data: products = [] } = useQuery({ queryKey: ["products-all"], queryFn: () => api.get<Product[]>("/products", { per_page: 50 }).then(r => r.data) });
  const { data: customers = [] } = useQuery({ queryKey: ["customers-lite"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: openVisits = [] } = useQuery({
    queryKey: ["open-visits", customerId],
    queryFn: () => api.get<Array<{ id: string; plannedAt: string; status: string }>>("/visits", { customer_id: customerId, per_page: 10 }).then(r => r.data),
    enabled: !!customerId,
  });

  const categories = useMemo(() => [...new Set(products.map(p => p.category))], [products]);
  const filteredProducts = useMemo(() => products.filter(p => {
    if (category && p.category !== category) return false;
    if (q.trim() && !`${p.name} ${p.sku}`.includes(q.trim())) return false;
    return true;
  }), [products, category, q]);

  const addToCart = (p: Product) => setCart(c => {
    const i = c.findIndex(l => l.product.id === p.id);
    if (i >= 0) { const next = [...c]; next[i] = { ...next[i], qty: next[i].qty + 1 }; return next; }
    return [...c, { product: p, qty: 1, discountPct: 0 }];
  });
  const setQty = (id: string, qty: number) => setCart(c => qty <= 0 ? c.filter(l => l.product.id !== id) : c.map(l => l.product.id === id ? { ...l, qty } : l));
  const setDiscount = (id: string, discountPct: number) => setCart(c => c.map(l => l.product.id === id ? { ...l, discountPct: Math.min(50, Math.max(0, discountPct)) } : l));
  const removeLine = (id: string) => setCart(c => c.filter(l => l.product.id !== id));

  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const subtotal = cart.reduce((s, l) => s + l.qty * l.product.price, 0);
  const total = cart.reduce((s, l) => s + l.qty * l.product.price * (1 - l.discountPct / 100), 0);
  const discountSum = subtotal - total;

  const submit = useMutation({
    mutationFn: (asDraft: boolean) => api.post<{ id: string }>("/orders", {
      customerId, visitorId, visitId: visitId || null, notes, asDraft,
      items: cart.map(l => ({ productId: l.product.id, qty: l.qty, unitPrice: l.product.price, discountPct: l.discountPct })),
    }),
    onSuccess: (res, asDraft) => {
      toast(asDraft ? "پیش‌نویس سفارش ذخیره شد" : "سفارش ثبت و برای تأیید ارسال شد", "success");
      router.push(`/orders/${res.data.id}`);
    },
    onError: (e) => toast(e instanceof Error ? e.message : "خطا در ثبت سفارش", "error"),
  });

  const selectedCustomer = customers.find(c => c.id === customerId);
  const valid = customerId && visitorId && cart.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/orders")} className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-brand-700"><ArrowRight size={14} />سفارشات</button>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><ShoppingCart size={20} className="text-brand-700" />سفارش جدید میدانی</h1>
        </div>
        <DemoBadge />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        {/* ── Product picker ── */}
        <Card className="xl:col-span-3">
          <div className="border-b border-slate-100 p-3">
            <div className="relative">
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={e => setQ(e.target.value)} placeholder="جستجوی محصول با نام یا کد کالا..." className="h-10 pr-9 text-[12px]" aria-label="جستجوی محصول" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <button onClick={() => setCategory("")} className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors", !category ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500")}>همه ({toFaDigits(products.length)})</button>
              {categories.map(c => <button key={c} onClick={() => setCategory(c)} className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors", category === c ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500")}>{c}</button>)}
            </div>
          </div>
          <div className="grid max-h-[560px] grid-cols-1 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
            {filteredProducts.map(p => (
              <button key={p.id} onClick={() => addToCart(p)}
                className="group flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/40 p-2.5 text-right transition-all hover:border-brand-400 hover:bg-brand-50/50 hover:shadow-sm">
                <div className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-lg", CATEGORY_TONE[p.category] ?? "bg-slate-100 text-slate-500")}><Package size={20} /></div>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[10.5px] font-bold leading-5 text-slate-700" title={p.name}>{p.name}</span>
                  <span className="block text-[8.5px] text-slate-400 font-num">{p.sku} · موجودی: {toFaDigits(p.stock)}</span>
                  <span className="mt-0.5 block text-[11px] font-extrabold text-brand-800 font-num">{formatToman(p.price)}</span>
                </span>
                <Plus size={16} className="shrink-0 text-slate-300 transition-colors group-hover:text-brand-600" />
              </button>
            ))}
            {!filteredProducts.length && <div className="col-span-full"><EmptyState title="محصولی یافت نشد" icon={Package} /></div>}
          </div>
        </Card>

        {/* ── Cart & checkout ── */}
        <Card className="flex flex-col xl:col-span-2">
          <div className="border-b border-slate-100 p-3">
            <div className="grid gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-500">مشتری *</label>
                <Select value={customerId} onChange={e => setCustomerId(e.target.value)} aria-label="انتخاب مشتری">
                  <option value="">انتخاب مشتری…</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
                {selectedCustomer && <p className="mt-1 flex items-center gap-1 text-[9px] text-slate-400"><Building2 size={9} />{selectedCustomer.category} · مانده‌حساب: <b className="font-num">{selectedCustomer.outstandingBalance > 0 ? formatToman(selectedCustomer.outstandingBalance, true) : "تسویه"}</b></p>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">ویزیتور ثبت‌کننده *</label>
                  <Select value={visitorId} onChange={e => setVisitorId(e.target.value)}>
                    <option value="">انتخاب…</option>
                    {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">مرتبط با ویزیت</label>
                  <Select value={visitId} onChange={e => setVisitId(e.target.value)} disabled={!customerId}>
                    <option value="">بدون ویزیت</option>
                    {openVisits.map(v => <option key={v.id} value={v.id}>{new Date(v.plannedAt).toLocaleDateString("fa-IR")} — {v.status === "completed" ? "تکمیل‌شده" : "برنامه‌ریزی‌شده"}</option>)}
                  </Select>
                </div>
              </div>
            </div>
          </div>

          {/* Cart lines */}
          <div className="flex-1 overflow-y-auto p-3">
            {cart.length === 0 ? (
              <div className="grid h-full min-h-40 place-items-center"><EmptyState title="سبد سفارش خالی است" description="روی محصولات سمت راست کلیک کنید تا به سبد اضافه شوند." icon={ShoppingCart} /></div>
            ) : (
              <ul className="space-y-2">
                {cart.map(l => (
                  <li key={l.product.id} className="rounded-xl border border-slate-100 bg-white p-2 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10.5px] font-bold leading-5 text-slate-700">{l.product.name}</p>
                        <p className="text-[9px] text-slate-400 font-num">{formatToman(l.product.price)} / {l.product.unit}</p>
                      </div>
                      <button onClick={() => removeLine(l.product.id)} className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500" aria-label="حذف ردیف"><Trash2 size={14} /></button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button onClick={() => setQty(l.product.id, l.qty - 1)} className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50" aria-label="کاهش تعداد"><Minus size={11} /></button>
                        <input type="number" min={1} value={l.qty} onChange={e => setQty(l.product.id, Number(e.target.value))} aria-label="تعداد" className="h-6 w-12 rounded-md border border-slate-200 text-center text-[11px] font-num" />
                        <button onClick={() => setQty(l.product.id, l.qty + 1)} className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50" aria-label="افزایش تعداد"><Plus size={11} /></button>
                        <span className="mr-1 text-[9px] text-slate-400">{l.product.unit}</span>
                      </div>
                      <label className="flex items-center gap-1 text-[9px] text-slate-400">تخفیف٪
                        <input type="number" min={0} max={50} value={l.discountPct} onChange={e => setDiscount(l.product.id, Number(e.target.value))} className="h-6 w-12 rounded-md border border-slate-200 text-center text-[10px] font-num" />
                      </label>
                      <span className="text-[10.5px] font-extrabold text-slate-700 font-num">{formatToman(l.qty * l.product.price * (1 - l.discountPct / 100), true)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="یادداشت سفارش (اختیاری)…" className="mt-2" aria-label="یادداشت سفارش" />
          </div>

          {/* Totals + submit */}
          <div className="border-t border-slate-100 p-3">
            <div className="space-y-1 text-[10.5px] text-slate-500">
              <div className="flex justify-between"><span>جمع اقلام ({toFaDigits(cartCount)} عدد)</span><span className="font-num">{formatToman(subtotal)}</span></div>
              <div className="flex justify-between"><span>تخفیف</span><span className="font-num text-rose-600">-{formatToman(discountSum)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-1.5 text-[13px] font-extrabold text-slate-800"><span>مبلغ قابل پرداخت</span><span className="font-num text-brand-800">{formatToman(total)}</span></div>
            </div>
            <p className="mt-1 text-[8.5px] text-slate-400">قیمت و موجودی کالاها نمایشی (DEMO) هستند.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="secondary" disabled={!valid || submit.isPending} onClick={() => submit.mutate(true)}><Save size={14} />ذخیره پیش‌نویس</Button>
              <Button disabled={!valid || submit.isPending} onClick={() => submit.mutate(false)} className="bg-brand-700 hover:bg-brand-800"><Send size={14} />ثبت و ارسال برای تأیید</Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function NewOrderPage() {
  return <Suspense fallback={<div className="p-8 text-center text-slate-400">در حال بارگذاری…</div>}><NewOrderInner /></Suspense>;
}
