"use client";
// ─── مدیریت کاتالوگ بازار ─────────────────────────────────────────────────────
// One place to see and clean the shared vocabulary (brands / goods / categories).
// Admins add a batch in one textarea, merge near-duplicates in one click, and see which
// brands are used by how many shops — so "brand 10W" never exists five times.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ListPlus, Merge, Package, Search, Tags, Trash2 } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, Input, Label, Modal, Select, useToast } from "@/components/ui";
import { CatalogCombobox } from "@/components/customers/CatalogCombobox";
import { cn, toFaDigits } from "@/lib/format";
import { normalizeName } from "@/lib/catalog";
import { CATALOG_KIND_LABELS, type CatalogEntity, type CatalogKind } from "@/lib/types";

export function CatalogManager() {
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<CatalogKind>("brand");
  const [query, setQuery] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkKind, setBulkKind] = useState<CatalogKind>("brand");
  const [merging, setMerging] = useState<CatalogEntity | null>(null);
  const [mergeTarget, setMergeTarget] = useState<CatalogEntity | null>(null);

  const { data: entities = [], isLoading } = useQuery<CatalogEntity[]>({
    queryKey: ["catalog-admin", kind],
    queryFn: () => api.get<{ items: CatalogEntity[] }>("/catalog", { kind, limit: 50 }).then(response => response.data.items),
  });

  const duplicates = useMemo(() => {
    const map = new Map<string, CatalogEntity[]>();
    for (const entity of entities) {
      const key = normalizeName(entity.name);
      map.set(key, [...(map.get(key) ?? []), entity]);
    }
    return [...map.values()].filter(group => group.length > 1);
  }, [entities]);

  const filtered = entities.filter(entity => !query.trim() || normalizeName(entity.name).includes(normalizeName(query)));

  const invalidate = () => { qc.invalidateQueries({ queryKey: ["catalog"] }); qc.invalidateQueries({ queryKey: ["catalog-admin"] }); };

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post("/catalog", body),
    onSuccess: () => { toast("به کاتالوگ اضافه شد", "success"); invalidate(); },
    onError: error => toast(error instanceof Error ? error.message : "ثبت ناموفق بود", "error"),
  });

  const merge = useMutation({
    mutationFn: ({ fromId, toId }: { fromId: string; toId: string }) => api.post("/catalog/merge", { fromId, toId }),
    onSuccess: () => { toast("در کاتالوگ ادغام شد؛ پرونده‌های مشتری هم به‌روزرسانی شدند", "success"); setMerging(null); setMergeTarget(null); invalidate(); qc.invalidateQueries({ queryKey: ["market-report"] }); },
    onError: error => toast(error instanceof Error ? error.message : "ادغام ناموفق بود", "error"),
  });

  const bulk = async () => {
    const names = bulkText.split(/[\n,،؛;]+/).map(name => name.trim()).filter(Boolean);
    if (!names.length) return;
    let added = 0, reused = 0;
    for (const name of names) {
      try {
        const response = await api.post<{ created: boolean }>("/catalog", { kind: bulkKind, name });
        if (response.data.created) added += 1; else reused += 1;
      } catch { /* one bad row must not stop the batch */ }
    }
    toast(`${toFaDigits(added)} مورد جدید ثبت شد${reused ? `، ${toFaDigits(reused)} مورد مشابه به مورد موجود وصل شد` : ""}`, "success");
    setBulkText(""); setBulkOpen(false); invalidate();
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-[10px] leading-6 text-emerald-900">
        <p className="flex items-center gap-1.5 font-extrabold"><Tags size={13} />کاتالوگ بازار چیست؟</p>
        <p className="mt-0.5">
          هر برند، کالا یا رده‌ای که ویزیتور در پروندهٔ فروشگاه‌ها ثبت می‌کند اینجا جمع می‌شود — یک فهرست مشترک و بی‌نهایت.
          مقایسهٔ نام‌ها خودکار است: «پارس‌سهیلیک» و «پارس سهیلیک» یکی حساب می‌شوند. اگر برند یا کالایی را ما نداریم هم اینجا ثبت می‌شود؛
          هدف، دیدن کل بازار است.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="w-40">
          <Label>نوع</Label>
          <Select value={kind} onChange={event => setKind(event.target.value as CatalogKind)} aria-label="نوع کاتالوگ">
            {(["brand", "product", "category"] as CatalogKind[]).map(item => <option key={item} value={item}>{CATALOG_KIND_LABELS[item]}</option>)}
          </Select>
        </div>
        <div className="min-w-40 flex-1">
          <Label>جست‌وجو</Label>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2">
            <Search size={12} className="text-slate-400" />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="نام را بنویسید…"
              className="h-9 min-w-0 flex-1 bg-transparent text-[11px] outline-none" aria-label="جست‌وجوی کاتالوگ" />
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setBulkOpen(true)}><ListPlus size={13} />افزودن گروهی</Button>
      </div>

      <div className="max-w-xl">
        <CatalogCombobox kind={kind} value={null} onChange={entity => { if (entity) invalidate(); }}
          label={`افزودن ${CATALOG_KIND_LABELS[kind]} جدید (با پیشنهاد خودکار)`} allowCreate />
      </div>

      {duplicates.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
          <p className="flex items-center gap-1.5 text-[10px] font-extrabold text-amber-800"><AlertTriangle size={12} />{toFaDigits(duplicates.length)} گروه با نام مشابه</p>
          <div className="mt-1 space-y-1">
            {duplicates.map(group => (
              <p key={group[0].id} className="text-[9.5px] text-amber-900">
                {group.map(entity => entity.name).join(" / ")}
                <button type="button" onClick={() => { setMerging(group[1]); setMergeTarget(group[0]); }}
                  className="mr-1 inline-flex items-center gap-0.5 rounded bg-amber-200 px-1 text-[8.5px] font-bold text-amber-900">
                  <Merge size={9} />ادغام
                </button>
              </p>
            ))}
          </div>
        </div>
      )}

      <Card className="p-0">
        {isLoading ? <p className="p-4 text-center text-[10px] text-slate-400">در حال بارگذاری…</p> : (
          <ul className="divide-y divide-slate-50">
            {filtered.map(entity => (
              <li key={entity.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <Package size={13} className={cn("shrink-0", entity.source === "product" ? "text-emerald-600" : "text-slate-300")} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-bold text-slate-700">{entity.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[8.5px] text-slate-400">
                    {entity.category && <span>{entity.category}</span>}
                    {entity.brand && <span>· {entity.brand}</span>}
                    {entity.norm !== normalizeName(entity.name) && <span dir="ltr" className="font-num">{entity.norm}</span>}
                    {entity.aliases.length > 0 && <span className="rounded bg-violet-50 px-1 text-violet-700">{toFaDigits(entity.aliases.length)} نام دیگر</span>}
                  </p>
                </div>
                {entity.source === "product" && <Badge tone="green">در سبد ما</Badge>}
                <Badge tone="slate">{toFaDigits(entity.usageCount)} فروشگاه</Badge>
                <button type="button" aria-label={`ادغام ${entity.name}`} onClick={() => setMerging(entity)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="ادغام در مورد دیگر"><Merge size={13} /></button>
              </li>
            ))}
            {!filtered.length && !isLoading && <li className="p-4 text-center text-[10px] text-slate-400">موردی یافت نشد.</li>}
          </ul>
        )}
      </Card>
      <p className="text-[8.5px] text-slate-400">
        کاتالوگ روی پرونده‌ها اثر می‌گذارد؛ حذف بدون ادغام ممکن نیست تا تاریخچهٔ بازار از دست نرود.
      </p>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="افزودن گروهی به کاتالوگ"
        footer={<><Button variant="ghost" onClick={() => setBulkOpen(false)}>انصراف</Button><Button onClick={bulk} disabled={!bulkText.trim()}>{toFaDigits(bulkText.split(/[\n,،؛;]+/).filter(item => item.trim()).length)} مورد ثبت شود</Button></>}>
        <div className="space-y-2">
          <div><Label>نوع</Label>
            <Select value={bulkKind} onChange={event => setBulkKind(event.target.value as CatalogKind)}>
              {(["brand", "product", "category"] as CatalogKind[]).map(item => <option key={item} value={item}>{CATALOG_KIND_LABELS[item]}</option>)}
            </Select>
          </div>
          <div>
            <Label>هر مورد در یک خط (با کاما هم می‌شود)</Label>
            <textarea value={bulkText} onChange={event => setBulkText(event.target.value)} rows={8} dir="auto"
              placeholder={"فیلوکس\nویتابل\nلایت‌تک\nشنایدر"}
              className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-[11px] outline-none focus:border-brand-400" />
            <p className="mt-1 text-[9px] text-slate-400">نام‌های مشابه به‌صورت خودکار به مورد موجود وصل می‌شوند و تکراری ساخته نمی‌شود.</p>
          </div>
        </div>
      </Modal>

      <Modal open={!!merging} onClose={() => { setMerging(null); setMergeTarget(null); }} title="ادغام در کاتالوگ"
        footer={<><Button variant="ghost" onClick={() => { setMerging(null); setMergeTarget(null); }}>انصراف</Button>
          <Button variant="danger" disabled={!mergeTarget || mergeTarget.id === merging?.id || merge.isPending}
            onClick={() => merging && mergeTarget && merge.mutate({ fromId: merging.id, toId: mergeTarget.id })}><Merge size={13} />ادغام و جابه‌جایی پرونده‌ها</Button></>}>
        <div className="space-y-2 text-[11px] text-slate-600">
          <p>«<b>{merging?.name}</b>» در کدام مورد ادغام شود؟ همهٔ پرونده‌های مشتری که این مورد را دارند به مورد مقصد منتقل می‌شوند.</p>
          <div>
            <Label>مورد مقصد</Label>
            <Select value={mergeTarget?.id ?? ""} onChange={event => setMergeTarget(entities.find(entity => entity.id === event.target.value) ?? null)}>
              <option value="">انتخاب کنید…</option>
              {entities.filter(entity => entity.id !== merging?.id).map(entity => (
                <option key={entity.id} value={entity.id}>{entity.name} ({toFaDigits(entity.usageCount)} فروشگاه)</option>
              ))}
            </Select>
          </div>
          <p className="flex items-center gap-1 text-[9px] text-rose-600"><Trash2 size={10} />مورد مبدأ پس از ادغام حذف می‌شود؛ نام آن به‌عنوان «نام دیگر» حفظ می‌شود.</p>
        </div>
      </Modal>
    </div>
  );
}
