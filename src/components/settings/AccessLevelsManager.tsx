"use client";
// ─── سطح دسترسی‌ها (Access Levels manager) ───
// Three tabs: role baselines (سرپرست/ویزیتور), per-person overrides, and a live
// "what this person actually sees" preview. Every change is validated server-side.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight, BadgeCheck, Check, Eye, Loader2, RotateCcw, Save, Search, ShieldCheck, SlidersHorizontal,
  Sparkles, Undo2, UserRound, Users, AlertTriangle, Info, Copy,
} from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { Button, Badge, Input, Avatar, useToast, Modal } from "@/components/ui";
import { cn, toFaDigits, timeAgoFa } from "@/lib/format";
import { ROLE_LABELS, type Role } from "@/lib/types";
import {
  ACCESS_FEATURE_KEYS, ACCESS_LEVEL_META, ACCESS_MODULES, ACCESS_PRESETS, describeLevels, presetLevels,
  diffLevels, effectiveLevels, overrideCount, roleBaseline,
  type AccessControlState, type AccessLevel, type AccessLevels, type AccessModule, type AccessSubjectRole,
} from "@/lib/access-control";
import { LevelMatrix, LevelLegend } from "@/components/access/LevelMatrix";
import { useAuth } from "@/lib/store/auth";

interface PersonRow {
  id: string; name: string; role: AccessSubjectRole; title: string; phone: string;
  initials: string; avatarColor: string; supervisorId: string | null; supervisorName: string | null;
  overrideCount: number; status: string;
}
interface AccessPayload {
  scope: "full"; canManage: boolean; state: AccessControlState; people: PersonRow[]; self: AccessLevels;
  modules: AccessModule[]; featureKeys: string[]; actor: { id: string; name: string };
}

const ROLE_TABS: Array<{ role: AccessSubjectRole; label: string; hint: string }> = [
  { role: "sales_supervisor", label: "سرپرست فروش", hint: "تیم تحت پوشش، تأیید سفارش، مشتریان تیم" },
  { role: "visitor", label: "ویزیتور", hint: "مسیر روز، ویزیت، سفارش و وظایف" },
];

type Tab = "roles" | "people" | "preview";

export function AccessLevelsManager() {
  const toast = useToast();
  const qc = useQueryClient();
  const me = useAuth(s => s.user);
  const [tab, setTab] = useState<Tab>("roles");
  const [roleTab, setRoleTab] = useState<AccessSubjectRole>("sales_supervisor");
  const [roleDraft, setRoleDraft] = useState<{ role: AccessSubjectRole; levels: AccessLevels } | null>(null);
  const [search, setSearch] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [personSearch, setPersonSearch] = useState("");
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [personDraft, setPersonDraft] = useState<{ userId: string; rev: string; levels: AccessLevels } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [roleSwitch, setRoleSwitch] = useState<{ person: PersonRow; to: AccessSubjectRole } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["access-levels", "admin"],
    queryFn: () => api.get<AccessPayload & { self: AccessLevels }>("/access-levels").then(r => r.data),
    staleTime: 15_000,
  });

  const baseline = useMemo(() => (data ? roleBaseline(roleTab, data.state) : {}), [data, roleTab]);
  const person = useMemo(() => data?.people.find(p => p.id === selectedPerson) ?? null, [data, selectedPerson]);
  const personBaseline = useMemo(
    () => (data && person ? effectiveLevels(person.role, person.id, data.state) : {}),
    [data, person],
  );

  // Drafts are keyed by target + server revision, so switching targets or saving never
  // needs a state-syncing effect (no cascading renders).
  const rev = data?.state.updatedAt ?? "seed";

  const saveRole = useMutation({
    mutationFn: (levels: AccessLevels) => api.patch("/access-levels", { scope: "role", role: roleTab, levels, version: data?.state.updatedAt ?? "seed" }),
    onSuccess: () => {
      toast("پیش‌فرض دسترسی نقش ذخیره شد", "success");
      setDraft(null); setConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ["access-levels"] });
      window.dispatchEvent(new Event("demo:data-changed"));
    },
    onError: (e: Error) => toast(e.message || "ذخیره ناموفق بود", "error"),
  });

  const savePerson = useMutation({
    mutationFn: ({ userId, levels }: { userId: string; levels: AccessLevels }) => api.post("/access-levels", { scope: "user", userId, action: "set", levels }),
    onSuccess: () => {
      toast("دسترسی اختصاصی کاربر ذخیره شد", "success");
      qc.invalidateQueries({ queryKey: ["access-levels"] });
      window.dispatchEvent(new Event("demo:data-changed"));
    },
    onError: (e: Error) => toast(e.message || "ذخیره ناموفق بود", "error"),
  });

  const resetPerson = useMutation({
    mutationFn: (userId: string) => api.post("/access-levels", { scope: "user", userId, action: "reset" }),
    onSuccess: () => {
      toast("دسترسی کاربر به پیش‌فرض نقش بازگشت", "success");
      setPersonDraft(null);
      qc.invalidateQueries({ queryKey: ["access-levels"] });
    },
    onError: (e: Error) => toast(e.message || "عملیات ناموفق بود", "error"),
  });

  const switchRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: AccessSubjectRole }) => api.post("/access-levels", { scope: "user", userId, action: "role", role }),
    onSuccess: () => {
      toast("نقش کاربر تغییر کرد", "success");
      setRoleSwitch(null); setPersonDraft(null);
      qc.invalidateQueries({ queryKey: ["access-levels"] });
    },
    onError: (e: Error) => toast(e.message || "تغییر نقش ناموفق بود", "error"),
  });

  if (isLoading) {
    return <div className="grid min-h-40 place-items-center text-[11px] text-slate-400"><Loader2 size={16} className="animate-spin" /></div>;
  }
  if (isError || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-[11px] text-rose-700">
        بارگذاری سطح دسترسی‌ها ناموفق بود.
        <Button size="sm" variant="secondary" className="mr-2" onClick={() => refetch()}>تلاش دوباره</Button>
      </div>
    );
  }
  if (!data.canManage) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[11px] leading-6 text-amber-900">
        <b className="flex items-center gap-1.5"><ShieldCheck size={13} />فقط مدیر عامل می‌تواند سطح دسترسی‌ها را تغییر دهد.</b>
        <p className="mt-1">شما سطح دسترسی خود را از بخش «پیش‌نمایش دسترسی من» در تنظیمات می‌بینید؛ تغییر آن بر عهدهٔ مدیر سامانه است.</p>
      </div>
    );
  }

  const currentRoleLevels = roleDraft && roleDraft.role === roleTab ? roleDraft.levels : baseline;
  const setDraft = (levels: AccessLevels | null) => setRoleDraft(levels ? { role: roleTab, levels } : null);
  const changedRoleKeys = new Set(diffLevels(baseline, currentRoleLevels).map(d => d.key));
  const currentPersonLevels = personDraft && personDraft.userId === selectedPerson && personDraft.rev === rev ? personDraft.levels : personBaseline;
  const personDirty = !!person && ACCESS_FEATURE_KEYS.some(k => (currentPersonLevels[k] ?? "none") !== (personBaseline[k] ?? "none"));
  const updatePersonDraft = (next: AccessLevels) => setPersonDraft({ userId: person!.id, rev, levels: next });

  const bulk = (levels: AccessLevels, module: AccessModule | null, level: AccessLevel, apply: (next: AccessLevels) => void) => {
    const next = { ...levels };
    const keys = module ? module.features.map(f => f.key) : ACCESS_FEATURE_KEYS;
    keys.forEach(k => { next[k] = level; });
    apply(next);
  };

  const people = data.people.filter(p => {
    if (!personSearch.trim()) return true;
    const q = personSearch.trim();
    return p.name.includes(q) || p.phone.includes(q) || (p.supervisorName ?? "").includes(q);
  });

  const roleSummary = describeLevels(currentRoleLevels);
  const personSummary = describeLevels(currentPersonLevels);

  return (
    <div className="space-y-3">
      {/* Header + freshness */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-brand-700 shadow-sm"><SlidersHorizontal size={15} /></span>
          <div className="min-w-0">
            <p className="text-[11.5px] font-extrabold text-slate-800">کنترل دسترسی سه‌سطحی — اعمال هم‌زمان در منو، صفحه‌ها و API</p>
            <p className="mt-0.5 truncate text-[9.5px] text-slate-500">
              {data.state.updatedAt
                ? <>آخرین تغییر: {data.state.updatedBy ?? "مدیر سامانه"} · {timeAgoFa(data.state.updatedAt)}</>
                : "هنوز تغییری ثبت نشده — پیش‌فرض‌های کارخانه فعال است"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone="green">{toFaDigits(roleSummary.edit)} ویرایش</Badge>
          <Badge tone="sky">{toFaDigits(roleSummary.view)} نمایش</Badge>
          <Badge tone="rose">{toFaDigits(roleSummary.hidden)} بدون دسترسی</Badge>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {([
          { key: "roles", label: "پیش‌فرض نقش‌ها", icon: Users },
          { key: "people", label: "دسترسی هر کاربر", icon: UserRound },
          { key: "preview", label: "پیش‌نمایش دسترسی من", icon: Eye },
        ] as Array<{ key: Tab; label: string; icon: typeof Users }>).map(item => (
          <button key={item.key} onClick={() => setTab(item.key)}
            className={cn("inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-extrabold transition-colors sm:flex-none",
              tab === item.key ? "bg-brand-700 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50")}>
            <item.icon size={13} />{item.label}
          </button>
        ))}
      </div>

      {tab === "roles" && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLE_TABS.map(item => {
              const levels = roleTab === item.role ? currentRoleLevels : roleBaseline(item.role, data.state);
              const summary = describeLevels(levels);
              const active = roleTab === item.role;
              return (
                <button key={item.role} onClick={() => setRoleTab(item.role)}
                  className={cn("rounded-xl2 border p-3 text-right transition-all", active ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-100" : "border-slate-200 bg-white hover:border-brand-200")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-800">
                      <span className={cn("grid h-6 w-6 place-items-center rounded-md", active ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-500")}><Users size={12} /></span>
                      {item.label} <span className="text-[9px] font-bold text-slate-400">({ROLE_LABELS[item.role as Role]})</span>
                    </span>
                    {active && <Badge tone="green">در حال ویرایش</Badge>}
                  </div>
                  <p className="mt-1 text-[9.5px] text-slate-500">{item.hint}</p>
                  <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <span className="bg-emerald-500" style={{ width: `${(summary.edit / summary.total) * 100}%` }} />
                    <span className="bg-sky-400" style={{ width: `${(summary.view / summary.total) * 100}%` }} />
                    <span className="bg-rose-300" style={{ width: `${(summary.hidden / summary.total) * 100}%` }} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[9px] font-bold text-slate-500">
                    <span>ویرایش {toFaDigits(summary.edit)} · نمایش {toFaDigits(summary.view)} · بدون {toFaDigits(summary.hidden)}</span>
                    <span className="text-slate-400">از {toFaDigits(summary.total)} قابلیت</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-2">
            <p className="mb-1.5 flex items-center gap-1 text-[10px] font-extrabold text-brand-800"><Sparkles size={11} />قالب‌های آماده — یک کلیک برای پیکربندی سریع، سپس می‌توانید تک‌تک قابلیت‌ها را تغییر دهید</p>
            <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
              {ACCESS_PRESETS.map(preset => (
                <button key={preset.key} type="button"
                  onClick={() => { setDraft(presetLevels(roleTab, preset.key)); setOnlyChanged(false); }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right transition-colors hover:border-brand-300 hover:bg-white">
                  <span className="block text-[10.5px] font-extrabold text-slate-700">{preset.label}</span>
                  <span className="mt-0.5 block text-[9px] leading-4 text-slate-400">{preset.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="جست‌وجوی قابلیت (مثلاً سفارش، مشتری، حضور)…" className="h-9 pr-8 text-[11px]" />
            </div>
            <Button size="sm" variant={onlyChanged ? "primary" : "secondary"} onClick={() => setOnlyChanged(v => !v)}>
              <Sparkles size={13} />فقط تغییرات ({toFaDigits(changedRoleKeys.size)})
            </Button>
            <Button size="sm" variant="secondary" onClick={() => bulk(currentRoleLevels, null, "none", setDraft)}>
              <RotateCcw size={13} />همه بدون دسترسی
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDraft({ ...roleBaseline(roleTab, data.state) })}>
              <Undo2 size={13} />بازگردانی
            </Button>
          </div>

          <LevelLegend />

          <LevelMatrix
            levels={currentRoleLevels}
            baseline={baseline}
            disabled={false}
            search={search}
            showOnlyChanged={onlyChanged}
            changedKeys={changedRoleKeys}
            onChange={(feature, level) => setDraft({ ...currentRoleLevels, [feature]: level })}
            onBulk={(module, level) => bulk(currentRoleLevels, module, level, next => setDraft(next))}
          />

          {changedRoleKeys.size > 0 && (
            <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-white/95 p-2.5 shadow-pop backdrop-blur">
              <span className="text-[11px] font-extrabold text-slate-700">{toFaDigits(changedRoleKeys.size)} تغییر ذخیره‌نشده برای «{ROLE_LABELS[roleTab]}»</span>
              <div className="flex-1" />
              <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>انصراف</Button>
              <Button size="sm" variant="secondary" onClick={() => setConfirmOpen(true)}><Eye size={13} />بازبینی تغییرات</Button>
              <Button size="sm" onClick={() => saveRole.mutate(currentRoleLevels)} disabled={saveRole.isPending}>
                {saveRole.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}ذخیره پیش‌فرض نقش
              </Button>
            </div>
          )}

          <div className="rounded-xl border border-sky-100 bg-sky-50/70 p-3 text-[10px] leading-6 text-sky-900">
            <p className="flex items-center gap-1 font-extrabold"><Info size={12} />پیش‌فرض نقش، پایهٔ دسترسی همهٔ اعضای آن نقش است.</p>
            <p className="mt-1">برای یک نفر خاص (مثلاً ویزیتور تازه‌کار) از تب «دسترسی هر کاربر» استفاده کنید؛ بازنویسی اختصاصی همیشه بر پیش‌فرض نقش اولویت دارد. تغییر این پیش‌فرض بلافاصله روی همهٔ اعضا اعمال می‌شود و در تاریخچهٔ فعالیت ثبت می‌گردد.</p>
          </div>
        </div>
      )}

      {tab === "people" && (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          <div className="rounded-xl2 border border-slate-200 bg-white p-2">
            <div className="relative mb-2">
              <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={personSearch} onChange={e => setPersonSearch(e.target.value)} placeholder="نام، شماره یا سرپرست…" className="h-9 pr-8 text-[11px]" />
            </div>
            <div className="max-h-[32rem] space-y-1 overflow-y-auto">
              {(["sales_supervisor", "visitor"] as AccessSubjectRole[]).map(role => {
                const rows = people.filter(p => p.role === role);
                if (!rows.length) return null;
                return (
                  <div key={role} className="mb-1">
                    <div className="px-1.5 py-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-400">{ROLE_LABELS[role]} ({toFaDigits(rows.length)})</div>
                    {rows.map(p => (
                      <button key={p.id} onClick={() => setSelectedPerson(p.id)}
                        className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-right transition-colors",
                          selectedPerson === p.id ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-slate-50")}>
                        <Avatar name={p.name} initials={p.initials} color={p.avatarColor} size={26} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-bold text-slate-700">{p.name}</span>
                          <span className="block truncate text-[9px] text-slate-400">{p.supervisorName ? `سرپرست: ${p.supervisorName}` : p.title}</span>
                        </span>
                        {p.overrideCount > 0
                          ? <Badge tone="violet">{toFaDigits(p.overrideCount)} اختصاصی</Badge>
                          : <Badge tone="slate">پیش‌فرض</Badge>}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            {!person && (
              <div className="grid min-h-52 place-items-center rounded-xl2 border border-dashed border-slate-200 bg-white p-6 text-center">
                <div>
                  <UserRound size={22} className="mx-auto text-slate-300" />
                  <p className="mt-2 text-[11px] font-bold text-slate-500">یک کاربر را از فهرست انتخاب کنید</p>
                  <p className="mt-1 text-[9.5px] text-slate-400">دسترسی اختصاصی، روی پیش‌فرض نقش سوار می‌شود و بقیهٔ نقش دست‌نخورده می‌ماند.</p>
                </div>
              </div>
            )}
            {person && (
              <>
                <div className="flex flex-wrap items-center gap-2 rounded-xl2 border border-slate-200 bg-white p-3">
                  <Avatar name={person.name} initials={person.initials} color={person.avatarColor} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-extrabold text-slate-800">{person.name}</span>
                      <Badge tone={person.role === "visitor" ? "sky" : "green"}>{ROLE_LABELS[person.role]}</Badge>
                      <span className="font-num text-[9.5px] text-slate-400" dir="ltr">{person.phone}</span>
                    </div>
                    <p className="mt-0.5 text-[9.5px] text-slate-500">
                      {person.supervisorName ? `سرپرست: ${person.supervisorName}` : "بدون سرپرست"} · {toFaDigits(overrideCount(person.role, person.id, data.state))} بازنویسی اختصاصی
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setRoleSwitch({ person, to: person.role === "visitor" ? "sales_supervisor" : "visitor" })}>
                      <Copy size={12} />تغییر نقش
                    </Button>
                    <Button size="sm" variant="secondary" disabled={overrideCount(person.role, person.id, data.state) === 0 || resetPerson.isPending}
                      onClick={() => resetPerson.mutate(person.id)}>
                      <RotateCcw size={12} />بازگردانی به نقش
                    </Button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-[9.5px] leading-5 text-slate-500">
                  دامنهٔ دادهٔ این کاربر همان چیزی است که در «پروندهٔ ویزیتور» تعیین شده (تیم سرپرست، قلمرو و دسترسی برنامه‌ریزی مشتری). این جدول فقط مشخص می‌کند چه بخش‌هایی از سامانه برای او <b>پیدا</b> باشد و کدام‌ها قابل <b>تغییر</b>؛ محدودهٔ رکوردها را تغییر نمی‌دهد.
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="جست‌وجوی قابلیت…" className="h-9 pr-8 text-[11px]" />
                  </div>
                  <Badge tone="green">ویرایش {toFaDigits(personSummary.edit)}</Badge>
                  <Badge tone="sky">نمایش {toFaDigits(personSummary.view)}</Badge>
                  <Badge tone="rose">بدون {toFaDigits(personSummary.hidden)}</Badge>
                </div>

                <LevelLegend />
                <LevelMatrix
                  levels={currentPersonLevels}
                  baseline={roleBaseline(person.role, data.state)}
                  search={search}
                  showOnlyChanged={false}
                  changedKeys={new Set(ACCESS_FEATURE_KEYS.filter(k => (currentPersonLevels[k] ?? "none") !== (roleBaseline(person.role, data.state)[k] ?? "none")))}
                  onChange={(feature, level) => updatePersonDraft({ ...currentPersonLevels, [feature]: level })}
                  onBulk={(module, level) => bulk(currentPersonLevels, module, level, updatePersonDraft)}
                />

                {personDirty && (
                  <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-white/95 p-2.5 shadow-pop backdrop-blur">
                    <span className="text-[11px] font-extrabold text-slate-700">تغییرات ذخیره‌نشده برای «{person.name}»</span>
                    <span className="text-[9.5px] text-slate-400">موارد متفاوت از پیش‌فرض نقش با برچسب «تغییر یافته» مشخص شده‌اند</span>
                    <div className="flex-1" />
                    <Button size="sm" variant="ghost" onClick={() => setPersonDraft(null)}>انصراف</Button>
                    <Button size="sm" onClick={() => savePerson.mutate({ userId: person.id, levels: currentPersonLevels })} disabled={savePerson.isPending}>
                      {savePerson.isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}ذخیره دسترسی کاربر
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {tab === "preview" && me && (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[10.5px] leading-6 text-emerald-900">
            <p className="flex items-center gap-1.5 font-extrabold"><BadgeCheck size={13} />این همان چیزی است که «{me.name}» ({ROLE_LABELS[me.role]}) همین حالا می‌بیند.</p>
            <p className="mt-1">پیش‌نمایش از همان موتور سرور خوانده می‌شود؛ اگر بخشی «بدون دسترسی» باشد، در منو پنهان می‌شود، آدرس مستقیم آن مسدود است و درخواست‌های API آن ۴۰۳ برمی‌گردانند.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ACCESS_MODULES.map(module => {
              const rows = module.features.map(f => ({ ...f, level: data.self?.[f.key] ?? "none" }));
              const open = rows.filter(r => r.level !== "none");
              return (
                <div key={module.key} className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-slate-700">{module.label}</span>
                    <span className="text-[9px] font-bold text-slate-400">{toFaDigits(open.length)}/{toFaDigits(module.features.length)}</span>
                  </div>
                  <ul className="space-y-1">
                    {rows.map(r => (
                      <li key={r.key} className="flex items-center justify-between gap-1 text-[10px]">
                        <span className={cn("truncate", r.level === "none" ? "text-slate-300 line-through" : "text-slate-600")}>{r.label}</span>
                        <span className={cn("shrink-0 rounded px-1 py-0.5 text-[8.5px] font-extrabold",
                          r.level === "edit" ? "bg-emerald-50 text-emerald-700" : r.level === "view" ? "bg-sky-50 text-sky-700" : "bg-rose-50 text-rose-600")}>
                          {ACCESS_LEVEL_META[r.level].short}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Review before saving a role baseline */}
      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="بازبینی تغییرات پیش‌فرض نقش" size="lg">
        <p className="text-[11px] leading-6 text-slate-600">
          تغییرات زیر برای <b>{ROLE_LABELS[roleTab]}</b> اعمال می‌شود و بلافاصله روی همهٔ اعضای این نقش (به‌جز موارد دارای بازنویسی اختصاصی) اثر می‌گذارد.
        </p>
        <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/60 p-2">
          {diffLevels(baseline, currentRoleLevels).map(d => (
            <li key={d.key} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1.5 text-[10.5px]">
              <span className="font-bold text-slate-700">{d.label}</span>
              <span className="flex items-center gap-1.5">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">{ACCESS_LEVEL_META[d.from].short}</span>
                <ArrowRight size={11} className="rotate-180 text-slate-300" />
                <span className={cn("rounded px-1.5 py-0.5 text-[9px] font-extrabold",
                  d.to === "edit" ? "bg-emerald-50 text-emerald-700" : d.to === "view" ? "bg-sky-50 text-sky-700" : "bg-rose-50 text-rose-700")}>
                  {ACCESS_LEVEL_META[d.to].short}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {diffLevels(baseline, currentRoleLevels).some(d => d.to === "none") && (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] text-amber-900">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />مواردی به «بدون دسترسی» تغییر می‌کنند؛ اعضای نقش دیگر به آن بخش‌ها دسترسی نخواهند داشت.
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setConfirmOpen(false)}>بستن</Button>
          <Button size="sm" onClick={() => saveRole.mutate(currentRoleLevels)} disabled={saveRole.isPending}>
            {saveRole.isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}تأیید و ذخیره
          </Button>
        </div>
      </Modal>

      {/* Role switch confirmation */}
      <Modal open={!!roleSwitch} onClose={() => setRoleSwitch(null)} title="تغییر نقش کاربر">
        {roleSwitch && (
          <>
            <p className="text-[11px] leading-6 text-slate-600">
              نقش «{roleSwitch.person.name}» از <b>{ROLE_LABELS[roleSwitch.person.role]}</b> به <b>{ROLE_LABELS[roleSwitch.to]}</b> تغییر می‌کند.
            </p>
            <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] text-amber-900">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              تمام بازنویسی‌های دسترسی اختصاصی این کاربر پاک می‌شود و پیش‌فرض نقش جدید اعمال خواهد شد.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRoleSwitch(null)}>انصراف</Button>
              <Button size="sm" onClick={() => switchRole.mutate({ userId: roleSwitch.person.id, role: roleSwitch.to })} disabled={switchRole.isPending}>
                {switchRole.isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}تغییر نقش
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
