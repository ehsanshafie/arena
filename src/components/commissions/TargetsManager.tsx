"use client";
// ─── Target editor («تارگت ویزیتور» / «طرح فروش مغازه‌ها») ───
// One table per owner type, an inline editor, and a one-click «کپی از ماه قبل».
// The bar next to every row is the *actual* confirmed sales of the selected month, so the
// admin can size a target against reality instead of guessing.
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Search, Store, Target, Trash2, Users } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Badge, Button, Card, CardHeader, Input, Label, Modal, Select, Textarea, useToast } from "@/components/ui";
import { cn, formatToman, toFaDigits } from "@/lib/format";
import { TargetBar } from "@/components/commissions/CommissionCharts";
import type { SalesTarget } from "@/lib/types";

export interface VisitorTargetRow {
  visitorId: string; name: string; initials: string; avatarColor: string; supervisorName: string | null;
  target: SalesTarget | null; previousTargetAmount: number | null; sales: number;
  achievedPct: number | null; defaultTarget: number | null;
}
export interface CustomerTargetRow {
  target: SalesTarget; customerName: string; assignedVisitorId: string | null;
  sales: number; achievedPct: number | null; remaining: number; orders: number;
}
export interface TargetsPayload {
  period: string; periodLabel: string; previousPeriod: string; previousPeriodLabel: string;
  visitors: VisitorTargetRow[]; customers: CustomerTargetRow[];
  summary: {
    visitorTargets: number; visitorsTotal: number; visitorAmount: number;
    customerTargets: number; customerAmount: number; previousVisitorTargets: number;
    previousCustomerTargets: number; achievedVisitors: number;
  };
}

export interface CustomerOption { id: string; name: string; assignedVisitorId: string | null }

interface Draft {
  ownerType: "visitor" | "customer"; ownerId: string; amount: string; visitTarget: string; note: string;
}

export function TargetsManager({ data, customers, canEdit, period, onPeriodChange }: {
  data: TargetsPayload; customers: CustomerOption[]; canEdit: boolean;
  period: string; onPeriodChange: (period: string) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<"visitor" | "customer">("visitor");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SalesTarget | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["commission-targets"] });
    qc.invalidateQueries({ queryKey: ["commission-dashboard"] });
    qc.invalidateQueries({ queryKey: ["visitor-dashboard"] });
  };

  const save = useMutation({
    mutationFn: (payload: Draft) => api.post("/commissions/targets", {
      action: "save",
      target: {
        ownerType: payload.ownerType, ownerId: payload.ownerId, periodKey: period,
        amount: Number(payload.amount), qty: null,
        visitTarget: payload.visitTarget === "" ? null : Number(payload.visitTarget),
        note: payload.note,
      },
    }),
    onSuccess: () => { toast("تارگت ذخیره شد", "success"); setDraft(null); invalidate(); },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.post("/commissions/targets", { action: "delete", id }),
    onSuccess: () => { toast("تارگت حذف شد", "success"); setConfirmDelete(null); invalidate(); },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const copyPrevious = useMutation({
    mutationFn: () => api.post<{ copied: number; source: number }>("/commissions/targets", { action: "copyPrevious", periodKey: period, overwrite: false }),
    onSuccess: result => {
      const payload = result.data as unknown as { copied: number; source: number };
      toast(payload.source === 0 ? "ماه قبل تارگتی برای کپی وجود ندارد" : `${toFaDigits(payload.copied)} تارگت از ماه قبل کپی شد`, payload.copied > 0 ? "success" : "info");
      invalidate();
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const visitorRows = useMemo(() => {
    const search = query.trim();
    return data.visitors.filter(row => !search || row.name.includes(search) || (row.supervisorName ?? "").includes(search));
  }, [data.visitors, query]);

  const customerRows = useMemo(() => {
    const search = query.trim();
    const byId = new Map(data.customers.map(row => [row.target.ownerId, row]));
    const withoutTarget = customers
      .filter(customer => !byId.has(customer.id))
      .map(customer => ({
        target: null as unknown as SalesTarget, customerName: customer.name, assignedVisitorId: customer.assignedVisitorId,
        sales: 0, achievedPct: null, remaining: 0, orders: 0, customerId: customer.id,
      }));
    const rows = [...data.customers.map(row => ({ ...row, customerId: row.target.ownerId })), ...withoutTarget];
    return rows.filter(row => !search || row.customerName.includes(search));
  }, [data.customers, customers, query]);

  const openVisitor = (row: VisitorTargetRow) => setDraft({
    ownerType: "visitor", ownerId: row.visitorId,
    amount: String(row.target?.amount ?? row.defaultTarget ?? ""),
    visitTarget: row.target?.visitTarget != null ? String(row.target.visitTarget) : "",
    note: row.target?.note ?? "",
  });
  const openCustomer = (row: CustomerTargetRow & { customerId: string }) => setDraft({
    ownerType: "customer", ownerId: row.customerId,
    amount: String(row.target?.amount ?? ""),
    visitTarget: row.target?.visitTarget != null ? String(row.target.visitTarget) : "",
    note: row.target?.note ?? "",
  });

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title={`تارگت ماه ${data.periodLabel}`} icon={Target}
          subtitle="برای هر ویزیتور و هر مغازه یک عدد هدف تعیین کنید؛ سنجش با فروش «تأییدشده» همان ماه انجام می‌شود."
          action={canEdit ? (
            <Button size="sm" variant="secondary" disabled={copyPrevious.isPending} onClick={() => copyPrevious.mutate()}>
              <Copy size={12} /> کپی از {data.previousPeriodLabel}
            </Button>
          ) : undefined}
        />
        <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
          <div className="flex shrink-0 rounded-xl border border-slate-200 p-0.5">
            <button type="button" onClick={() => setMode("visitor")}
              className={cn("flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold", mode === "visitor" ? "bg-brand-600 text-white" : "text-slate-500")}>
              <Users size={11} /> ویزیتورها ({toFaDigits(data.summary.visitorTargets)}/{toFaDigits(data.summary.visitorsTotal)})
            </button>
            <button type="button" onClick={() => setMode("customer")}
              className={cn("flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold", mode === "customer" ? "bg-brand-600 text-white" : "text-slate-500")}>
              <Store size={11} /> مغازه‌ها ({toFaDigits(data.summary.customerTargets)})
            </button>
          </div>
          <label className="relative min-w-0 flex-1 basis-[9rem] sm:max-w-[14rem]">
            <Search size={12} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={query} onChange={event => setQuery(event.target.value)} placeholder={mode === "visitor" ? "جست‌وجوی ویزیتور…" : "جست‌وجوی مغازه…"} className="pr-7" />
          </label>
          <Select value={period} onChange={event => onPeriodChange(event.target.value)} className="min-w-0 flex-1 basis-[7rem] sm:w-32 sm:flex-none">
            {[0, -1, -2].map(offset => {
              const key = offset === 0 ? data.period : offset === -1 ? data.previousPeriod : shiftKey(data.previousPeriod, -1);
              return <option key={key} value={key}>{offset === 0 ? data.periodLabel : offset === -1 ? data.previousPeriodLabel : periodLabelFallback(key)}</option>;
            })}
          </Select>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 px-3 pb-3 lg:grid-cols-4">
          <MiniStat label="تارگت ویزیتورها" value={formatToman(data.summary.visitorAmount, true)} />
          <MiniStat label="تارگت مغازه‌ها" value={formatToman(data.summary.customerAmount, true)} />
          <MiniStat label="ویزیتورهای رسیده" value={`${toFaDigits(data.summary.achievedVisitors)} نفر`} />
          <MiniStat label="بدون تارگت" value={`${toFaDigits(data.summary.visitorsTotal - data.summary.visitorTargets)} نفر`} tone={data.summary.visitorsTotal - data.summary.visitorTargets > 0 ? "amber" : "ok"} />
        </div>
      </Card>

      <Card className="min-w-0">
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[30rem] text-right text-[10px] sm:min-w-[38rem]">
            <thead>
              <tr className="border-b border-slate-100 text-[9px] text-slate-400">
                <th className="px-2 py-2 font-bold">{mode === "visitor" ? "ویزیتور" : "مغازه"}</th>
                <th className="px-2 py-2 font-bold">فروش تأییدشده</th>
                <th className="px-2 py-2 font-bold">تارگت</th>
                <th className="px-2 py-2 font-bold">پیشرفت</th>
                <th className="px-2 py-2 font-bold">هدف ویزیت</th>
                <th className="px-2 py-2 font-bold" />
              </tr>
            </thead>
            <tbody>
              {mode === "visitor" ? visitorRows.map(row => (
                <tr key={row.visitorId} className="border-b border-slate-50 last:border-0">
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="grid h-6 w-6 shrink-0 place-content-center rounded-full text-[8.5px] font-extrabold text-white" style={{ backgroundColor: row.avatarColor }}>{row.initials}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-bold text-slate-700">{row.name}</span>
                        <span className="block text-[8.5px] text-slate-400">{row.supervisorName ?? "—"}</span>
                      </span>
                      {!row.target && <Badge tone="amber">بدون تارگت</Badge>}
                    </div>
                  </td>
                  <td className="px-2 py-2 font-num text-slate-700">{formatToman(row.sales, true)}</td>
                  <td className="px-2 py-2 font-num font-extrabold text-slate-800">
                    {row.target ? formatToman(row.target.amount, true) : <span className="text-[9px] font-normal text-slate-400">—</span>}
                  </td>
                  <td className="w-28 px-2 py-2">
                    <TargetBar sales={row.sales} target={row.target?.amount ?? null} compact />
                    <span className="mt-0.5 block text-[8.5px] text-slate-400 font-num">{row.achievedPct == null ? "—" : `${toFaDigits(Math.round(row.achievedPct))}٪`}</span>
                  </td>
                  <td className="px-2 py-2 font-num text-slate-600">{row.target?.visitTarget != null ? toFaDigits(row.target.visitTarget) : "—"}</td>
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-1">
                      <button type="button" aria-label={`تعیین تارگت ${row.name}`} disabled={!canEdit} onClick={() => openVisitor(row)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-40"><Pencil size={11} /></button>
                      {row.target && (
                        <button type="button" aria-label={`حذف تارگت ${row.name}`} disabled={!canEdit} onClick={() => setConfirmDelete(row.target)}
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-40"><Trash2 size={11} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              )) : customerRows.map(row => (
                <tr key={row.customerId} className="border-b border-slate-50 last:border-0">
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 truncate font-bold text-slate-700">{row.customerName}</span>
                      {row.target ? null : <Badge tone="slate">بدون تارگت</Badge>}
                    </div>
                    <span className="block text-[8.5px] text-slate-400">{data.visitors.find(visitor => visitor.visitorId === row.assignedVisitorId)?.name ?? "بدون ویزیتور"}</span>
                  </td>
                  <td className="px-2 py-2 font-num text-slate-700">{row.sales > 0 ? formatToman(row.sales, true) : "—"}</td>
                  <td className="px-2 py-2 font-num font-extrabold text-slate-800">{row.target ? formatToman(row.target.amount, true) : "—"}</td>
                  <td className="w-28 px-2 py-2">
                    <TargetBar sales={row.sales} target={row.target?.amount ?? null} compact />
                    <span className="mt-0.5 block text-[8.5px] text-slate-400 font-num">{row.achievedPct == null ? "—" : `${toFaDigits(Math.round(row.achievedPct))}٪`}</span>
                  </td>
                  <td className="px-2 py-2 font-num text-slate-600">{row.target?.visitTarget != null ? toFaDigits(row.target.visitTarget) : "—"}</td>
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-1">
                      <button type="button" aria-label={`تعیین تارگت ${row.customerName}`} disabled={!canEdit} onClick={() => openCustomer(row)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-40"><Pencil size={11} /></button>
                      {row.target && (
                        <button type="button" aria-label={`حذف تارگت ${row.customerName}`} disabled={!canEdit} onClick={() => setConfirmDelete(row.target)}
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-40"><Trash2 size={11} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {((mode === "visitor" && visitorRows.length === 0) || (mode === "customer" && customerRows.length === 0)) && (
                <tr><td colSpan={6} className="py-8 text-center text-[10px] text-slate-400">موردی با این جست‌وجو پیدا نشد.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {canEdit && (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setDraft({ ownerType: mode, ownerId: "", amount: "", visitTarget: "", note: "" })}>
            <Plus size={12} /> {mode === "visitor" ? "تارگت ویزیتور جدید" : "تارگت مغازهٔ جدید"}
          </Button>
        )}
      </Card>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.ownerType === "customer" ? "تارگت فروش مغازه" : "تارگت فروش ویزیتور"}
        footer={<>
          <Button variant="ghost" onClick={() => setDraft(null)}>انصراف</Button>
          <Button disabled={!draft || !draft.ownerId || !draft.amount || Number(draft.amount) <= 0 || save.isPending} onClick={() => draft && save.mutate(draft)}>
            {save.isPending ? "در حال ذخیره…" : "ذخیرهٔ تارگت"}
          </Button>
        </>}>
        {draft && (
          <div className="space-y-3">
            <div>
              <Label>{draft.ownerType === "customer" ? "مغازه" : "ویزیتور"}</Label>
              <Select value={draft.ownerId} onChange={event => setDraft({ ...draft, ownerId: event.target.value })}>
                <option value="">— انتخاب کنید —</option>
                {draft.ownerType === "visitor"
                  ? data.visitors.map(row => <option key={row.visitorId} value={row.visitorId}>{row.name}</option>)
                  : customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>مبلغ تارگت (تومان)</Label>
              <Input type="number" min={0} step={1_000_000} value={draft.amount} onChange={event => setDraft({ ...draft, amount: event.target.value })} placeholder="مثلاً ۵۰۰۰۰۰۰۰۰" />
              {Number(draft.amount) > 0 && <p className="mt-1 text-[9px] font-bold text-brand-700 font-num">= {formatToman(Number(draft.amount))}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>هدف تعداد ویزیت (اختیاری)</Label>
                <Input type="number" min={0} max={1000} value={draft.visitTarget} onChange={event => setDraft({ ...draft, visitTarget: event.target.value })} />
              </div>
              <div>
                <Label>ماه</Label>
                <Input value={data.periodLabel} disabled />
              </div>
            </div>
            <div>
              <Label>یادداشت طرح (اختیاری)</Label>
              <Textarea rows={2} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} placeholder="مثلاً: رشد ۱۵٪ با تمرکز بر پروژه‌های آسانسور" />
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="حذف تارگت"
        footer={<>
          <Button variant="ghost" onClick={() => setConfirmDelete(null)}>انصراف</Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => confirmDelete && remove.mutate(confirmDelete.id)}>حذف</Button>
        </>}>
        <p className="text-[11px] leading-6 text-slate-600">این تارگت حذف شود؟ فروش ثبت‌شده دست‌نخورده می‌ماند و فقط سنجش پیشرفت خالی می‌شود.</p>
      </Modal>
    </div>
  );
}

const shiftKey = (period: string, months: number) => {
  const [year, month] = period.split("-").map(Number);
  const total = year * 12 + (month - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12 + 12) % 12 + 1).padStart(2, "0")}`;
};
const periodLabelFallback = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  const mid = new Date(Date.UTC(year, month - 1, 15, 12));
  const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", timeZone: "UTC" }).formatToParts(mid);
  return `${parts.find(part => part.type === "month")?.value ?? ""} ${(parts.find(part => part.type === "year")?.value ?? "").replace(/[^\d۰-۹]/g, "")}`.trim();
};

function MiniStat({ label, value, tone = "ok" }: { label: string; value: string; tone?: "ok" | "amber" }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
      <div className="truncate text-[9px] text-slate-400">{label}</div>
      <div className={cn("mt-0.5 truncate font-num text-[11px] font-extrabold sm:text-[11.5px]", tone === "amber" ? "text-amber-700" : "text-slate-800")}>{value}</div>
    </div>
  );
}
