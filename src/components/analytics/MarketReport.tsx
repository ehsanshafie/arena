"use client";
// ─── گزارش بازار: چه برند و کالایی در فروشگاه‌ها می‌چرخد ─────────────────────────
// Answers the questions the field team actually asks:
//  • کدام برندها بیشترین حضور را در فروشگاه‌ها دارند؟ (پوشش و نفوذ)
//  • هر قلمرو بیشتر با چه برندهایی کار می‌کند؟
//  • چه کالاهایی در بازار هست که ما در سبد نداریم؟ (فرصت)
// Everything is aggregated from the per-customer basket («سبد برند و کالا»), including
// brands we do not stock — that is the whole point of the report.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, ChartNoAxesColumn, Download, MapPinned, PackageSearch, Store, Target, Users2 } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { ChartCard, DataTableMini } from "@/components/analytics/charts";
import { Skeleton, useToast } from "@/components/ui";
import { cn, toFaDigits } from "@/lib/format";
import type { MarketBrandRow, MarketHeadline, MarketProductRow } from "@/lib/catalog";

interface MarketPayload {
  generatedAt: string;
  filters: { territoryId: string | null; visitorId: string | null; category: string | null };
  options: {
    territories: Array<{ value: string; label: string }>;
    visitors: Array<{ value: string; label: string }>;
    categories: string[];
  };
  headline: MarketHeadline;
  brands: MarketBrandRow[];
  products: MarketProductRow[];
  territories: Array<{ territoryId: string; name: string; shops: number; lines: number; topBrands: Array<{ name: string; shops: number }> }>;
  visitors: Array<{ visitorId: string; name: string; shops: number; brands: Array<{ name: string; shops: number }> }>;
  gaps: MarketProductRow[];
  catalogSize: number;
  unseasoned: number;
}

const pct = (value: number) => `${toFaDigits(Math.round(value * 100))}٪`;

export function MarketReport() {
  const toast = useToast();
  const [territoryId, setTerritoryId] = useState("");
  const [visitorId, setVisitorId] = useState("");
  const [category, setCategory] = useState("");
  const [view, setView] = useState<"brands" | "products" | "gaps">("brands");

  const { data, isLoading, error } = useQuery<MarketPayload>({
    queryKey: ["market-report", territoryId, visitorId, category],
    queryFn: () => api.get<MarketPayload>("/reports/market", {
      territory_id: territoryId, visitor_id: visitorId, category, limit: 60,
    }).then(response => response.data),
    staleTime: 60_000,
  });

  const maxBrandShops = useMemo(() => Math.max(1, ...(data?.brands ?? []).map(row => row.shops)), [data]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["نوع", "نام", "برند", "رده", "تعداد فروشگاه", "تعداد ردیف", "مقدار ماهانه", "در سبد ما"],
      ...data.brands.map(row => ["برند", row.name, "", row.category ?? "", row.shops, row.lines, row.monthlyQty, row.inOurPortfolio ? "بله" : "خیر"]),
      ...data.products.map(row => ["کالا", row.name, row.brand ?? "", row.category ?? "", row.shops, "", row.monthlyQty, row.inOurPortfolio ? "بله" : "خیر"]),
    ];
    const csv = "\uFEFF" + rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url; link.download = "cheraghestan-market.csv"; link.click();
    URL.revokeObjectURL(url);
    toast("گزارش بازار در قالب CSV دانلود شد", "success");
  };

  if (isLoading) return <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-24" />)}</div>;
  if (error || !data) return <div className="rounded-xl border border-rose-100 bg-rose-50 p-4 text-[11px] font-bold text-rose-700">گزارش بازار بارگذاری نشد. دوباره تلاش کنید.</div>;

  const headline = data.headline;
  const cards = [
    { label: "فروشگاه‌های پیمایش‌شده", value: `${toFaDigits(headline.shopsSurveyed)} از ${toFaDigits(headline.shopsTotal)}`, hint: `پوشش ${pct(headline.coverage)}`, icon: Store, tone: "bg-sky-50 text-sky-700" },
    { label: "برندهای شناسایی‌شده", value: toFaDigits(headline.brandsSeen), hint: `${toFaDigits(headline.productsSeen)} کالا`, icon: Target, tone: "bg-violet-50 text-violet-700" },
    { label: "ردیف‌های ثبت‌شده", value: toFaDigits(headline.linesTotal), hint: `${toFaDigits(headline.monthlyUnits)} عدد در ماه`, icon: ChartNoAxesColumn, tone: "bg-emerald-50 text-emerald-700" },
    { label: "فرصت‌های خارج از سبد ما", value: toFaDigits(headline.gaps), hint: `سهم کالاهای ما ${pct(headline.oursShare)}`, icon: PackageSearch, tone: "bg-amber-50 text-amber-700" },
  ];

  return (
    <div className="space-y-2.5">
      {/* Filters — deliberately three, not ten */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl2 border border-slate-200 bg-white p-2 shadow-card">
        <MapPinned size={13} className="text-slate-400" />
        <select aria-label="قلمرو" value={territoryId} onChange={event => setTerritoryId(event.target.value)}
          className="h-8 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600">
          <option value="">همهٔ قلمروها</option>
          {data.options.territories.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Users2 size={13} className="text-slate-400" />
        <select aria-label="ویزیتور" value={visitorId} onChange={event => setVisitorId(event.target.value)}
          className="h-8 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600">
          <option value="">همهٔ ویزیتورها</option>
          {data.options.visitors.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select aria-label="ردهٔ کالا" value={category} onChange={event => setCategory(event.target.value)}
          className="h-8 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600">
          <option value="">همهٔ رده‌ها</option>
          {data.options.categories.map(option => <option key={option} value={option}>{option}</option>)}
        </select>
        <button type="button" onClick={exportCsv}
          className="mr-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[10px] font-bold text-slate-600 hover:bg-slate-50">
          <Download size={12} />CSV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {cards.map(card => (
          <div key={card.label} className="rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-card">
            <div className={cn("grid h-7 w-7 place-items-center rounded-lg", card.tone)}><card.icon size={14} /></div>
            <div className="mt-1.5 text-[13px] font-extrabold text-slate-800 font-num">{card.value}</div>
            <div className="text-[9.5px] font-semibold text-slate-500">{card.label}</div>
            <div className="text-[8.5px] text-slate-400">{card.hint}</div>
          </div>
        ))}
      </div>

      {/* Brand penetration — the headline chart */}
      <ChartCard title="نفوذ برندها در بازار" subtitle="چند درصد از فروشگاه‌های پیمایش‌شده این برند را می‌فروشند" icon={Target}
        footer="ارقام از «سبد برند و کالای» پروندهٔ هر مشتری تجمیع می‌شود؛ برندهای خارج از سبد ما هم شمرده می‌شوند.">
        <ul className="space-y-1">
          {data.brands.slice(0, 12).map((brand, index) => (
            <li key={`${brand.brandId ?? brand.name}-${index}`} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-[9px] font-black text-slate-400 font-num">{toFaDigits(index + 1)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-1">
                  <span className="truncate text-[10px] font-bold text-slate-700">
                    {brand.name}
                    {!brand.inOurPortfolio && <span className="mr-1 rounded bg-amber-50 px-1 text-[7.5px] font-bold text-amber-700">در سبد ما نیست</span>}
                  </span>
                  <span className="shrink-0 text-[9px] font-num text-slate-500">{toFaDigits(brand.shops)} فروشگاه · {pct(brand.penetration)}</span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" dir="ltr">
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(4, (brand.shops / maxBrandShops) * 100)}%` }} />
                </div>
              </div>
            </li>
          ))}
          {!data.brands.length && <p className="py-6 text-center text-[10px] text-slate-400">برای این فیلترها سبدی ثبت نشده است.</p>}
        </ul>
      </ChartCard>

      <div className="flex items-center gap-1 rounded-xl2 border border-slate-200 bg-white p-1 shadow-card">
        {([
          ["brands", "برندها"], ["products", "کالاها"], ["gaps", `فرصت‌های خارج از سبد (${toFaDigits(data.gaps.length)})`],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
            className={cn("rounded-lg px-2.5 py-1.5 text-[10.5px] font-bold", view === key ? "bg-brand-700 text-white" : "text-slate-500 hover:bg-slate-100")}>
            {label}
          </button>
        ))}
      </div>

      {view === "brands" && (
        <ChartCard title="جدول برندها" subtitle="حضور، حجم ماهانه و پراکندگی قلمرو" icon={Store}>
          <DataTableMini
            rows={data.brands} rowKey={row => row.brandId ?? row.name}
            columns={[
              { key: "name", label: "برند", format: row => <span className="font-bold text-slate-700">{row.name}</span> },
              { key: "category", label: "رده", format: row => <span className="text-[9px] text-slate-500">{row.category ?? "—"}</span> },
              { key: "shops", label: "فروشگاه", numeric: true, format: row => toFaDigits(row.shops) },
              { key: "penetration", label: "نفوذ", numeric: true, format: row => pct(row.penetration) },
              { key: "lines", label: "ردیف", numeric: true, format: row => toFaDigits(row.lines) },
              { key: "monthlyQty", label: "حجم/ماه", numeric: true, format: row => toFaDigits(row.monthlyQty) },
              { key: "inOurPortfolio", label: "وضعیت سبد ما", format: row => row.inOurPortfolio
                ? <span className="rounded bg-emerald-50 px-1 text-[8.5px] font-bold text-emerald-700">داریم</span>
                : <span className="rounded bg-amber-50 px-1 text-[8.5px] font-bold text-amber-700">نداریم</span> },
            ]}
            initialSort={{ key: "shops", dir: "desc" }} />
        </ChartCard>
      )}

      {view === "products" && (
        <ChartCard title="جدول کالاها" subtitle="چه کالاهایی بیشتر در قفسه‌ها دیده می‌شوند" icon={PackageSearch}>
          <DataTableMini
            rows={data.products} rowKey={row => row.productId ?? row.name}
            columns={[
              { key: "name", label: "کالا", format: row => <span className="block max-w-[16rem] truncate font-bold text-slate-700">{row.name}</span> },
              { key: "brand", label: "برند", format: row => <span className="text-[9px] text-slate-500">{row.brand ?? "—"}</span> },
              { key: "shops", label: "فروشگاه", numeric: true, format: row => toFaDigits(row.shops) },
              { key: "monthlyQty", label: "حجم/ماه", numeric: true, format: row => toFaDigits(row.monthlyQty) },
              { key: "inOurPortfolio", label: "سبد ما", format: row => row.inOurPortfolio
                ? <span className="rounded bg-emerald-50 px-1 text-[8.5px] font-bold text-emerald-700">داریم</span>
                : <span className="rounded bg-amber-50 px-1 text-[8.5px] font-bold text-amber-700">نداریم</span> },
            ]}
            initialSort={{ key: "shops", dir: "desc" }} />
        </ChartCard>
      )}

      {view === "gaps" && (
        <ChartCard title="فرصت‌های بازار" subtitle="کالاهایی که فروشگاه‌ها می‌فروشند ولی در سبد ما نیستند" icon={Bot}
          footer="پیشنهاد: برای هر قلم، تقاضای ماهانهٔ کل شبکه و تعداد فروشگاه را با توان تأمین بسنجید.">
          <DataTableMini
            rows={data.gaps} rowKey={row => row.productId ?? row.name}
            columns={[
              { key: "name", label: "کالا", format: row => <span className="block max-w-[18rem] truncate font-bold text-slate-700">{row.name}</span> },
              { key: "brand", label: "برند", format: row => <span className="text-[9px] text-slate-500">{row.brand ?? "—"}</span> },
              { key: "shops", label: "فروشگاه", numeric: true, format: row => toFaDigits(row.shops) },
              { key: "monthlyQty", label: "تقاضای ماهانه", numeric: true, format: row => toFaDigits(row.monthlyQty) },
            ]}
            emptyText="همهٔ کالاهای بازار در سبد ما هست — جای رشد از راه برندهای جدید است."
            initialSort={{ key: "shops", dir: "desc" }} />
        </ChartCard>
      )}

      <div className="grid gap-2.5 xl:grid-cols-2">
        <ChartCard title="برندها به تفکیک قلمرو" subtitle="هر منطقه بیشتر با چه برندهایی کار می‌کند" icon={MapPinned}>
          <ul className="space-y-1.5">
            {data.territories.filter(row => row.shops > 0).map(row => (
              <li key={row.territoryId} className="rounded-lg border border-slate-100 p-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-slate-700">{row.name}</span>
                  <span className="text-[8.5px] text-slate-400">{toFaDigits(row.shops)} فروشگاه · {toFaDigits(row.lines)} ردیف</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {row.topBrands.map(brand => (
                    <span key={brand.name} className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600">
                      {brand.name}<span className="mr-0.5 text-slate-400">({toFaDigits(brand.shops)})</span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
            {!data.territories.some(row => row.shops > 0) && <p className="py-6 text-center text-[10px] text-slate-400">داده‌ای ثبت نشده است.</p>}
          </ul>
        </ChartCard>

        <ChartCard title="پوشش ویزیتورها" subtitle="هر ویزیتور چه سهمی از بازار را ثبت کرده است" icon={Users2}>
          <ul className="space-y-1">
            {data.visitors.slice(0, 10).map(visitor => (
              <li key={visitor.visitorId} className="flex flex-wrap items-center gap-1 rounded-lg px-1 py-1 hover:bg-slate-50">
                <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-slate-700">{visitor.name}</span>
                <span className="text-[8.5px] font-num text-slate-500">{toFaDigits(visitor.shops)} فروشگاه</span>
                <span className="flex flex-wrap gap-0.5">
                  {visitor.brands.slice(0, 3).map(brand => (
                    <span key={brand.name} className="rounded bg-slate-100 px-1 text-[7.5px] text-slate-500">{brand.name}</span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </ChartCard>
      </div>

      <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-[10px] leading-6 text-sky-900">
        <p className="font-extrabold">چطور این گزارش کامل‌تر می‌شود؟</p>
        <p className="mt-0.5">
          {toFaDigits(data.unseasoned)} فروشگاه هنوز سبد برند و کالا ندارند. ثبت آن در پروندهٔ مشتری (تب «سبد برند و کالا») فقط چند ثانیه است و
          همین‌جا در نفوذ برندها، قلمروها و فرصت‌های بازار اثر می‌گذارد. کاتالوگ فعلاً {toFaDigits(data.catalogSize)} مورد (برند، کالا، رده) دارد
          {data.filters.territoryId || data.filters.visitorId || data.filters.category ? " — برای دیدن همه‌ی بازار فیلترها را بردارید." : "."}
        </p>
        <p className="mt-1 text-[9px] text-sky-700/80">قیمت هر ردیف اختیاری است و در گزارش بازار تجمیع نمی‌شود؛ برای رتبه‌بندی از «حجم ماهانه» استفاده می‌کنیم تا ارقام قابل اتکا بمانند.</p>
      </div>
    </div>
  );
}
