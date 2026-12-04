"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Route as RouteIcon, Plus, PlayCircle, CheckCircle2, XCircle, MapPinned } from "lucide-react";
import { api } from "@/infrastructure/api/client";
import { DataTable, SortableHeader } from "@/components/DataTable";
import { Button, Card, CardHeader, Badge, Select, DemoBadge, useToast } from "@/components/ui";
import { formatJalali, toFaDigits } from "@/lib/format";
import { ROUTE_STATUS_LABELS, type SalesRoute, type User } from "@/lib/types";

export default function RoutesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [visitorId, setVisitorId] = useState("");
  const [status, setStatus] = useState("");

  const { data: routes = [], isLoading } = useQuery({ queryKey: ["routes-all"], queryFn: () => api.get<SalesRoute[]>("/routes", { per_page: 50 }).then(r => r.data) });
  const { data: visitors = [] } = useQuery({ queryKey: ["visitors-lite"], queryFn: () => api.get<User[]>("/visitors", { per_page: 50 }).then(r => r.data) });
  const visitorName = useMemo(() => new Map(visitors.map(v => [v.id, v.name])), [visitors]);

  const filtered = useMemo(() => routes.filter(r => (!visitorId || r.visitorId === visitorId) && (!status || r.status === status)), [routes, visitorId, status]);

  const patchMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/routes/${id}`, { status }),
    onSuccess: () => { toast("وضعیت مسیر بروزرسانی شد", "success"); qc.invalidateQueries({ queryKey: ["routes-all"] }); },
    onError: () => toast("خطا در بروزرسانی مسیر", "error"),
  });

  const totalKm = filtered.reduce((s, r) => s + r.distanceKm, 0);

  const columns: ColumnDef<SalesRoute>[] = useMemo(() => [
    { accessorKey: "name", header: ({ column }) => <SortableHeader label="نام مسیر" column={column} />,
      cell: ({ row }) => <Link href={`/routes/${row.original.id}`} className="text-[11px] font-bold text-brand-700 hover:underline">{row.original.name}</Link> },
    { id: "visitor", header: "ویزیتور", cell: ({ row }) => <Link href={`/visitors/${row.original.visitorId}`} className="text-[11px] text-slate-600 hover:text-brand-700">{visitorName.get(row.original.visitorId)}</Link> },
    { accessorKey: "date", header: ({ column }) => <SortableHeader label="تاریخ" column={column} />, cell: ({ row }) => <span className="font-num text-[11px] text-slate-500">{formatJalali(row.original.date)}</span> },
    { id: "stops", header: "مقاصد", cell: ({ row }) => <span className="flex items-center gap-1 font-num text-[11px] text-slate-600"><MapPinned size={11} className="text-brand-600" />{toFaDigits(row.original.stops.length)}</span> },
    { accessorKey: "distanceKm", header: ({ column }) => <SortableHeader label="مسافت" column={column} />, cell: ({ row }) => <span className="font-num text-[11px] text-slate-600">{row.original.distanceKm > 0 ? `${toFaDigits(row.original.distanceKm)} km` : "محاسبه نشده"}</span> },
    { id: "routingSource", header: "محاسبه", cell: ({ row }) => <Badge tone={row.original.simulated ? "amber" : "green"}>{row.original.simulated ? "تقریبی" : "OSRM"}</Badge> },
    { accessorKey: "durationMin", header: ({ column }) => <SortableHeader label="زمان تقریبی" column={column} />, cell: ({ row }) => <span className="font-num text-[11px] text-slate-600">{row.original.durationMin > 0 ? `${toFaDigits(row.original.durationMin)} دقیقه` : "محاسبه نشده"}</span> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => <Badge tone={row.original.status === "completed" ? "green" : row.original.status === "in_progress" ? "sky" : row.original.status === "cancelled" ? "rose" : "amber"}>{ROUTE_STATUS_LABELS[row.original.status]}</Badge> },
    { id: "actions", header: "اقدام", cell: ({ row }) => {
      const s = row.original.status;
      if (s === "assigned" || s === "planned") return <Button size="sm" variant="secondary" onClick={() => patchMutation.mutate({ id: row.original.id, status: "in_progress" })}><PlayCircle size={12} />شروع</Button>;
      if (s === "in_progress") return <Button size="sm" variant="success" onClick={() => patchMutation.mutate({ id: row.original.id, status: "completed" })}><CheckCircle2 size={12} />تکمیل</Button>;
      return <span className="text-[10px] text-slate-300">—</span>;
    } },
  ], [visitorName, patchMutation]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><RouteIcon size={20} className="text-brand-700" />برنامه‌ریزی مسیر</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">{toFaDigits(filtered.length)} مسیر · مجموع مسافت: <b className="font-num">{toFaDigits(Math.round(totalKm))} km</b> · <DemoBadge className="mr-1" /></p>
        </div>
        <Link href="/routes/new"><Button><Plus size={15} />مسیر جدید + بهینه‌سازی</Button></Link>
      </div>

      <Card>
        <CardHeader title="مسیرهای تخصیص‌یافته" subtitle="شروع و تکمیل مسیر توسط مدیر" icon={RouteIcon} />
        <DataTable
          data={filtered} columns={columns} isLoading={isLoading}
          emptyTitle="مسیری یافت نشد" emptyHint="فیلترها را تغییر دهید یا مسیر جدید بسازید."
          toolbar={
            <>
              <Select value={visitorId} onChange={e => setVisitorId(e.target.value)} className="w-44" aria-label="ویزیتور">
                <option value="">همه ویزیتورها</option>
                {visitors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <Select value={status} onChange={e => setStatus(e.target.value)} className="w-40" aria-label="وضعیت">
                <option value="">همه وضعیت‌ها</option>
                {Object.entries(ROUTE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </>
          }
        />
      </Card>
    </div>
  );
}
