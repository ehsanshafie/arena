"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarCheck2, UserCheck, Clock3, MapPin, Coffee, FileDown } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Card, CardHeader, Badge, Select, Input, DemoBadge, useToast } from "@/components/ui";
import { formatJalali, formatTime, toFaDigits } from "@/lib/format";
import { ATTENDANCE_STATUS_LABELS, type Attendance, type User } from "@/lib/types";

export default function AttendancePage() {
  const toast = useToast();
  const [date, setDate] = useState("");
  const [visitorId, setVisitorId] = useState("");
  const [status, setStatus] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["attendance-all"],
    queryFn: () => api.get<{ items: Attendance[]; summary: { totalRecords: number; todayPresent: number; todayLate: number; gpsVerifiedToday: number } }>("/attendance", { per_page: 100 }).then(r => r.data),
  });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const visitorName = useMemo(() => new Map(visitors.map(v => [v.id, v.name])), [visitors]);
  const records = data?.items ?? [];

  const filtered = useMemo(() => records.filter(a => {
    if (date && a.date !== date) return false;
    if (visitorId && a.visitorId !== visitorId) return false;
    if (status && a.status !== status) return false;
    return true;
  }), [records, date, visitorId, status]);

  const hoursOf = (a: Attendance) => a.checkIn && a.checkOut
    ? Math.max(0, (new Date(a.checkOut).getTime() - new Date(a.checkIn).getTime() - a.breakMinutes * 60000) / 3600000) : null;

  const totalHours = filtered.reduce((s, a) => s + (hoursOf(a) ?? 0), 0);

  const columns: ColumnDef<Attendance>[] = useMemo(() => [
    { id: "visitor", header: "ویزیتور", cell: ({ row }) => <span className="text-[11px] font-bold text-slate-700">{visitorName.get(row.original.visitorId)}</span> },
    { accessorKey: "date", header: ({ column }) => <SortableHeader label="تاریخ" column={column} />, cell: ({ row }) => <span className="font-num text-[11px] text-slate-600">{formatJalali(row.original.date)}</span> },
    { id: "in", header: "ورود", cell: ({ row }) => <span className="font-num text-[11px] text-emerald-700">{formatTime(row.original.checkIn)}</span> },
    { id: "out", header: "خروج", cell: ({ row }) => <span className="font-num text-[11px] text-rose-600">{formatTime(row.original.checkOut)}</span> },
    { id: "hours", header: "ساعات کاری", cell: ({ row }) => { const h = hoursOf(row.original); return <span className="font-num text-[11px] text-slate-700">{h != null ? `${toFaDigits(h.toFixed(1))} h` : "در حال کار"}</span>; } },
    { accessorKey: "breakMinutes", header: "استراحت", cell: ({ row }) => <span className="flex items-center gap-1 font-num text-[10px] text-slate-500"><Coffee size={10} />{toFaDigits(row.original.breakMinutes)}′</span> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => <Badge tone={row.original.status === "late" ? "amber" : row.original.status === "absent" ? "rose" : "green"}>{ATTENDANCE_STATUS_LABELS[row.original.status]}</Badge> },
    { accessorKey: "gpsVerified", header: "GPS", cell: ({ row }) => row.original.gpsVerified ? <Badge tone="sky">تأیید</Badge> : <Badge tone="slate">ثبت‌نشده</Badge> },
  ], [visitorName]);

  const exportCsv = () => {
    const header = "ویزیتور,تاریخ,ورود,خروج,ساعات کاری,وضعیت,GPS";
    const rows = filtered.map(a => [visitorName.get(a.visitorId), formatJalali(a.date), formatTime(a.checkIn), formatTime(a.checkOut), hoursOf(a)?.toFixed(1) ?? "", ATTENDANCE_STATUS_LABELS[a.status], a.gpsVerified ? "بله" : "خیر"].join(","));
    const csv = "﻿" + [header, ...rows].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "cheraghestan-attendance.csv"; a.click(); URL.revokeObjectURL(url);
    toast("فایل CSV دانلود شد", "success");
  };

  const s = data?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><CalendarCheck2 size={20} className="text-brand-700" />حضور و غیاب میدانی</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">ثبت ورود/خروج با تأیید موقعیت GPS · <DemoBadge className="mr-1" /> دادهٔ شبیه‌سازی‌شده از دستگاه واقعی نیست</p>
        </div>
        <button onClick={exportCsv} className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-bold text-slate-600 shadow-sm hover:bg-slate-50"><FileDown size={15} />خروجی CSV</button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "حاضر امروز", value: s?.todayPresent ?? 0, icon: UserCheck, cls: "text-emerald-600 bg-emerald-50" },
          { label: "تأخیر امروز", value: s?.todayLate ?? 0, icon: Clock3, cls: "text-amber-600 bg-amber-50" },
          { label: "تأیید GPS امروز", value: s?.gpsVerifiedToday ?? 0, icon: MapPin, cls: "text-sky-600 bg-sky-50" },
          { label: "مجموع ساعات (فیلتر)", value: `${toFaDigits(totalHours.toFixed(1))} h`, icon: CalendarCheck2, cls: "text-brand-700 bg-brand-50" },
        ].map(x => (
          <Card key={x.label} className="flex items-center gap-3 p-3">
            <div className={`grid h-10 w-10 place-items-center rounded-xl ${x.cls}`}><x.icon size={18} /></div>
            <div><div className="text-lg font-extrabold text-slate-800 font-num">{typeof x.value === "number" ? toFaDigits(x.value) : x.value}</div><div className="text-[10px] font-semibold text-slate-500">{x.label}</div></div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="سوابق تردد" subtitle="مرتب‌سازی و فیلتر پیشرفته" icon={CalendarCheck2} />
        <DataTable
          data={filtered} columns={columns} isLoading={isLoading}
          emptyTitle="رکوردی یافت نشد" emptyHint="فیلتر تاریخ یا ویزیتور را تغییر دهید."
          toolbar={
            <>
              <Input type="date" dir="ltr" value={date} onChange={e => setDate(e.target.value)} className="w-40 text-left font-num" aria-label="فیلتر تاریخ" />
              <Select value={visitorId} onChange={e => setVisitorId(e.target.value)} className="w-44" aria-label="ویزیتور">
                <option value="">همه ویزیتورها</option>
                {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <Select value={status} onChange={e => setStatus(e.target.value)} className="w-36" aria-label="وضعیت">
                <option value="">همه وضعیت‌ها</option>
                {Object.entries(ATTENDANCE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </>
          }
        />
      </Card>
    </div>
  );
}
