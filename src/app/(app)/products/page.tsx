"use client";

import Link from "next/link";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Package, Pencil, Plus, Search } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Badge, Button, Card, CardHeader, DemoBadge, Input, Label, Modal, Select, useToast } from "@/components/ui";
import { formatNumber, toFaDigits } from "@/lib/format";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import type { Product } from "@/lib/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

type ProductForm = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  brand: string;
  price: string;
  stock: string;
  wholesalePrice: string;
  keyAccountPrice: string;
};

const EMPTY_FORM: ProductForm = {
  sku: "", name: "", category: "", unit: "عدد", brand: "", price: "", stock: "0",
  wholesalePrice: "", keyAccountPrice: "",
};

const formFromProduct = (product: Product): ProductForm => ({
  sku: product.sku,
  name: product.name,
  category: product.category,
  unit: product.unit,
  brand: product.brand,
  price: String(product.price),
  stock: String(product.stock),
  wholesalePrice: product.wholesalePrice == null ? "" : String(product.wholesalePrice),
  keyAccountPrice: product.keyAccountPrice == null ? "" : String(product.keyAccountPrice),
});

const optionalInteger = (value: string) => value.trim() === "" ? null : Number(value);
const validNonNegativeInteger = (value: string) => value.trim() !== "" && Number.isSafeInteger(Number(value)) && Number(value) >= 0;

export default function ProductsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const user = useAuth(state => state.user);
  const access = useAccess();
  const canEditCatalog = access.canEdit("products");
  const canManage = can(user?.role, "products.manage") && canEditCatalog;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);

  const productsQuery = useQuery({
    queryKey: ["products-all"],
    queryFn: () => api.get<Product[]>("/products", { per_page: 200 }).then(result => result.data),
  });
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const categories = useMemo(() => [...new Set(products.map(product => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fa")), [products]);

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("fa-IR");
    return products.filter(product => {
      if (category && product.category !== category) return false;
      if (!needle) return true;
      return [product.name, product.sku, product.category, product.brand]
        .some(value => value.toLocaleLowerCase("fa-IR").includes(needle));
    });
  }, [products, search, category]);

  const saveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: Omit<ProductForm, "price" | "stock" | "wholesalePrice" | "keyAccountPrice"> & { price: number; stock: number; wholesalePrice: number | null; keyAccountPrice: number | null } }) =>
      id ? api.patch<Product>(`/products/${id}`, payload) : api.post<Product>("/products", payload),
    onSuccess: (_result, variables) => {
      toast(variables.id ? "اطلاعات کالا ویرایش شد" : "کالای جدید ثبت شد", "success");
      setModalOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      void qc.invalidateQueries({ queryKey: ["products-all"] });
      void qc.invalidateQueries({ queryKey: ["products", "all"] });
    },
    onError: error => toast(error instanceof Error ? error.message : "ذخیرهٔ کالا انجام نشد", "error"),
  });

  const openCreate = useCallback(() => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }, []);
  const openEdit = useCallback((product: Product) => {
    setEditingId(product.id);
    setForm(formFromProduct(product));
    setModalOpen(true);
  }, []);

  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    saveMutation.mutate({
      id: editingId,
      payload: {
        sku: form.sku,
        name: form.name,
        category: form.category,
        unit: form.unit,
        brand: form.brand,
        price: Number(form.price),
        stock: Number(form.stock),
        wholesalePrice: optionalInteger(form.wholesalePrice),
        keyAccountPrice: optionalInteger(form.keyAccountPrice),
      },
    });
  };

  const formValid = form.sku.trim().length > 0 && form.name.trim().length >= 2 &&
    form.category.trim().length > 0 && form.unit.trim().length > 0 &&
    validNonNegativeInteger(form.price) && validNonNegativeInteger(form.stock) &&
    (form.wholesalePrice.trim() === "" || validNonNegativeInteger(form.wholesalePrice)) &&
    (form.keyAccountPrice.trim() === "" || validNonNegativeInteger(form.keyAccountPrice));

  const columns: ColumnDef<Product, unknown>[] = useMemo(() => [
    {
      accessorKey: "sku",
      header: ({ column }) => <SortableHeader label="کد کالا" column={column} />,
      cell: ({ row }) => <span className="font-num text-[11px] font-bold text-slate-600" dir="ltr">{row.original.sku}</span>,
    },
    {
      accessorKey: "name",
      header: ({ column }) => <SortableHeader label="نام کالا" column={column} />,
      meta: { mobilePrimary: true },
      cell: ({ row }) => <div><Link href={`/products/${row.original.id}`} className="text-[11px] font-bold text-brand-700 hover:underline">{row.original.name}</Link><div className="text-[10px] text-slate-400">{row.original.brand || "بدون برند"}</div></div>,
    },
    { accessorKey: "category", header: ({ column }) => <SortableHeader label="دسته‌بندی" column={column} />, cell: ({ row }) => <span className="text-[11px] text-slate-600">{row.original.category}</span> },
    { accessorKey: "unit", header: "واحد", cell: ({ row }) => <span className="text-[11px] text-slate-500">{row.original.unit}</span> },
    {
      accessorKey: "stock",
      header: ({ column }) => <SortableHeader label="موجودی" column={column} />,
      cell: ({ row }) => <Badge tone={row.original.stock > 0 ? "sky" : "rose"}>{toFaDigits(row.original.stock)} {row.original.unit}</Badge>,
    },
    {
      accessorKey: "price",
      header: "قیمت‌ها (ریال)",
      cell: ({ row }) => <div className="space-y-0.5 font-num text-[10px] leading-4 text-slate-600">
        <div>پایه: {formatNumber(row.original.price)}</div>
        {row.original.wholesalePrice != null && <div className="text-slate-400">عمده: {formatNumber(row.original.wholesalePrice)}</div>}
        {row.original.keyAccountPrice != null && <div className="text-slate-400">کلیدی: {formatNumber(row.original.keyAccountPrice)}</div>}
      </div>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => canManage
        ? <Button size="sm" variant="secondary" onClick={() => openEdit(row.original)}><Pencil size={12} />ویرایش</Button>
        : <span className="text-slate-300">—</span>,
    },
  ], [canManage, openEdit]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Package size={20} className="text-brand-700" />کالاها و موجودی</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{toFaDigits(products.length)} کالا · قیمت‌ها به ریال · <DemoBadge className="mr-1" /></p>
          <ReadOnlyNotice feature="products" className="mt-2" />
        </div>
        {canManage && <Button onClick={openCreate}><Plus size={15} />کالای جدید</Button>}
      </div>

      <Card>
        <CardHeader title="فهرست کالاها" subtitle="جستجو، دسته‌بندی و قیمت‌های مصوب" icon={Package} />
        {productsQuery.isError ? (
          <div className="px-4 py-8 text-center text-sm text-rose-600">{productsQuery.error instanceof Error ? productsQuery.error.message : "دریافت فهرست کالاها ناموفق بود"}</div>
        ) : (
          <DataTable
            data={filteredProducts}
            columns={columns}
            isLoading={productsQuery.isLoading}
            emptyTitle="کالایی پیدا نشد"
            emptyHint="عبارت جستجو یا دسته‌بندی را تغییر دهید."
            toolbar={
              <>
                <div className="relative min-w-48 flex-1">
                  <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="جستجوی نام، کد یا برند..." className="pr-8" aria-label="جستجوی کالا" />
                </div>
                <Select value={category} onChange={event => setCategory(event.target.value)} className="w-44" aria-label="دسته‌بندی کالا">
                  <option value="">همهٔ دسته‌بندی‌ها</option>
                  {categories.map(item => <option key={item} value={item}>{item}</option>)}
                </Select>
              </>
            }
          />
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => { if (!saveMutation.isPending) setModalOpen(false); }}
        title={editingId ? "ویرایش کالا" : "ثبت کالای جدید"}
        size="lg"
        footer={<><Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saveMutation.isPending}>انصراف</Button><Button type="submit" form="product-form" disabled={!formValid || saveMutation.isPending}>{saveMutation.isPending ? "در حال ذخیره..." : editingId ? "ذخیرهٔ تغییرات" : "ثبت کالا"}</Button></>}
      >
        <form id="product-form" onSubmit={submitForm} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><Label>کد کالا (SKU) *</Label><Input dir="ltr" value={form.sku} onChange={event => setForm(current => ({ ...current, sku: event.target.value }))} placeholder="مثال: LAMP-100" maxLength={64} required /></div>
            <div><Label>نام کالا *</Label><Input value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} maxLength={120} required /></div>
            <div><Label>دسته‌بندی *</Label><Input value={form.category} onChange={event => setForm(current => ({ ...current, category: event.target.value }))} maxLength={80} required /></div>
            <div><Label>برند</Label><Input value={form.brand} onChange={event => setForm(current => ({ ...current, brand: event.target.value }))} maxLength={80} /></div>
            <div><Label>واحد فروش *</Label><Input value={form.unit} onChange={event => setForm(current => ({ ...current, unit: event.target.value }))} placeholder="عدد، بسته، متر..." maxLength={30} required /></div>
            <div><Label>موجودی فعلی *</Label><Input dir="ltr" type="number" inputMode="numeric" min={0} step={1} value={form.stock} onChange={event => setForm(current => ({ ...current, stock: event.target.value }))} required /></div>
            <div><Label>قیمت پایه (ریال) *</Label><Input dir="ltr" type="number" inputMode="numeric" min={0} step={1} value={form.price} onChange={event => setForm(current => ({ ...current, price: event.target.value }))} required /></div>
            <div><Label>قیمت عمده (اختیاری، ریال)</Label><Input dir="ltr" type="number" inputMode="numeric" min={0} step={1} value={form.wholesalePrice} onChange={event => setForm(current => ({ ...current, wholesalePrice: event.target.value }))} /></div>
            <div className="sm:col-span-2"><Label>قیمت مشتری کلیدی (اختیاری، ریال)</Label><Input dir="ltr" type="number" inputMode="numeric" min={0} step={1} value={form.keyAccountPrice} onChange={event => setForm(current => ({ ...current, keyAccountPrice: event.target.value }))} /></div>
          </div>
          <p className="text-[10px] leading-5 text-slate-400">تغییر قیمت و موجودی فقط روی سفارش‌های بعدی اثر می‌گذارد؛ قیمت اقلام سفارش‌های ثبت‌شده محفوظ می‌ماند. کالاها حذف نمی‌شوند تا سابقهٔ سفارش‌ها و پروموشن‌ها خراب نشود.</p>
        </form>
      </Modal>
    </div>
  );
}
