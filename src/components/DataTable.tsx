"use client";
// Generic RTL data table built on TanStack Table: sorting, pagination, empty & loading states.
import {
  useReactTable, getCoreRowModel, getSortedRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type Header, type SortingState,
} from "@tanstack/react-table";
import { Children, isValidElement, useState, type ReactNode } from "react";
import { ArrowUpDown, ArrowUp, ArrowDown, ChevronRight, ChevronLeft, Inbox } from "lucide-react";
import { cn, toFaDigits } from "@/lib/format";
import { Spinner, EmptyState } from "./ui";

function mobileHeaderLabel(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node).trim();
  if (!isValidElement(node)) return "";
  const props = node.props as { label?: unknown; children?: ReactNode };
  if (typeof props.label === "string") return props.label.trim();
  return Children.toArray(props.children).map(mobileHeaderLabel).filter(Boolean).join(" ").trim();
}

function getMobileHeaderLabel<T>(header: Header<T, unknown>): string {
  const definition = header.column.columnDef.header;
  const node = typeof definition === "function" ? definition(header.getContext()) : definition;
  return mobileHeaderLabel(node);
}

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
  const mobileColumnLabels = new Map<string, string>();
  for (const header of table.getHeaderGroups().flatMap(group => group.headers)) {
    if (!header.isPlaceholder) mobileColumnLabels.set(header.column.id, getMobileHeaderLabel(header));
  }

  return (
    <div className="flex flex-col">
      {toolbar && <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-3 sm:px-4">{toolbar}</div>}
      <div className="space-y-2.5 p-3 lg:hidden">
        {table.getRowModel().rows.length === 0 ? (
          <EmptyState title={emptyTitle ?? "موردی یافت نشد"} description={emptyHint} icon={Inbox} />
        ) : table.getRowModel().rows.map(row => {
          const cells = row.getVisibleCells().map(cell => {
            const meta = cell.column.columnDef.meta as { mobileLabel?: string; mobileHidden?: boolean; mobilePrimary?: boolean } | undefined;
            const label = meta?.mobileLabel ?? mobileColumnLabels.get(cell.column.id) ?? cell.column.id;
            const isAction = /action|actions|quickApprove/i.test(cell.column.id) || !label;
            return { cell, label, isAction, hidden: meta?.mobileHidden ?? false, mobilePrimary: meta?.mobilePrimary ?? false };
          }).filter(entry => !entry.hidden);
          const primary = cells.find(entry => entry.mobilePrimary) ?? cells.find(entry => !entry.isAction) ?? cells[0];
          const details = cells.filter(entry => entry !== primary && !entry.isAction);
          const actions = cells.filter(entry => entry.isAction);
          return (
            <article key={row.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              {primary && <div className="mb-2.5 min-w-0 border-b border-slate-100 pb-2.5 text-[13px] font-bold text-slate-800">{flexRender(primary.cell.column.columnDef.cell, primary.cell.getContext())}</div>}
              {details.length > 0 && <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                {details.map(({ cell, label }) => <div key={cell.id} className="min-w-0">
                  <dt className="mb-0.5 text-[10px] font-semibold text-slate-400">{label}</dt>
                  <dd className="min-w-0 break-words text-[11px] text-slate-700">{flexRender(cell.column.columnDef.cell, cell.getContext())}</dd>
                </div>)}
              </dl>}
              {actions.length > 0 && <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2.5">{actions.map(({ cell }) => <div key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>)}</div>}
            </article>
          );
        })}
      </div>
      <div className="hidden overflow-x-auto lg:block">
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
