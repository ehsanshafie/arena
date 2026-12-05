"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { RelatedDocuments } from "@/components/RelatedDocuments";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Phone, MapPin, ShoppingCart, ClipboardCheck, ListTodo, StickyNote, UserRound, Wallet, Receipt, CalendarClock, Lock, LocateFixed, Pencil, Search } from "lucide-react";
import { api, ApiError } from "@/infrastructure/api/client";
import { useAuth } from "@/lib/store/auth";
import { useAccess } from "@/lib/use-access";
import { ReadOnlyNotice } from "@/components/access/AccessGuard";
import { can } from "@/lib/permissions";
import { outbox } from "@/lib/offline-outbox";
import { Card, CardHeader, Badge, Button, Tabs, Spinner, DemoBadge, useToast, Input, Select, Label, Textarea, Modal } from "@/components/ui";
import { PinPicker } from "@/components/customers/PinPicker";
import { FindOrCreateCustomer } from "@/components/customers/FindOrCreateCustomer";
import { cn, formatToman, formatJalali, toFaDigits } from "@/lib/format";
import { VISIT_STATUS_LABELS, ORDER_STATUS_LABELS, TASK_STATUS_LABELS, TASK_PRIORITY_LABELS, type Customer, type Visit, type Order, type Task, type Territory, type User } from "@/lib/types";
import { CustomFieldsCard } from "@/components/customers/CustomFieldsCard";
import { VisitorCustomerProfile } from "@/components/customers/VisitorCustomerProfile";
import { MarketBasketCard } from "@/components/customers/MarketBasketCard";
import { JalaliDatePicker } from "@/components/ui/JalaliDatePicker";
import { shiftDateKey, todayKey } from "@/lib/jalali";

interface CustomerDetail extends Customer {
  assignedVisitor: User | null;
  territory: Territory | null;
  visits: Visit[];
  orders: Order[];
  tasks: Task[];
}

const STATUS_LABEL: Record<string, { label: string; tone: "green" | "amber" | "slate" }> = {
  active: { label: "فعال", tone: "green" }, prospect: { label: "بالقوه", tone: "amber" }, inactive: { label: "غیرفعال", tone: "slate" },
};

export default function CustomerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const user = useAuth(s => s.user);
  const access = useAccess();
  const ledgerVisible = access.canView("customer_ledger");
  const contactsVisible = access.canView("customer_contacts");
  const canManageCustomer = can(user?.role, "customers.manage") && access.canEdit("customer_edit");
  const toast = useToast();
  const [tab, setTab] = useState("overview");
  const [note, setNote] = useState("");
  const [pickLocation, setPickLocation] = useState(false);
  const [pinDraft, setPinDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState<string | null>(null);
  const [contactEdit, setContactEdit] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [phonesDraft, setPhonesDraft] = useState("");
  const [addressDraft, setAddressDraft] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [taskDue, setTaskDue] = useState(() => shiftDateKey(todayKey(), 2));

  const { data: c, isLoading, isError } = useQuery({ queryKey: ["customer", id], queryFn: () => api.get<CustomerDetail>(`/customers/${id}`).then(r => r.data) });
  const { data: territories = [] } = useQuery({ queryKey: ["territories"], queryFn: () => api.get<Territory[]>("/territories").then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/customers/${id}`, body),
    onSuccess: () => {
      toast("ذخیره شد", "success"); setNote(""); setContactEdit(false);
      qc.invalidateQueries({ queryKey: ["customer", id] });
      qc.invalidateQueries({ queryKey: ["map-customers"] });
      qc.invalidateQueries({ queryKey: ["customers-all"] });
    },
    onError: (e, vars) => {
      // Network blip + addNote → durable queue instead of losing the note
      const isNetwork = (e instanceof ApiError && e.status === 0)
        || (!(e instanceof ApiError) && (e instanceof TypeError || (e instanceof Error && /fetch|network|failed/i.test(e.message))));
      if (isNetwork && typeof vars.addNote === "string" && vars.addNote.trim()) {
        const noteText = vars.addNote.trim();
        void (async () => {
          try {
            await outbox.add({ kind: "customer.note", clientRequestId: `note-${id}-${Date.now()}`, payload: { customerId: id, note: noteText } });
            toast("اتصال برقرار نیست؛ یادداشت در صف همگام‌سازی قرار گرفت", "info");
            setNote("");
          } catch (storageErr) {
            toast(`ذخیره‌سازی محلی هم ناموفق بود (${storageErr instanceof Error ? storageErr.message : "خطای ناشناخته"})؛ یادداشت ثبت نشد`, "error");
          }
        })();
        return;
      }
      if (e instanceof ApiError && e.status === 409) { toast(e.message, "error"); return; }
      toast(e instanceof Error && e.message ? e.message : "خطا در ذخیره تغییرات", "error");
    },
  });

  /** Save a pin chosen on the mini map — the single write path for the profile page. */
  const savePin = (lat: number, lng: number) => { setPinDraft({ lat, lng }); patch.mutate({ lat, lng }); };

  /** One-tap GPS: capture the phone's position and attach it to this customer. */
  const locateAndSave = () => {
    setLocateNote(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) { setLocateNote("این مرورگر موقعیت مکانی نمی‌دهد؛ از انتخاب روی نقشه استفاده کنید."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => { setLocating(false); patch.mutate({ lat: position.coords.latitude, lng: position.coords.longitude }); setLocateNote("موقعیت فعلی ثبت شد."); },
      () => { setLocating(false); setLocateNote("دسترسی به موقعیت ممکن نشد؛ نقطه را روی نقشه انتخاب کنید."); },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  /** Save the contact box (all phone numbers + address) with duplicate protection. */
  const saveContacts = (bypass = false) => {
    const phones = phonesDraft.split(/[,،\s/]+/).map(value => value.trim()).filter(Boolean);
    patch.mutate({ phones, address: addressDraft.trim(), ...(bypass ? { bypassDuplicateCheck: true } : {}) });
  };

  const createTask = useMutation({
    mutationFn: () => api.post("/tasks", { title: taskTitle, visitorId: c?.assignedVisitorId ?? visitors[0]?.id, customerId: id, priority: taskPriority, dueDate: taskDue }),
    onSuccess: () => { toast("وظیفه ثبت شد", "success"); setTaskTitle(""); qc.invalidateQueries({ queryKey: ["customer", id] }); },
    onError: () => toast("خطا در ثبت وظیفه", "error"),
  });

  if (isLoading) return <Spinner label="در حال بارگذاری پرونده مشتری…" />;
  if (isError || !c) return <Card className="p-8 text-center text-slate-500">مشتری یافت نشد.</Card>;

  if (user?.role === "visitor") return <div className="space-y-4"><VisitorCustomerProfile customer={c} visitorId={user.id} note={note} onNoteChange={setNote} onSaveNote={() => patch.mutate({ addNote: note.trim() })} saving={patch.isPending} /><RelatedDocuments kind="customer" id={id} /></div>;

  const status = STATUS_LABEL[c.status];
  const orderCount = c.orders.length;
  const avgOrder = orderCount ? c.orders.reduce((s, o) => s + o.total, 0) / orderCount : 0;

  const tabs = [
    { key: "overview", label: "نمای کلی" },
    { key: "visits", label: "ویزیت‌ها", count: c.visits.length },
    { key: "orders", label: "سفارشات", count: c.orders.length },
    { key: "tasks", label: "وظایف", count: c.tasks.length },
    { key: "notes", label: "یادداشت‌ها", count: c.notes.length },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button onClick={() => router.push("/customers")} className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-brand-700"><ArrowRight size={14} />بازگشت به مشتریان</button>
        <DemoBadge />
      </div>

      <ReadOnlyNotice feature="customers_list" />

      {/* Header */}
      <Card className="p-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-sky-50 text-2xl font-extrabold text-sky-700">{c.name.slice(0, 1)}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold text-slate-800">{c.name}</h1>
              <Badge tone={status.tone}>{status.label}</Badge>
              {c.tags.map(t => <Badge key={t} tone="violet">{t}</Badge>)}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">{c.category} · شخص رابط: <b>{c.contactPerson}</b></p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
              {contactsVisible && c.phones.map(p => <a key={p} href={`tel:${p}`} className="flex items-center gap-1 hover:text-brand-700 font-num" dir="ltr"><Phone size={11} />{p}</a>)}
              {contactsVisible && canManageCustomer && (
                <button type="button" onClick={() => { setPhonesDraft(c.phones.join("، ")); setAddressDraft(c.address ?? ""); setContactEdit(true); }}
                  className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 hover:border-brand-300 hover:text-brand-700">
                  <Pencil size={10} />ویرایش تماس و نشانی
                </button>
              )}
              {!contactsVisible && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">اطلاعات تماس محدود شده است</span>}
              <span className="flex items-center gap-1"><MapPin size={11} />{c.lat != null ? <span className="font-num" dir="ltr">{c.lat.toFixed(4)}, {c.lng?.toFixed(4)}</span> : "بدون موقعیت ثبت‌شده"}</span>
            </div>
            {contactsVisible && <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-slate-400">{c.address}</p>}
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-2 text-center">
              <div className="text-[9px] text-slate-400">مانده‌حساب (نمایشی)</div>
              {ledgerVisible
                ? <div className={cn("text-base font-extrabold font-num", (c.outstandingBalance ?? 0) > 0 ? "text-orange-700" : "text-emerald-600")}>{(c.outstandingBalance ?? 0) > 0 ? formatToman(c.outstandingBalance ?? 0, true) : "تسویه"}</div>
                : <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-slate-400"><Lock size={11} />بدون دسترسی</div>}
            </div>
            <div className="flex gap-1.5">
              {access.canEdit("order_create") && <Link href={`/orders/new?customer=${c.id}`}><Button size="sm" className="bg-amber-500 text-[#12312a] hover:bg-amber-400"><ShoppingCart size={13} />ثبت سفارش</Button></Link>}
              {access.canEdit("visit_planner") && <Link href={`/visits?new=${c.id}`}><Button size="sm" variant="secondary"><ClipboardCheck size={13} />برنامه ویزیت</Button></Link>}
            </div>
          </div>
        </div>
      </Card>

      {/* Assignment + location editing */}
      {canManageCustomer && <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center justify-between"><h3 className="text-[12px] font-extrabold text-slate-700">تخصیص ویزیتور و قلمرو</h3><UserRound size={15} className="text-slate-400" /></div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div><Label>ویزیتور اختصاصی</Label>
              <Select value={c.assignedVisitorId ?? ""} onChange={e => patch.mutate({ assignedVisitorId: e.target.value || null })}>
                <option value="">بدون ویزیتور</option>
                {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
            </div>
            <div><Label>قلمرو</Label>
              <Select value={c.territoryId ?? ""} onChange={e => patch.mutate({ territoryId: e.target.value || null })}>
                <option value="">بدون قلمرو</option>
                {territories.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold text-slate-700">موقعیت جغرافیایی مشتری</h3>
            <Button size="sm" variant={c.lat != null ? "secondary" : "primary"} onClick={() => setPickLocation(true)}>
              <MapPin size={12} />{c.lat != null ? "اصلاح موقعیت روی نقشه" : "ثبت موقعیت روی نقشه"}
            </Button>
          </div>
          {c.lat != null && c.lng != null ? (
            <>
              <PinPicker lat={pinDraft?.lat ?? c.lat} lng={pinDraft?.lng ?? c.lng} onChange={savePin} height={160} compact />
              <p className="mt-1 text-[9.5px] text-slate-500">برای جابه‌جایی نشانگر را بکشید یا روی نقشه بزنید؛ تغییر بلافاصله ذخیره می‌شود.</p>
            </>
          ) : (
            <div className="mt-2 rounded-xl border border-dashed border-amber-200 bg-amber-50/70 px-3 py-3 text-[10.5px] leading-5 text-amber-800">
              <b>این مشتری روی نقشه نیست.</b> با انتخاب نقطهٔ فروشگاه، نشانگر آن روی نقشهٔ عملیات و مسیر ویزیتورها نمایش داده می‌شود.
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" onClick={() => setPickLocation(true)}><MapPin size={12} />انتخاب روی نقشه / GPS</Button>
                <Button size="sm" variant="secondary" onClick={locateAndSave} disabled={locating}><LocateFixed size={12} />{locating ? "در حال دریافت…" : "موقعیت فعلی من (GPS)"}</Button>
              </div>
              {locateNote && <p className="mt-1 text-[9.5px] text-amber-700">{locateNote}</p>}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <Link href={`/map?customer=${c.id}`} className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-700 hover:underline"><MapPin size={11} />دیدن روی نقشهٔ عملیات</Link>
            <button type="button" onClick={() => setMergeOpen(true)} className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-amber-700"><Search size={11} />این فروشگاه قبلاً با پروندهٔ دیگری ثبت شده؟</button>
          </div>
        </Card>
      </div>}

      {/* ── choose the pin on a map (same picker as the operations map) ── */}
      {canManageCustomer && (
        <Modal open={pickLocation} onClose={() => setPickLocation(false)} title={`موقعیت فروشگاه «${c.name}»`} size="lg"
          footer={
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setPickLocation(false)}>بستن</Button>
              <Button disabled={!pinDraft || patch.isPending} onClick={() => { if (pinDraft) { savePin(pinDraft.lat, pinDraft.lng); setPickLocation(false); } }}>
                <MapPin size={13} />ذخیرهٔ موقعیت
              </Button>
            </div>
          }>
          <p className="mb-2 text-[10.5px] leading-5 text-slate-500">نقطهٔ دقیق فروشگاه را روی نقشه بزنید یا نشانگر را بکشید؛ با دکمهٔ GPS هم می‌توانید موقعیت فعلی خود را ثبت کنید.</p>
          <PinPicker lat={pinDraft?.lat ?? c.lat} lng={pinDraft?.lng ?? c.lng} onChange={(lat, lng) => setPinDraft({ lat, lng })} height={320} />
        </Modal>
      )}

      {/* ── the same find-or-create flow, here for de-duplicating an old record ── */}
      {canManageCustomer && (
        <FindOrCreateCustomer
          open={mergeOpen}
          onClose={() => setMergeOpen(false)}
          intent="profile"
          initialPin={c.lat != null && c.lng != null ? { lat: c.lat, lng: c.lng } : pinDraft}
          initialQuery={c.name}
          excludeCustomerId={c.id}
          onLinked={(customerId) => { setMergeOpen(false); toast("موقعیت و اطلاعات تازه به پروندهٔ انتخاب‌شده منتقل شد", "success"); router.push(`/customers/${customerId}`); }}
        />
      )}

      {/* ── all phone numbers + address in one box ── */}
      {canManageCustomer && (
        <Modal open={contactEdit} onClose={() => setContactEdit(false)} title="شماره‌های تماس و نشانی"
          footer={
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setContactEdit(false)}>انصراف</Button>
              <Button onClick={() => saveContacts(false)} disabled={patch.isPending}>ذخیره</Button>
            </div>
          }>
          <div className="space-y-2">
            <div>
              <Label>شماره‌های تماس (هر تعداد، با کاما جدا کنید)</Label>
              <Input dir="ltr" className="text-left font-num" value={phonesDraft} onChange={e => setPhonesDraft(e.target.value)} placeholder="0913…، 0313…" />
              <p className="mt-1 text-[9px] text-slate-400">با فاصله، خط تیره یا پیش‌شمارهٔ +98 هم می‌توانید وارد کنید؛ خودکار یکسان‌سازی می‌شود.</p>
            </div>
            <div>
              <Label>نشانی</Label>
              <Textarea value={addressDraft} onChange={e => setAddressDraft(e.target.value)} rows={3} />
            </div>
            {patch.isError && patch.error instanceof ApiError && patch.error.status === 409 && patch.error.code === "DUPLICATE_PHONE" && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10px] text-amber-800">
                {patch.error.message}
                <button type="button" onClick={() => saveContacts(true)} className="mr-1 font-extrabold underline">با این وجود ذخیره کن</button>
              </div>
            )}
          </div>
        </Modal>
      )}

      <RelatedDocuments kind="customer" id={id} />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "مجموع خرید", value: formatToman(c.totalPurchases, true), icon: Wallet, tone: "text-emerald-700 bg-emerald-50" },
              { label: "تعداد سفارشات", value: toFaDigits(orderCount), icon: Receipt, tone: "text-violet-700 bg-violet-50" },
              { label: "میانگین سفارش‌ها (همهٔ وضعیت‌ها)", value: formatToman(avgOrder, true), icon: ShoppingCart, tone: "text-sky-700 bg-sky-50" },
              { label: "تعداد ویزیت‌ها", value: toFaDigits(c.visits.length), icon: ClipboardCheck, tone: "text-amber-700 bg-amber-50" },
            ].map(x => (
              <Card key={x.label} className="p-3.5">
                <div className={cn("grid h-9 w-9 place-items-center rounded-lg", x.tone)}><x.icon size={17} /></div>
                <div className="mt-2 text-[13px] font-extrabold text-slate-800 font-num">{x.value}</div>
                <div className="text-[10px] font-semibold text-slate-500">{x.label}</div>
              </Card>
            ))}
          </div>
          <MarketBasketCard customerId={c.id} lines={c.marketLines ?? []} updatedAt={c.marketUpdatedAt} updatedBy={c.marketUpdatedBy} canEdit={canManageCustomer} />
          <CustomFieldsCard customerId={c.id} initialValues={c.customValues ?? {}} history={c.customValuesHistory ?? []} />
                    <Card className="p-4">
            <div className="flex items-center gap-2 text-[12px] font-extrabold text-slate-700"><CalendarClock size={15} />برنامه و آخرین تعامل</div>
            <div className="mt-2 grid gap-2 text-[11px] text-slate-600 sm:grid-cols-2">
              <p>آخرین ویزیت: <b className="font-num">{c.lastVisitAt ? formatJalali(c.lastVisitAt, true) : "—"}</b></p>
              <p>ویزیت بعدی: <b className="font-num">{c.nextVisitAt ? formatJalali(c.nextVisitAt, true) : "برنامه‌ریزی نشده"}</b></p>
              <p>تاریخ ثبت مشتری: <b className="font-num">{formatJalali(c.createdAt)}</b></p>
              <p>ثبت‌کننده: <b>{c.createdBy.startsWith("user") ? "ویزیتور میدانی" : c.createdBy}</b></p>
            </div>
          </Card>
        </>
      )}

      {tab === "visits" && (
        <Card>
          <CardHeader title="تاریخچه ویزیت‌ها" icon={ClipboardCheck} action={<Link href={`/visits?new=${c.id}`}><Button size="sm" variant="secondary">ویزیت جدید</Button></Link>} />
          <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
            <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">تاریخ</th><th className="px-3 py-2">هدف</th><th className="px-3 py-2">وضعیت</th><th className="px-3 py-2">نتیجه</th></tr></thead>
            <tbody>{c.visits.map(v => (
              <tr key={v.id} className="border-b border-slate-50"><td className="px-3 py-2 font-num text-slate-500"><Link href={`/visits/${v.id}`} className="font-bold text-brand-700 hover:underline">{formatJalali(v.plannedAt, true)}</Link></td><td className="px-3 py-2 text-slate-600">{v.purpose}</td><td className="px-3 py-2"><Badge tone={v.status === "completed" ? "green" : v.status === "missed" ? "rose" : "amber"}>{VISIT_STATUS_LABELS[v.status]}</Badge></td><td className="px-3 py-2 text-slate-500">{v.result ?? "—"}</td></tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      {tab === "orders" && (
        <Card>
          <CardHeader title="سفارشات" icon={ShoppingCart} action={<Link href={`/orders/new?customer=${c.id}`}><Button size="sm" variant="secondary">سفارش جدید</Button></Link>} />
          <div className="overflow-x-auto"><table className="w-full text-right text-[11px]">
            <thead><tr className="border-b border-slate-100 text-[10px] text-slate-400"><th className="px-3 py-2">کد</th><th className="px-3 py-2">تاریخ</th><th className="px-3 py-2">مبلغ</th><th className="px-3 py-2">وضعیت</th></tr></thead>
            <tbody>{c.orders.map(o => (
              <tr key={o.id} className="border-b border-slate-50"><td className="px-3 py-2"><Link href={`/orders/${o.id}`} className="font-bold text-brand-800 hover:underline font-num">{o.code}</Link></td><td className="px-3 py-2 font-num text-slate-500">{formatJalali(o.createdAt)}</td><td className="px-3 py-2 font-bold font-num text-slate-700">{formatToman(o.total, true)}</td><td className="px-3 py-2"><Badge tone={o.status === "pending_approval" ? "amber" : o.status === "rejected" ? "rose" : "green"}>{ORDER_STATUS_LABELS[o.status]}</Badge></td></tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      {tab === "tasks" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="وظایف مرتبط" icon={ListTodo} />
            <div className="divide-y divide-slate-50">
              {c.tasks.map(t => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0"><Link href={`/tasks/${t.id}`} className="text-[11px] font-semibold text-brand-700 hover:underline">{t.title}</Link><p className="text-[9px] text-slate-400 font-num">سررسید: {formatJalali(t.dueDate)} · اولویت: {TASK_PRIORITY_LABELS[t.priority]}</p></div>
                  <Badge tone={t.status === "done" ? "green" : t.status === "overdue" ? "rose" : "amber"}>{TASK_STATUS_LABELS[t.status]}</Badge>
                </div>
              ))}
              {!c.tasks.length && <p className="p-6 text-center text-[11px] text-slate-400">وظیفه‌ای ثبت نشده است.</p>}
            </div>
          </Card>
          {can(user?.role, "tasks.manage") && <Card className="p-4">
            <h3 className="text-[12px] font-extrabold text-slate-700">ثبت وظیفه جدید</h3>
            <div className="mt-2 space-y-2">
              <Textarea value={taskTitle} onChange={e => setTaskTitle(e.target.value)} placeholder="شرح وظیفه…" rows={2} />
              <div className="grid grid-cols-2 gap-2">
                <Select value={taskPriority} onChange={e => setTaskPriority(e.target.value as typeof taskPriority)} aria-label="اولویت">
                  {Object.entries(TASK_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                <JalaliDatePicker value={taskDue} onChange={setTaskDue} label="سررسید" />
              </div>
              <Button size="sm" className="w-full" disabled={taskTitle.trim().length < 3 || createTask.isPending} onClick={() => createTask.mutate()}>ثبت وظیفه</Button>
            </div>
          </Card>}
        </div>
      )}

      {tab === "notes" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="یادداشت‌ها و تعاملات" icon={StickyNote} />
            <div className="divide-y divide-slate-50 p-2">
              {c.notes.map((n, i) => <p key={i} className="rounded-lg px-3 py-2.5 text-[11px] leading-6 text-slate-600 hover:bg-slate-50">{n}</p>)}
              {!c.notes.length && <p className="p-6 text-center text-[11px] text-slate-400">یادداشتی ثبت نشده است.</p>}
            </div>
          </Card>
          <Card className="p-4">
            <h3 className="text-[12px] font-extrabold text-slate-700">افزودن یادداشت</h3>
            <Textarea value={note} onChange={e => setNote(e.target.value)} rows={3} placeholder="نتیجه تماس، نیاز مشتری، توافقات…" className="mt-2" />
            <Button size="sm" className="mt-2 w-full" disabled={note.trim().length < 3 || patch.isPending} onClick={() => patch.mutate({ addNote: note.trim() })}>ثبت یادداشت</Button>
          </Card>
        </div>
      )}
    </div>
  );
}
