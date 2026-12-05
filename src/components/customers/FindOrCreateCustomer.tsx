"use client";
// ─── «مشتری را پیدا کن یا بساز» ───
// One component, three doors into the same flow:
//   1. an *old* customer that already exists in the CRM but has no pin on the map
//      → search by shop name / any phone number / address, then attach the new location
//        (and any new phone numbers) to that existing record;
//   2. a *new* customer → create it with the pin and the shop details in one step;
//   3. nothing found → the same form, pre-filled with what was typed, so creating is
//      never more than one click away.
// It is used both from the operations map and from the customer profile, so the rules
// (search fields, duplicate protection, what gets saved) live here exactly once.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, CheckCircle2, MapPin, Search, Store, TriangleAlert, UserPlus } from "lucide-react";
import { api, ApiError } from "@/infrastructure/api/client";
import { Badge, Button, Input, Label, Modal, Select, useToast } from "@/components/ui";
import { PinPicker } from "@/components/customers/PinPicker";
import { cn, formatJalali, formatToman, toFaDigits } from "@/lib/format";
import { CUSTOMER_CATEGORIES } from "@/infrastructure/mock/reference-data";
import { isValidPhone, MATCH_REASON_LABELS, newPhonesFor, parsePhones, type MatchReason } from "@/lib/customer-match";
import type { Customer, Territory, User } from "@/lib/types";

export interface MatchRow {
  id: string; name: string; category: string; contactPerson: string;
  phones: string[]; address: string; lat: number | null; lng: number | null; hasLocation: boolean;
  territoryId: string | null; assignedVisitorId: string | null; assignedVisitorName: string | null;
  status: string; totalPurchases: number; outstandingBalance: number; lastVisitAt: string | null;
  score: number; reasons: MatchReason[]; why: string;
}

export type LinkMode = "link" | "create";
export type PinIntent = "location" | "correct" | "profile";

export interface FindOrCreateCustomerProps {
  open: boolean;
  onClose: () => void;
  /** where the flow was opened from — changes wording, never the rules */
  intent?: PinIntent;
  /** pre-filled pin (map click / current profile location) */
  initialPin?: { lat: number; lng: number } | null;
  /** pre-filled search text (typed in a map search box, or the profile's own name) */
  initialQuery?: string;
  /** pre-filled shop details for a brand-new customer */
  initialDraft?: Partial<Draft>;
  /** when the flow starts from an existing profile: that customer is excluded from matches */
  excludeCustomerId?: string;
  /** existing pins for map context */
  contextPins?: Array<{ id: string; name: string; lat: number | null; lng: number | null }>;
  /** called after a successful link (existing customer) — returns the customer id */
  onLinked?: (customerId: string, result: LinkResult) => void;
  /** called after a successful create — returns the new customer id */
  onCreated?: (customerId: string) => void;
}

interface Draft {
  name: string; category: string; contactPerson: string; phones: string; address: string;
  lat: number | null; lng: number | null; territoryId: string; assignedVisitorId: string; status: "active" | "prospect";
}

export interface LinkResult {
  customerId: string; customerName: string;
  addedPhones: string[]; locationUpdated: boolean; addressUpdated: boolean; newAddress: string | null;
}

const emptyDraft = (initial?: Partial<Draft>, pin?: { lat: number; lng: number } | null): Draft => ({
  name: "", category: CUSTOMER_CATEGORIES[0], contactPerson: "", phones: "", address: "",
  lat: pin?.lat ?? null, lng: pin?.lng ?? null, territoryId: "", assignedVisitorId: "", status: "active",
  ...initial,
});

/** Split a free-text phone box into individual numbers (Persian digits and separators OK). */
const splitPhones = (raw: string) => parsePhones(raw).phones;

const INTRO: Record<PinIntent, { title: string; hint: string }> = {
  location: {
    title: "ثبت موقعیت روی نقشه",
    hint: "اگر این فروشگاه از قبل در سیستم هست، پیدایش کنید و همین موقعیت را به آن متصل کنید؛ اگر مشتری تازه‌ای است، همان‌جا ثبتش کنید.",
  },
  correct: {
    title: "اصلاح موقعیت و اطلاعات فروشگاه",
    hint: "موقعیت جدید را انتخاب کنید. اگر شماره یا آدرس تازه‌ای دارید، همان‌ها هم به پروندهٔ مشتری اضافه می‌شوند.",
  },
  profile: {
    title: "اتصال موقعیت به پروندهٔ مشتری",
    hint: "نقطهٔ درست فروشگاه را روی نقشه انتخاب کنید تا در نقشه و مسیر ویزیتورها نمایش داده شود.",
  },
};

export function FindOrCreateCustomer({
  open, onClose, intent = "location", initialPin = null, initialQuery = "", initialDraft,
  excludeCustomerId, contextPins = [], onLinked, onCreated,
}: FindOrCreateCustomerProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const [query, setQuery] = useState(initialQuery);
  const [phoneQuery, setPhoneQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(initialPin);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(initialDraft, initialPin));
  const [extraPhones, setExtraPhones] = useState("");
  const [overrideAddress, setOverrideAddress] = useState("");
  const [dupWarning, setDupWarning] = useState<string | null>(null);
  const intro = INTRO[intent];

  const searchPhones = useMemo(() => splitPhones(phoneQuery), [phoneQuery]);

  // Live candidate search: fires as soon as there is something to search for (name/phone/pin).
  const criteria = useMemo(() => ({
    q: query.trim(),
    phones: searchPhones,
    lat: pin?.lat ?? null,
    lng: pin?.lng ?? null,
    exclude: excludeCustomerId ?? null,
  }), [query, searchPhones, pin?.lat, pin?.lng, excludeCustomerId]);

  const hasInput = criteria.q.length >= 2 || criteria.phones.length > 0 || criteria.lat != null;
  const { data: matchData, isFetching, refetch } = useQuery({
    queryKey: ["customer-match", criteria],
    queryFn: () => api.get<{ items: MatchRow[]; strong: boolean }>("/customers/match", {
      q: criteria.q || undefined,
      phones: criteria.phones.length ? criteria.phones.join(",") : undefined,
      lat: criteria.lat ?? undefined,
      lng: criteria.lng ?? undefined,
      exclude: criteria.exclude ?? undefined,
    }).then(result => result.data),
    enabled: open && hasInput,
    staleTime: 5_000,
  });
  const matches = matchData?.items ?? [];
  const selected = matches.find(row => row.id === selectedId) ?? null;

  // Suggest creating a brand-new customer with exactly what was typed, when nothing matched.
  const suggestNew = hasInput && !isFetching && matches.length === 0;
  const draftPhones = [...splitPhones(draft.phones), ...splitPhones(extraPhones)];

  /* ── mode A: attach the new pin / phones to an existing customer ── */
  const linkMutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("مشتری انتخاب نشده است");
      const addedPhones = newPhonesFor(selected, draftPhones);
      const address = overrideAddress.trim() || draft.address.trim();
      const body: Record<string, unknown> = {};
      if (pin) { body.lat = pin.lat; body.lng = pin.lng; }
      if (addedPhones.length) body.phones = [...selected.phones, ...addedPhones];
      if (address && address !== selected.address) body.address = address;
      if (!Object.keys(body).length) throw new Error("تغییری برای ذخیره وجود ندارد");
      await api.patch(`/customers/${selected.id}`, body);
      return {
        result: {
          customerId: selected.id, customerName: selected.name,
          addedPhones,
          locationUpdated: !!pin,
          addressUpdated: !!body.address,
          newAddress: (body.address as string | undefined) ?? null,
        } satisfies LinkResult,
      };
    },
    onSuccess: ({ result }) => {
      const bits = [
        result.locationUpdated ? "موقعیت" : null,
        result.addedPhones.length ? `${toFaDigits(result.addedPhones.length)} شمارهٔ جدید` : null,
        result.addressUpdated ? "نشانی" : null,
      ].filter(Boolean).join(" و ");
      toast(`${bits} به پروندهٔ «${result.customerName}» اضافه شد`, "success");
      qc.invalidateQueries({ queryKey: ["map-customers"] });
      qc.invalidateQueries({ queryKey: ["customers-all"] });
      qc.invalidateQueries({ queryKey: ["customer", selected?.id] });
      onLinked?.(result.customerId, result);
      reset();
      onClose();
    },
    onError: (error) => toast(error instanceof Error ? error.message : "اتصال به مشتری انجام نشد", "error"),
  });

  /* ── mode B: create a brand-new customer, pin included ── */
  const createMutation = useMutation({
    mutationFn: (bypass: boolean) => api.post<Customer>("/customers", {
      name: draft.name.trim(),
      category: draft.category,
      contactPerson: draft.contactPerson.trim() || "—",
      phones: draftPhones,
      address: (overrideAddress || draft.address).trim(),
      lat: pin?.lat ?? draft.lat, lng: pin?.lng ?? draft.lng,
      territoryId: draft.territoryId || null,
      assignedVisitorId: draft.assignedVisitorId || null,
      status: draft.status,
      bypassDuplicateCheck: bypass,
    }),
    onSuccess: (response) => {
      toast(`مشتری «${response.data.name}» ثبت شد`, "success");
      qc.invalidateQueries({ queryKey: ["map-customers"] });
      qc.invalidateQueries({ queryKey: ["customers-all"] });
      onCreated?.(response.data.id);
      reset();
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && (error.code === "DUPLICATE_PHONE" || error.code === "DUPLICATE_CUSTOMER")) {
        setDupWarning(error.message);
        void refetch();
        return;
      }
      toast(error instanceof Error ? error.message : "ثبت مشتری انجام نشد", "error");
    },
  });

  function reset() {
    setSelectedId(null); setDupWarning(null); setExtraPhones(""); setOverrideAddress("");
    setQuery(initialQuery); setPhoneQuery("");
  }

  const close = () => { reset(); onClose(); };

  const pickCandidate = (row: MatchRow) => {
    setSelectedId(row.id);
    setDupWarning(null);
    // pre-fill what the existing record is missing so the operator only supplies the gap
    setDraft(d => ({ ...d, name: row.name, category: row.category, phones: row.phones.join("، "), address: d.address || row.address }));
    setOverrideAddress(row.address);
  };

  const startNew = () => {
    setSelectedId(null);
    setDraft(d => ({ ...d, name: d.name || query.trim() || "", phones: d.phones || searchPhones.join("، ") }));
  };

  const typedPhones = selected ? draftPhones : splitPhones(draft.phones);
  const canCreate = draft.name.trim().length >= 2
    && typedPhones.length > 0 && typedPhones.every(isValidPhone)
    && (overrideAddress.trim() || draft.address.trim()).length >= 5;

  const headerHint = selected
    ? `می‌خواهید این اطلاعات را به پروندهٔ «${selected.name}» اضافه کنید؟`
    : suggestNew
      ? "مشتری مشابهی پیدا نشد — این فروشگاه را به‌عنوان مشتری جدید ثبت کنید."
      : "با نام فروشگاه، هر یک از شماره‌ها یا موقعیت روی نقشه جستجو کنید.";

  return (
    <Modal open={open} onClose={close} title={intent === "location" ? "مشتری را پیدا کن یا ثبت کن" : intro.title} size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] text-slate-500">{headerHint}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={close}>انصراف</Button>
            {selected ? (
              <Button onClick={() => linkMutation.mutate()} disabled={linkMutation.isPending || (!pin && !draftPhones.length && !overrideAddress.trim())}>
                <CheckCircle2 size={14} />{linkMutation.isPending ? "در حال اتصال…" : `اتصال به «${selected.name}»`}
              </Button>
            ) : (
              <Button onClick={() => createMutation.mutate(Boolean(dupWarning))} disabled={!canCreate || createMutation.isPending}>
                <UserPlus size={14} />{createMutation.isPending ? "در حال ثبت…" : dupWarning ? "ثبت با وجود مشابهت" : "ثبت مشتری جدید"}
              </Button>
            )}
          </div>
        </div>
      }>
      <div className="grid gap-4 lg:grid-cols-[1.05fr_1fr]">
        {/* ── Left: search + results ── */}
        <section className="space-y-3">
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 px-3 py-2 text-[10.5px] leading-5 text-brand-900">{intro.hint}</div>

          <div>
            <Label>جستجو در مشتریان موجود</Label>
            <div className="relative">
              <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={query} onChange={event => setQuery(event.target.value)} className="pr-8" placeholder="نام فروشگاه، بخشی از نام…" aria-label="جستجوی نام فروشگاه" />
            </div>
          </div>
          <div>
            <Label>شمارهٔ تماس (هر تعداد، با کاما)</Label>
            <Input dir="ltr" value={phoneQuery} onChange={event => setPhoneQuery(event.target.value)} className="text-left font-num" placeholder="0913…، 0313…" aria-label="جستجو با شمارهٔ تماس" />
          </div>

          <PinPicker lat={pin?.lat ?? null} lng={pin?.lng ?? null} onChange={(lat, lng) => setPin({ lat, lng })}
            context={contextPins} focus={selected?.lat != null && selected.lng != null ? { lat: selected.lat, lng: selected.lng } : null} height={190} compact />

          <div className="min-h-24">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-extrabold text-slate-600">مشتریان مشابه ({toFaDigits(matches.length)})</span>
              {isFetching && <span className="flex items-center gap-1 text-[9px] text-slate-400"><span className="h-2.5 w-2.5 animate-spin rounded-full border border-slate-300 border-t-brand-600" />در حال جستجو…</span>}
            </div>
            {!hasInput && <p className="rounded-lg bg-slate-50 px-3 py-3 text-center text-[10px] text-slate-400">نام، شماره یا نقطهٔ روی نقشه را وارد کنید تا مشتریان مشابه پیدا شوند.</p>}
            {hasInput && !isFetching && matches.length === 0 && (
              <div className="rounded-lg border border-dashed border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-[10.5px] leading-5 text-emerald-800">
                <b>مشتری مشابهی در سیستم نیست.</b> در فرم روبه‌رو اطلاعات فروشگاه را کامل کنید تا به‌عنوان مشتری جدید ثبت شود.
              </div>
            )}
            <ul className="space-y-1.5">
              {matches.map(row => (
                <li key={row.id}>
                  <button type="button" onClick={() => pickCandidate(row)} aria-pressed={selectedId === row.id}
                    className={cn("w-full rounded-xl border px-2.5 py-2 text-right transition-colors",
                      selectedId === row.id ? "border-brand-500 bg-brand-50" : "border-slate-200 bg-white hover:border-brand-300 hover:bg-slate-50")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <Store size={12} className="text-slate-400" />
                          <span className="truncate text-[11.5px] font-extrabold text-slate-800">{row.name}</span>
                          {!row.hasLocation && <Badge tone="amber">بدون موقعیت</Badge>}
                          {row.hasLocation && <Badge tone="sky">روی نقشه</Badge>}
                        </div>
                        <p className="mt-0.5 truncate text-[9.5px] text-slate-500">{row.phones.join(" · ") || "بدون شماره"}</p>
                        <p className="truncate text-[9px] text-slate-400">{row.address || "بدون نشانی"}</p>
                      </div>
                      <div className="shrink-0 text-left">
                        <span className="block text-[9px] font-bold text-brand-700">{toFaDigits(Math.round(row.score * 100))}٪</span>
                        <span className="block text-[8.5px] text-slate-400">{toFaDigits(row.totalPurchases ? formatToman(row.totalPurchases, true) : "۰")}</span>
                      </div>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-1 text-[8.5px] text-slate-500">
                      {row.reasons.map(reason => <span key={reason} className="rounded bg-white px-1 py-0.5 font-bold text-brand-800 ring-1 ring-brand-100">{MATCH_REASON_LABELS[reason]}</span>)}
                      <span className="truncate text-slate-400">{row.why}</span>
                    </p>
                    <p className="mt-0.5 text-[8.5px] text-slate-400">
                      {row.assignedVisitorName ? `ویزیتور: ${row.assignedVisitorName}` : "بدون ویزیتور"}
                      {row.lastVisitAt ? ` · آخرین ویزیت ${formatJalali(row.lastVisitAt)}` : ""}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
            {hasInput && matches.length > 0 && !selected && (
              <button type="button" onClick={startNew} className="mt-2 w-full rounded-lg border border-dashed border-slate-300 px-2 py-2 text-[10px] font-bold text-slate-600 hover:border-brand-400 hover:text-brand-700">
                هیچ‌کدام نیست — مشتری جدید ثبت کن
              </button>
            )}
          </div>
        </section>

        {/* ── Right: the form (new customer, or the additions for an existing one) ── */}
        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700">
              <Building2 size={14} />{selected ? "اطلاعات تازه برای این پرونده" : "مشتری جدید"}
            </h3>
            {selected && <span className="text-[9px] text-slate-400">پرونده: {selected.name}</span>}
          </div>

          {dupWarning && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10px] text-amber-800">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{dupWarning}<br />اگر مطمئنید مشتری دیگری است، «ثبت با وجود مشابهت» را بزنید.</span>
            </div>
          )}

          {!selected && (
            <>
              <div>
                <Label>نام فروشگاه *</Label>
                <Input value={draft.name} onChange={event => setDraft(d => ({ ...d, name: event.target.value }))} placeholder="مثال: فروشگاه برق رفیعی" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>دسته‌بندی</Label>
                  <Select value={draft.category} onChange={event => setDraft(d => ({ ...d, category: event.target.value }))}>
                    {CUSTOMER_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>شخص رابط</Label>
                  <Input value={draft.contactPerson} onChange={event => setDraft(d => ({ ...d, contactPerson: event.target.value }))} placeholder="نام مسئول فروشگاه" />
                </div>
              </div>
            </>
          )}

          <div>
            <Label>{selected ? "شماره‌های جدید (اختیاری)" : "شمارهٔ تماس * (هر تعداد)"}</Label>
            <Input dir="ltr" className="text-left font-num" value={selected ? extraPhones : draft.phones}
              onChange={event => selected ? setExtraPhones(event.target.value) : setDraft(d => ({ ...d, phones: event.target.value }))}
              placeholder="0913…، 0313…" />
            {selected && newPhonesFor(selected, draftPhones).length > 0 && (
              <p className="mt-1 text-[9px] text-emerald-700">به پرونده اضافه می‌شود: {newPhonesFor(selected, draftPhones).map(phone => <span key={phone} dir="ltr" className="font-num">{phone} </span>)}</p>
            )}
            {!selected && parsePhones(draft.phones).invalid.length > 0 && (
              <p className="mt-1 text-[9px] text-rose-600">شمارهٔ نامعتبر: {parsePhones(draft.phones).invalid.join("، ")}</p>
            )}
          </div>

          <div>
            <Label>{selected ? "نشانی (در صورت تغییر)" : "نشانی *"}</Label>
            <Input value={selected ? overrideAddress : draft.address}
              onChange={event => selected ? setOverrideAddress(event.target.value) : setDraft(d => ({ ...d, address: event.target.value }))}
              placeholder="اصفهان، خیابان…، پلاک…" />
          </div>

          <div className="rounded-lg bg-white px-2.5 py-2 text-[9.5px] leading-5 text-slate-500">
            <span className="flex items-center gap-1 font-bold text-slate-600"><MapPin size={11} />موقعیت انتخاب‌شده</span>
            {pin ? <span dir="ltr" className="font-num">{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</span> : "هنوز نقطه‌ای انتخاب نشده — روی نقشه بزنید."}
            {selected && selected.hasLocation && pin && <span className="mr-1 block text-amber-700">توجه: این مشتری از قبل موقعیت دارد؛ با ذخیره، موقعیت جدید جایگزین می‌شود.</span>}
            {selected && !selected.hasLocation && <span className="mr-1 block text-emerald-700">این مشتری هنوز روی نقشه نیست؛ با ذخیره، به نقشه اضافه می‌شود.</span>}
          </div>

          {!selected && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>قلمرو</Label>
                <TerritorySelect value={draft.territoryId} onChange={value => setDraft(d => ({ ...d, territoryId: value }))} />
              </div>
              <div>
                <Label>ویزیتور اختصاصی</Label>
                <VisitorSelect value={draft.assignedVisitorId} onChange={value => setDraft(d => ({ ...d, assignedVisitorId: value }))} />
              </div>
            </div>
          )}

          {!selected && !canCreate && (
            <p className="flex items-start gap-1 text-[9px] leading-5 text-slate-400">
              <TriangleAlert size={10} className="mt-0.5 shrink-0" />
              برای ثبت: نام فروشگاه، حداقل یک شمارهٔ معتبر و نشانی لازم است.
            </p>
          )}
        </section>
      </div>
    </Modal>
  );
}

/* ── small data-backed selects, kept here so the flow is one file to reason about ── */
function TerritorySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { data: territories = [] } = useQuery({ queryKey: ["territories"], queryFn: () => api.get<Territory[]>("/territories").then(result => result.data), staleTime: 60_000 });
  return (
    <Select value={value} onChange={event => onChange(event.target.value)}>
      <option value="">بدون قلمرو</option>
      {territories.map(territory => <option key={territory.id} value={territory.id}>{territory.name}</option>)}
    </Select>
  );
}

function VisitorSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(result => result.data), staleTime: 60_000 });
  return (
    <Select value={value} onChange={event => onChange(event.target.value)}>
      <option value="">بدون ویزیتور</option>
      {visitors.map(visitor => <option key={visitor.id} value={visitor.id}>{visitor.name}</option>)}
    </Select>
  );
}
