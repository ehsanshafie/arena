"use client";
import { Suspense, useCallback, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, Search, ShoppingCart, Trash2, Minus, Plus, Save, Send, Building2, Package,
  Gift, BadgePercent, CreditCard, AlertCircle, Info, XCircle, ShieldCheck, Clock3,
} from "lucide-react";
import { api, ApiError } from "@/infrastructure/api/client";
import { Button, Card, Badge, Input, Select, Textarea, DemoBadge, useToast, EmptyState } from "@/components/ui";
import { cn, formatJalali, formatTime, formatToman, toFaDigits } from "@/lib/format";
import { normalizeOrderSearch } from "@/lib/order-entry";
import { evaluatePromotions, type PromoCartLine } from "@/lib/promotions";
import { DISCOUNT_LIMIT_PCT, computeOrderTotals } from "@/lib/order-math";
import { resolveUnitPrice, PRICE_TIER_SHORT } from "@/lib/pricing";
import { outbox } from "@/lib/offline-outbox";
import { useAuth } from "@/lib/store/auth";
import {
  ORDER_PAYMENT_METHOD_LABELS, type Customer, type Product, type User, type Promotion, type OrderPaymentMethod,
} from "@/lib/types";

interface CartLine { product: Product; qty: number; discountPct: number }
interface ManualGift { product: Product; qty: number; reason: string }

const CATEGORY_TONE: Record<string, string> = {
  "سیم و کابل": "bg-amber-50 text-amber-700", "روشنایی": "bg-yellow-50 text-yellow-700",
  "آیفون تصویری": "bg-sky-50 text-sky-700", "قفل برقی": "bg-slate-100 text-slate-600",
  "فن و تهویه": "bg-teal-50 text-teal-700", "کلید و پریز": "bg-violet-50 text-violet-700",
  "محافظ و حفاظت": "bg-rose-50 text-rose-700", "آسانسور و پروژه‌ای": "bg-orange-50 text-orange-700", "لوله و حفاظ": "bg-lime-50 text-lime-700",
};

type PromotionRow = Promotion & { giftProductName?: string | null; usageCount: number; customerUsageCount: number };

/** Idempotency key: one per cart session, so a retried submit replays the same order. */
const newRequestId = () => `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function QuantityControl({ name, qty, stock, onChange }: { name: string; qty: number; stock: number; onChange: (qty: number) => void }) {
  // `draft` keeps what the user is typing; when it is empty we show the canonical qty.
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? String(qty);
  const setValue = setDraft;
  const commit = () => {
    const normalized = value.replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
    const amount = Number(normalized);
    if (!normalized.trim() || !Number.isFinite(amount)) { setValue(null); return; }
    const next = Math.max(1, Math.min(stock, Math.floor(amount)));
    setValue(null); onChange(next);
  };
  return <div className="flex items-center gap-1">
    <button type="button" onClick={() => onChange(qty - 1)} disabled={qty <= 1} className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40" aria-label={`کاهش تعداد ${name}`}><Minus size={15} /></button>
    <input type="text" inputMode="numeric" value={value} onChange={e => setValue(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label={`تعداد ${name}`} className="h-11 w-14 rounded-lg border border-slate-200 text-center text-sm font-num" />
    <button type="button" onClick={() => onChange(qty + 1)} disabled={qty >= stock} className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40" aria-label={`افزایش تعداد ${name}`}><Plus size={15} /></button>
  </div>;
}


function NewOrderInner() {
  const router = useRouter();
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { user } = useAuth();
  const [customerId, setCustomerId] = useState(searchParams.get("customer") ?? "");
  const [visitorId, setVisitorId] = useState(searchParams.get("visitor") ?? "");
  const [visitId, setVisitId] = useState(searchParams.get("visit") ?? "");
  const effectiveVisitorId = user?.role === "visitor" ? user.id : visitorId;
  const [notes, setNotes] = useState("");
  const [orderError, setOrderError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>("transfer");
  const [quotationDays, setQuotationDays] = useState(0); // 0 = normal order
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [manualGifts, setManualGifts] = useState<ManualGift[]>([]);
  const [giftProductId, setGiftProductId] = useState("");
  const [giftQty, setGiftQty] = useState(1);
  const [giftReason, setGiftReason] = useState("");
  // Idempotency: one key per cart session — duplicate submits replay the same order.
  // Filled lazily on the first submit so rendering stays pure.
  const clientRequestId = useRef<string | null>(null);

  const { data: products = [], isLoading: productsLoading, isError: productsError, refetch: refetchProducts } = useQuery({ queryKey: ["order-products"], queryFn: () => api.get<Product[]>("/products", { per_page: 200 }).then(r => r.data) });
  const { data: customers = [], isLoading: customersLoading, isError: customersError, refetch: refetchCustomers } = useQuery({ queryKey: ["customers-lite"], queryFn: () => api.get<Customer[]>("/customers", { per_page: 200 }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const { data: openVisits = [], isLoading: visitsLoading, isError: visitsError } = useQuery({
    queryKey: ["open-visits", customerId],
    queryFn: () => api.get<Array<{ id: string; plannedAt: string; status: string; visitorId: string; orderId: string | null }>>("/visits", { customer_id: customerId, per_page: 200 }).then(r => r.data),
    enabled: !!customerId,
  });
  const { data: promotions = [], isLoading: promotionsLoading, isError: promotionsError, refetch: refetchPromotions } = useQuery({ queryKey: ["promotions", customerId], queryFn: () => api.get<PromotionRow[]>("/promotions", { customer_id: customerId }).then(r => r.data), staleTime: 60_000 });

  // customer price tier resolution — preview only; server re-resolves authoritatively
  const priceTier = useMemo(() => {
    const c = customers.find(c => c.id === customerId);
    return (c?.priceTier ?? "retail") as import("@/lib/types").PriceTier;
  }, [customers, customerId]);
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const effPrice = useCallback((p: Product) => resolveUnitPrice(productById.get(p.id) ?? p, priceTier), [priceTier, productById]);
  const categories = useMemo(() => [...new Set(products.map(p => p.category))], [products]);
  const filteredProducts = useMemo(() => products.filter(p => {
    if (category && p.category !== category) return false;
    if (q.trim() && !normalizeOrderSearch(`${p.name} ${p.sku} ${p.brand}`).includes(normalizeOrderSearch(q))) return false;
    return true;
  }), [products, category, q]);

  const addToCart = (p: Product) => setCart(c => {
    if (p.stock <= 0 || (c.find(l => l.product.id === p.id)?.qty ?? 0) >= p.stock) return c;
    const i = c.findIndex(l => l.product.id === p.id);
    if (i >= 0) { const next = [...c]; next[i] = { ...next[i], qty: next[i].qty + 1 }; return next; }
    return [...c, { product: p, qty: 1, discountPct: 0 }];
  });
  const setQty = (id: string, qty: number) => {
    if (!Number.isFinite(qty)) return;
    setCart(c => qty <= 0 ? c.filter(l => l.product.id !== id) : c.map(l => l.product.id === id ? { ...l, qty: Math.min(productById.get(id)?.stock ?? l.product.stock, Math.floor(qty)) } : l));
  };
  const maxDiscount = user ? DISCOUNT_LIMIT_PCT[user.role] : 0;
  const setDiscount = (id: string, discountPct: number) => setCart(c => c.map(l => l.product.id === id ? { ...l, discountPct: Math.min(maxDiscount, Math.max(0, discountPct || 0)) } : l));
  const removeLine = (id: string) => setCart(c => c.filter(l => l.product.id !== id));

  // ── Totals (preview; server recomputes authoritative values at submit) ──
  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const { subtotal, total } = computeOrderTotals(cart.map(l => ({ productId: l.product.id, qty: l.qty, unitPrice: effPrice(l.product), discountPct: l.discountPct })));
  const discountSum = subtotal - total;

  // ── Free-goods engine (preview) ──
  const promoLines: PromoCartLine[] = useMemo(() => cart.map(l => ({
    productId: l.product.id, category: (productById.get(l.product.id) ?? l.product).category, brand: (productById.get(l.product.id) ?? l.product).brand,
    qty: l.qty, unitPrice: effPrice(l.product),
  })), [cart, effPrice, productById]);
  const promoEval = useMemo(() => evaluatePromotions(promoLines, promotions, productById, new Date(), { customerId, territoryId: customers.find(c => c.id === customerId)?.territoryId, visitorId: effectiveVisitorId, usageByPromotionId: new Map(promotions.map(p => [p.id, p.usageCount])), customerUsageByPromotionId: new Map(promotions.map(p => [p.id, p.customerUsageCount])) }), [promoLines, promotions, productById, customers, customerId, effectiveVisitorId]);
  const appliedPromoGifts = promoEval.applied.map(a => ({ productId: a.giftProductId, qty: a.giftQty, reason: "promotion" as const, promotionId: a.promotion.id, promotionName: a.promotion.name, unitPrice: productById.get(a.giftProductId)?.price ?? 0 }));
  const manualGiftLines = manualGifts.map(g => ({ productId: g.product.id, qty: g.qty, reason: "manual" as const, promotionId: null, promotionName: null, manualReason: g.reason, unitPrice: g.product.price }));
  const allGifts = [...appliedPromoGifts, ...manualGiftLines];
  const giftValue = allGifts.reduce((s, g) => s + g.qty * g.unitPrice, 0);
  const paidStockProblems = cart.flatMap(line => {
    const product = productById.get(line.product.id);
    return !product || line.qty > product.stock ? [product?.name ?? line.product.name] : [];
  });
  const insufficientGifts = allGifts.reduce((totals, gift) => totals.set(gift.productId, (totals.get(gift.productId) ?? 0) + gift.qty), new Map<string, number>());
  const giftStockProblems = [...insufficientGifts].flatMap(([id, qty]) => {
    const product = productById.get(id);
    const paidQty = cart.find(line => line.product.id === id)?.qty ?? 0;
    return !product || qty + paidQty > product.stock ? [product?.name ?? "کالای هدیه"] : [];
  });
  const hintsToShow = promoEval.hints.filter(h => (h.remainingUnits ?? 0) > 0 || (h.remainingValue ?? 0) > 0).slice(0, 2);
  const skippedToShow = promoEval.skipped.filter(s => s.reason === "expired" || s.reason === "conflict_gift").slice(0, 2);

  // ── Credit check ──
  const selectedCustomer = customers.find(c => c.id === customerId);
  const creditAvailable = selectedCustomer ? selectedCustomer.creditLimit - selectedCustomer.outstandingBalance : null;
  const creditExceeded = creditAvailable != null && total > creditAvailable;

  const canManageDiscount = user?.role === "general_manager" || user?.role === "sales_supervisor";
  const addManualGift = () => {
    const p = productById.get(giftProductId);
    if (!p) { toast("کالای هدیه را انتخاب کنید", "error"); return; }
    if (!Number.isInteger(giftQty) || giftQty < 1 || giftQty > 500) { toast("تعداد هدیه باید عددی بین ۱ و ۵۰۰ باشد", "error"); return; }
    if (!giftReason.trim()) { toast("ذکر دلیل هدیه دستی الزامی است", "error"); return; }
    if (manualGifts.some(g => g.product.id === p.id)) { toast("این کالا قبلاً به‌عنوان هدیه اضافه شده است", "error"); return; }
    setManualGifts(g => [...g, { product: p, qty: Math.max(1, giftQty), reason: giftReason.trim() }]);
    setGiftProductId(""); setGiftQty(1); setGiftReason("");
  };

  const buildPayload = (asDraft: boolean) => ({
    customerId, visitorId: effectiveVisitorId, visitId: visitId || null, notes, asDraft,
    paymentMethod, clientRequestId: clientRequestId.current,
    ...(quotationDays ? { quotationDays } : {}),
    items: cart.map(l => ({ productId: l.product.id, qty: l.qty, unitPrice: effPrice(l.product), discountPct: l.discountPct })),
    gifts: allGifts.map(g => ({ ...g, promotionId: g.promotionId ?? null, promotionName: g.promotionName ?? null, manualReason: "manualReason" in g ? g.manualReason : null })),
  });

  const resetForNext = () => {
    setCart([]); setNotes(""); setManualGifts([]); setVisitId("");
    clientRequestId.current = null; // a new cart session needs a new key
  };

  const submit = useMutation({
    mutationFn: async (asDraft: boolean) => {
      if (!clientRequestId.current) clientRequestId.current = newRequestId();
      return api.post<{ id: string }>("/orders", buildPayload(asDraft));
    },
    onMutate: () => setOrderError(""),
    onSuccess: (res, asDraft) => {
      toast(asDraft ? "پیش‌نویس سفارش ذخیره شد" : "سفارش ثبت و برای تأیید ارسال شد", "success");
      void qc.invalidateQueries({ queryKey: ["visitor-dashboard"] });
      void qc.invalidateQueries({ queryKey: ["visits-all"] });
      void qc.invalidateQueries({ queryKey: ["visit", visitId] });
      void qc.invalidateQueries({ queryKey: ["open-visits"] });
      void qc.invalidateQueries({ queryKey: ["products-all"] });
      void qc.invalidateQueries({ queryKey: ["order-products"] });
      void qc.invalidateQueries({ queryKey: ["orders-all"] });
      void qc.invalidateQueries({ queryKey: ["promotions"] });
      resetForNext();
      router.push(`/orders/${res.data.id}`);
    },
    onError: (e, asDraft) => {
      // Network-level failure (offline / server unreachable) → persist to outbox, never pretend it synced
      const isNetwork = (e instanceof ApiError && e.status === 0)
        || (!(e instanceof ApiError) && (e instanceof TypeError || (e instanceof Error && /fetch|network|failed/i.test(e.message))));
      if (isNetwork) {
        void (async () => {
          try {
            await outbox.add({ kind: "order.create", clientRequestId: clientRequestId.current ?? newRequestId(), payload: buildPayload(asDraft) as unknown as Record<string, unknown> });
          } catch (storageErr) {
          // storage itself failed — do NOT claim the order was saved; keep the form so the user can retry
            toast(`ذخیره‌سازی محلی هم ناموفق بود (${storageErr instanceof Error ? storageErr.message : "خطای ناشناخته"})؛ سفارش ثبت نشد — لطفاً پس از برقراری اتصال دوباره تلاش کنید`, "error");
            return;
          }
          toast("اتصال برقرار نیست؛ سفارش به‌صورت محلی ذخیره شد و پس از وصل‌شدن ارسال می‌شود (بالای صفحه، چیپ همگام‌سازی)", "info");
          resetForNext();
          router.push("/orders");
        })();
        return;
      }
      const message = e instanceof Error ? e.message : "خطا در ثبت سفارش";
      setOrderError(message);
      toast(message, "error");
      void qc.invalidateQueries({ queryKey: ["order-products"] });
      void qc.invalidateQueries({ queryKey: ["promotions"] });
    },
  });

  const eligibleVisits = openVisits.filter(v => v.visitorId === effectiveVisitorId && !v.orderId);
  const invalidVisit = !!visitId && (visitsError || (!visitsLoading && !eligibleVisits.some(v => v.id === visitId)));
  const valid = !!selectedCustomer && !!effectiveVisitorId && cart.length > 0 && !promotionsLoading && !promotionsError && !customersLoading && !customersError && paidStockProblems.length === 0 && giftStockProblems.length === 0 && !invalidVisit && (!visitId || !visitsLoading);
  const nameOf = (id?: string | null) => (id ? productById.get(id)?.name ?? id : "—");

  return (
    <div className="space-y-4 pb-24 xl:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push(visitId ? `/visits/${visitId}` : "/orders")} className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-brand-700"><ArrowRight size={14} />{visitId ? "بازگشت به ویزیت" : "سفارشات"}</button>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><ShoppingCart size={20} className="text-brand-700" />سفارش جدید میدانی</h1>
        </div>
        <DemoBadge />
      </div>

      <div className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm leading-6 text-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2"><span><b>مشتری:</b> {selectedCustomer?.name ?? (customersLoading ? "در حال دریافت…" : "انتخاب نشده")}</span><a href="#order-cart" className="inline-flex min-h-10 items-center rounded-lg bg-white px-3 text-xs font-bold text-brand-700">{selectedCustomer ? "بررسی سبد و مشتری" : "انتخاب مشتری"}</a></div>
        <p className="mt-1 text-xs text-slate-500">{selectedCustomer ? `قیمت‌ها بر اساس لیست ${PRICE_TIER_SHORT[priceTier]} نمایش داده می‌شوند.` : "برای نمایش قیمت مخصوص مشتری، ابتدا مشتری را انتخاب کنید."}</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        {/* ── Product picker ── */}
        <Card className="xl:col-span-3" >
          <div id="order-products" className="scroll-mt-20 border-b border-slate-100 p-3">
            <h2 className="mb-2 text-sm font-extrabold text-slate-800">انتخاب کالا</h2>
            <div className="relative">
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={e => setQ(e.target.value)} placeholder="جستجو با نام، کد کالا یا برند…" className="h-10 pr-9 text-[12px]" aria-label="جستجوی محصول" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <button onClick={() => setCategory("")} aria-pressed={!category} className={cn("min-h-10 rounded-full border px-3 py-1 text-xs font-bold transition-colors", !category ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500")}>همه ({toFaDigits(products.length)})</button>
              {categories.map(c => <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c} className={cn("min-h-10 rounded-full border px-3 py-1 text-xs font-bold transition-colors", category === c ? "border-brand-700 bg-brand-700 text-white" : "border-slate-200 text-slate-500")}>{c}</button>)}
            </div>
          </div>
          <div className="grid max-h-[560px] grid-cols-1 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
            {filteredProducts.map(p => (
              <button key={p.id} onClick={() => addToCart(p)} disabled={p.stock <= 0 || (cart.find(line => line.product.id === p.id)?.qty ?? 0) >= p.stock}
                className="group flex min-h-20 items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/40 p-2.5 text-right transition-all hover:border-brand-400 hover:bg-brand-50/50 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
                <div className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-lg", CATEGORY_TONE[p.category] ?? "bg-slate-100 text-slate-500")}><Package size={20} /></div>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold leading-6 text-slate-700" title={p.name}>{p.name}</span>
                  <span className="block text-xs text-slate-500 font-num">{p.sku} · {p.brand} · {p.stock <= 0 ? "ناموجود" : `موجودی: ${toFaDigits(p.stock)}`}</span>
                  <span className="mt-1 block text-sm font-extrabold text-brand-800 font-num">{selectedCustomer ? formatToman(effPrice(p)) : "قیمت پس از انتخاب مشتری"}</span>
                  {(cart.find(line => line.product.id === p.id)?.qty ?? 0) > 0 && <span className="block text-xs text-brand-700">در سبد: {toFaDigits(cart.find(line => line.product.id === p.id)!.qty)} {p.unit}</span>}
                </span>
                <Plus size={16} className="shrink-0 text-slate-300 transition-colors group-hover:text-brand-600" />
              </button>
            ))}
            {productsLoading && <p className="col-span-full p-4 text-center text-sm text-slate-500">در حال دریافت کالاها…</p>}
            {productsError && <div className="col-span-full p-4 text-center text-sm text-rose-700">دریافت کالاها ناموفق بود. <button className="font-bold underline" onClick={() => void refetchProducts()}>تلاش دوباره</button></div>}
            {!productsLoading && !productsError && !filteredProducts.length && <div className="col-span-full"><EmptyState title="محصولی یافت نشد" icon={Package} /></div>}
          </div>
        </Card>

        {/* ── Cart & checkout ── */}
        <div id="order-cart" className="scroll-mt-20 xl:col-span-2"><Card className="flex flex-col">
          {/* Customer / visitor / credit */}
          <div className="border-b border-slate-100 p-3">
            <div className="grid gap-2">
              <div>
                <h2 className="mb-2 text-sm font-extrabold text-slate-800">سبد و مشخصات سفارش</h2>
                <label className="mb-1 block text-xs font-bold text-slate-600">مشتری *</label>
                <Select value={customerId} onChange={e => { setCustomerId(e.target.value); setVisitId(""); }} aria-label="انتخاب مشتری">
                  <option value="">انتخاب مشتری…</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
                {customersError && <p role="alert" className="mt-2 text-xs text-rose-700">دریافت مشتریان ناموفق بود. <button className="font-bold underline" onClick={() => void refetchCustomers()}>تلاش دوباره</button></p>}
                {selectedCustomer && (
                  <div className="mt-1.5 rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-xs leading-6 text-slate-600">
                    <p className="flex items-center justify-between"><span className="flex items-center gap-1"><Building2 size={9} />{selectedCustomer.category}</span><span className="flex items-center gap-2"><span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-extrabold text-sky-700">لیست قیمت: {PRICE_TIER_SHORT[selectedCustomer.priceTier ?? "retail"]}</span><span className="font-num">حد اعتبار: {formatToman(selectedCustomer.creditLimit, true)}</span></span></p>
                    <p className="flex items-center justify-between"><span>مانده بدهی</span><span className="font-num font-bold text-slate-700">{selectedCustomer.outstandingBalance > 0 ? formatToman(selectedCustomer.outstandingBalance, true) : "تسویه"}</span></p>
                    <p className="flex items-center justify-between"><span>اعتبار قابل‌استفاده</span><span className={cn("font-num font-extrabold", (creditAvailable ?? 0) < 0 ? "text-rose-600" : "text-emerald-700")}>{formatToman(Math.max(0, creditAvailable ?? 0), true)}</span></p>
                  </div>
                )}
                {creditExceeded && (
                  <p role="alert" className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs font-bold leading-6 text-rose-700"><AlertCircle size={13} className="mt-0.5 shrink-0" />مبلغ سفارش از اعتبار قابل‌استفاده بیشتر است؛ این سفارش فقط با تأیید سرپرست/مدیر قابل پردازش است و نباید بدون تأیید پرداخت شود.</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">ویزیتور ثبت‌کننده *</label>
                  <Select value={effectiveVisitorId} onChange={e => { setVisitorId(e.target.value); setVisitId(""); }} disabled={user?.role === "visitor"} aria-label="ویزیتور ثبت‌کننده">
                    <option value="">انتخاب…</option>
                    {user?.role === "visitor" && !visitors.some(v => v.id === user.id) && <option value={user.id}>{user.name}</option>}
                    {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">مرتبط با ویزیت</label>
                  <Select value={visitId} onChange={e => setVisitId(e.target.value)} disabled={!customerId}>
                    <option value="">بدون ویزیت</option>
                    {invalidVisit && <option value={visitId}>ویزیت نامعتبر یا دارای سفارش</option>}
                    {eligibleVisits.map(v => <option key={v.id} value={v.id}>{formatJalali(v.plannedAt)} · {formatTime(v.plannedAt)} · {v.status === "in_progress" ? "در حال انجام" : "ویزیت"}</option>)}
                  </Select>
                  {invalidVisit && <p role="alert" className="mt-1 text-xs text-rose-700">ویزیت انتخاب‌شده در دسترس نیست یا سفارش دارد؛ گزینهٔ دیگری انتخاب کنید.</p>}
                </div>
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[10px] font-bold text-slate-500"><CreditCard size={11} />شیوهٔ پرداخت</label>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.entries(ORDER_PAYMENT_METHOD_LABELS) as [OrderPaymentMethod, string][]).map(([k, v]) => (
                    <button key={k} onClick={() => setPaymentMethod(k)} aria-pressed={paymentMethod === k}
                      className={cn("min-h-11 rounded-full border px-3 py-1 text-xs font-bold transition-colors", paymentMethod === k ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-500 hover:border-brand-300")}>
                      {v}
                    </button>
                  ))}
                </div>
                {paymentMethod === "credit" && <p className="mt-1 text-xs leading-5 text-amber-700">نسیه ثبت می‌شود؛ سقف اعتبار و دیرکرد توسط مالی بررسی می‌شود.</p>}
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[10px] font-bold text-slate-500"><Clock3 size={11} />رزرو به‌عنوان پیش‌فاکتور</label>
                <div className="flex flex-wrap gap-1.5">
                  {[0, 3, 5, 7, 10, 14].map(days => (
                    <button key={days} type="button" aria-pressed={quotationDays === days} onClick={() => setQuotationDays(days)}
                      className={cn("min-h-11 rounded-full border px-3 py-1 text-xs font-bold transition-colors", quotationDays === days ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-500 hover:border-brand-300")}>
                      {days === 0 ? "سفارش عادی" : `${toFaDigits(days)} روز`}
                    </button>
                  ))}
                </div>
                {quotationDays > 0 && <p className="mt-1 text-xs leading-5 text-sky-700">این سفارش به‌عنوان پیش‌فاکتور با مهلت {toFaDigits(quotationDays)} روز ثبت می‌شود؛ قیمت‌ها تا پایان مهلت معتبرند و کالا برای مشتری رزرو می‌ماند. پس از مهلت، قیمت‌ها باید پیش از تأیید بازبینی شوند.</p>}
              </div>
            </div>
          </div>

          {/* Cart lines */}
          <div className="flex-1 overflow-y-auto p-3">
            {cart.length === 0 ? (
              <div className="grid h-full min-h-32 place-items-center"><EmptyState title="سبد سفارش خالی است" description="کالاهای موردنظر را از فهرست انتخاب کنید." icon={ShoppingCart} /></div>
            ) : (
              <ul className="space-y-2">
                {cart.map(l => (
                  <li key={l.product.id} className="rounded-xl border border-slate-100 bg-white p-2 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold leading-6 text-slate-700">{l.product.name}</p>
                        <p className="text-xs text-slate-500 font-num">{formatToman(effPrice(l.product))} / {l.product.unit}{priceTier !== "retail" && <span className="mr-1 text-sky-600">({PRICE_TIER_SHORT[priceTier]})</span>}</p>
                      </div>
                      <button onClick={() => removeLine(l.product.id)} className="grid h-11 w-11 place-items-center rounded-lg text-rose-600 hover:bg-rose-50" aria-label={`حذف ${l.product.name} از سبد`}><Trash2 size={14} /></button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div><QuantityControl name={l.product.name} qty={l.qty} stock={productById.get(l.product.id)?.stock ?? 0} onChange={qty => setQty(l.product.id, qty)} /><span className="mt-1 block text-xs text-slate-500">{l.product.unit} · موجودی {toFaDigits(productById.get(l.product.id)?.stock ?? 0)}</span></div>
                      <label className="flex items-center gap-1 text-xs text-slate-600">تخفیف٪
                        <input type="number" min={0} max={maxDiscount} value={l.discountPct} onChange={e => setDiscount(l.product.id, Number(e.target.value))} className="h-11 w-16 rounded-lg border border-slate-200 text-center text-sm font-num" title={`حداکثر تخفیف مجاز: ${maxDiscount} درصد`} />
                      </label>
                      <span className="text-sm font-extrabold text-slate-700 font-num">{formatToman(l.qty * effPrice(l.product) * (1 - l.discountPct / 100), true)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* ── Promotions & free goods ── */}
            {(promoEval.applied.length > 0 || hintsToShow.length > 0 || allGifts.length > 0 || (canManageDiscount && cart.length > 0)) && (
              <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-2.5">
                <p className="flex items-center gap-1.5 text-sm font-extrabold text-amber-800"><Gift size={13} />هدایا و پروموشن‌ها <span className="text-xs font-bold text-amber-700">(جدا از مبالغ پرداختی)</span></p>
                {promoEval.applied.map(a => (
                  <div key={a.promotion.id} className="flex items-center justify-between gap-2 rounded-lg border border-amber-100 bg-white px-2 py-1.5">
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-slate-700">{a.promotion.name}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs font-bold text-amber-700"><Gift size={10} />{toFaDigits(a.giftQty)} × {nameOf(a.giftProductId)}</span>
                    </span>
                    <Badge tone={giftStockProblems.includes(nameOf(a.giftProductId)) ? "rose" : "green"}>{giftStockProblems.includes(nameOf(a.giftProductId)) ? "موجودی ناکافی" : "پیش‌نمایش"}</Badge>
                  </div>
                ))}
                {hintsToShow.map(h => (
                  <p key={h.promotion.id} className="flex items-start gap-1 text-xs leading-6 text-slate-600"><BadgePercent size={11} className="mt-0.5 shrink-0 text-slate-400" />تا هدیه «{nameOf(h.promotion.giftProductId)}»: {h.remainingUnits != null ? `${toFaDigits(h.remainingUnits)} واحد دیگر از سبد لازم است` : h.remainingValue != null ? `${formatToman(h.remainingValue, true)} دیگر خرید در گروه مشمول لازم است` : ""}</p>
                ))}
                {skippedToShow.map(s => (
                  <p key={s.promotion.id} className="flex items-start gap-1 text-xs leading-6 text-slate-500"><XCircle size={10} className="mt-0.5 shrink-0" />«{s.promotion.name}» اعمال نشد — {s.reason === "expired" ? "پروموشن منقضی شده است" : "کالای هدیه قبلاً از طریق پروموشن اولویت‌دار اعطا شده"}</p>
                ))}
                {/* Manual gifts (manager roles only) */}
                {canManageDiscount ? (
                  <div className="border-t border-amber-100 pt-2">
                    {manualGifts.map(g => (
                      <div key={g.product.id} className="mb-1 flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-white px-2 py-1">
                        <span className="text-[8.5px] text-slate-600"><b className="text-emerald-700">هدیه دستی:</b> {toFaDigits(g.qty)} × {g.product.name} <span className="text-slate-400">— {g.reason}</span></span>
                        <button onClick={() => setManualGifts(gs => gs.filter(x => x.product.id !== g.product.id))} className="text-slate-300 hover:text-rose-500" aria-label="حذف هدیه دستی"><Trash2 size={12} /></button>
                      </div>
                    ))}
                    <div className="mt-1 grid grid-cols-[1fr_auto_auto] gap-1.5">
                      <Select value={giftProductId} onChange={e => setGiftProductId(e.target.value)} className="h-8 text-[10px]" aria-label="کالای هدیه دستی">
                        <option value="">+ هدیه دستی (با ثبت دلیل)…</option>
                        {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </Select>
                      <Input type="number" min={1} value={giftQty} onChange={e => setGiftQty(Number(e.target.value))} className="h-8 w-14 text-center font-num" aria-label="تعداد هدیه" />
                      <Button size="sm" variant="secondary" className="h-8" onClick={addManualGift}>افزودن</Button>
                    </div>
                    {giftProductId && <Input value={giftReason} onChange={e => setGiftReason(e.target.value)} placeholder="دلیل هدیه دستی (الزامی — در پرونده ثبت می‌شود)" className="mt-1.5 h-8 text-[10px]" aria-label="دلیل هدیه دستی" />}
                  </div>
                ) : (
                  <p className="flex items-center gap-1 border-t border-amber-100 pt-1.5 text-xs leading-5 text-slate-500"><ShieldCheck size={10} />هدیه دستی فقط با دسترسی سرپرست/مدیر عامل و ثبت دلیل ممکن است.</p>
                )}
              </div>
            )}
            {cart.length > 0 && <p className="mt-2 text-xs leading-5 text-slate-500">حداکثر تخفیف مجاز هر قلم برای نقش شما: {toFaDigits(maxDiscount)}٪</p>}
            {paidStockProblems.length > 0 && <p role="alert" className="mt-2 rounded-lg bg-rose-50 p-3 text-xs leading-5 text-rose-700">موجودی تغییر کرده یا کالا دیگر در دسترس نیست: {paidStockProblems.join("، ")}؛ تعداد را کاهش دهید یا کالا را حذف کنید.</p>}
            {giftStockProblems.length > 0 && <p role="alert" className="mt-2 rounded-lg bg-rose-50 p-3 text-xs leading-5 text-rose-700">موجودی کافی برای هدیه و کالا وجود ندارد: {giftStockProblems.join("، ")}؛ تعداد سبد را کاهش دهید.</p>}
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="یادداشت سفارش (اختیاری)…" className="mt-2" aria-label="یادداشت سفارش" />
          </div>

          {orderError && <p role="alert" className="mx-3 my-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-800"><b>سفارش ثبت نشد:</b> {orderError} داده‌های سبد حفظ شده‌اند؛ پس از بررسی دوباره تلاش کنید.</p>}
          {promotionsError && <p role="alert" className="px-3 text-xs text-rose-700">دریافت پروموشن‌ها ناموفق بود؛ برای محاسبهٔ صحیح هدایا <button className="font-bold underline" onClick={() => void refetchPromotions()}>دوباره تلاش کنید</button>.</p>}
          {promotionsLoading && <p className="px-3 text-xs text-slate-500">در حال بررسی پروموشن‌ها…</p>}
          {/* Totals + submit */}
          <div className="border-t border-slate-100 p-3">
            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex justify-between"><span>جمع اقلام ({toFaDigits(cartCount)} عدد)</span><span className="font-num">{formatToman(subtotal)}</span></div>
              <div className="flex justify-between"><span>تخفیف</span><span className="font-num text-rose-600">-{formatToman(discountSum)}</span></div>
              {allGifts.length > 0 && <div className="flex justify-between"><span className="flex items-center gap-1 text-amber-700"><Gift size={11} />هدایا ({toFaDigits(allGifts.reduce((s, g) => s + g.qty, 0))} قلم) — ارزش معادل</span><span className="font-num text-amber-700">{formatToman(giftValue, true)}</span></div>}
              <div className="flex justify-between border-t border-slate-100 pt-1.5 text-[13px] font-extrabold text-slate-800"><span>مبلغ قابل پرداخت</span><span className="font-num text-brand-800">{formatToman(total)}</span></div>
            </div>
            <p className="mt-1 flex items-center gap-1 text-xs leading-5 text-slate-500"><Info size={9} />مبالغ نمایشی؛ قیمت و ارزش هدایا در ثبت نهایی توسط سرور از مأخذ کالا بازمحاسبه می‌شود.</p>
            <p className="mt-2 text-xs leading-5 text-slate-500">{customersError ? "دریافت مشتریان ناموفق بود." : customersLoading ? "در حال دریافت مشتریان…" : paidStockProblems.length ? "موجودی کالا کافی نیست؛ سبد را اصلاح کنید." : giftStockProblems.length ? "موجودی هدیه کافی نیست؛ تعداد سبد را تغییر دهید." : invalidVisit ? "ویزیت انتخاب‌شده معتبر نیست؛ ویزیت دیگری انتخاب کنید." : visitsLoading && visitId ? "در حال بررسی ویزیت…" : promotionsError ? "پروموشن‌ها دریافت نشدند." : promotionsLoading ? "در حال بررسی پروموشن‌ها…" : !selectedCustomer ? "ابتدا مشتری معتبر را انتخاب کنید." : !customerId ? "ابتدا مشتری را انتخاب کنید." : !effectiveVisitorId ? "ویزیتور ثبت‌کننده را انتخاب کنید." : !cart.length ? "حداقل یک کالا به سبد اضافه کنید." : creditExceeded && !canManageDiscount ? "برای این مبلغ، فقط پیش‌نویس قابل ذخیره است؛ با سرپرست هماهنگ کنید." : "سفارش برای بررسی نهایی آماده است."}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="secondary" disabled={!valid || submit.isPending} onClick={() => submit.mutate(true)}><Save size={14} />ذخیره پیش‌نویس</Button>
              <Button disabled={!valid || submit.isPending || (creditExceeded && !canManageDiscount)} onClick={() => submit.mutate(false)} className="bg-brand-700 hover:bg-brand-800"><Send size={14} />ثبت و ارسال برای تأیید</Button>
            </div>
          </div>
        </Card></div>
      </div>
      {cart.length > 0 && <a href="#order-cart" className="fixed inset-x-3 bottom-20 z-20 flex min-h-14 items-center justify-between rounded-xl bg-[#123b30] px-4 text-sm font-bold text-white shadow-pop md:bottom-4 xl:hidden"><span>سبد سفارش · {toFaDigits(cartCount)} عدد</span><span>{formatToman(total, true)} ← مشاهدهٔ سبد</span></a>}
    </div>
  );
}

export default function NewOrderPage() {
  return <Suspense fallback={<div className="p-8 text-center text-slate-400">در حال بارگذاری…</div>}><NewOrderInner /></Suspense>;
}
