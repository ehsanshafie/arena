"use client";
// Generic RTL data table built on TanStack Table: sorting, pagination, empty & loading states.
import {
  useReactTable, getCoreRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState,
} from "@tanstack/react-table";
import { useState } from "react";
import { ArrowUpDown, ArrowUp, ArrowDown, ChevronRight, ChevronLeft, Inbox } from "lucide-react";
import { cn, toFaDigits } from "@/lib/format";
import { Spinner, EmptyState } from "./ui";

export function DataTable<T>({ data, columns, isLoading, emptyTitle, emptyHint, pageSize = 12, toolbar }: {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  isLoading?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
  pageSize?: number;
  toolbar?: React.ReactNode;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data, columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  });

  if (isLoading) return <div className="p-2"><Spinner label="در حال دریافت اطلاعات..." /></div>;

  return (
    <div className="flex flex-col">
      {toolbar && <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">{toolbar}</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-right text-[12px]">
          <thead>
            {table.getHeaderGroups().map(hg => (
              <tr key={hg.id} className="border-b border-slate-200 bg-slate-50/80">
                {hg.headers.map(h => (
                  <th key={h.id} className="px-3 py-2.5 text-[11px] font-extrabold text-slate-500 whitespace-nowrap">
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr><td colSpan={columns.length}><EmptyState title={emptyTitle ?? "موردی یافت نشد"} description={emptyHint} icon={Inbox} /></td></tr>
            ) : table.getRowModel().rows.map(row => (
              <tr key={row.id} className="border-b border-slate-100 transition-colors hover:bg-brand-50/40">
                {row.getVisibleCells().map(cell => (
                  <td key={cell.id} className="px-3 py-2 align-middle text-slate-700">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 px-4 py-2 text-[11px] text-slate-500">
        <span className="font-num">نمایش {toFaDigits(table.getRowModel().rows.length)} از {toFaDigits(data.length)} رکورد</span>
        <div className="flex items-center gap-1">
          <button onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="صفحه قبل"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-50 disabled:opacity-30"><ChevronRight size={14} /></button>
          <span className="px-2 font-num">صفحه {toFaDigits(table.getState().pagination.pageIndex + 1)} از {toFaDigits(table.getPageCount() || 1)}</span>
          <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label="صفحه بعد"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-50 disabled:opacity-30"><ChevronLeft size={14} /></button>
        </div>
      </div>
    </div>
  );
}

/** Sortable header cell helper */
export function SortableHeader({ label, column }: { label: string; column: { getIsSorted: () => false | "asc" | "desc"; toggleSorting: (desc?: boolean) => void } }) {
  const sorted = column.getIsSorted();
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button className="inline-flex items-center gap-1 hover:text-slate-700" onClick={() => column.toggleSorting(sorted === "asc")}>
      {label}<Icon size={12} className={cn(sorted ? "text-brand-600" : "text-slate-300")} />
    </button>
  );
}
