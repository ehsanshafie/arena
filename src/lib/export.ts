// ─── خروجی CSV مشترک (با BOM برای اکسل فارسی) ───
import { toFaDigits } from "@/lib/format";
export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const escape = (value: string | number | null | undefined) =>
    `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = "\uFEFF" + rows.map(row => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** «۷ ساعت و ۳۰ دقیقه» — the unit managers read, instead of a decimal that needs mental math. */
export function hoursLabel(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours === 0) return `${toFaDigits(rest)} دقیقه`;
  return rest === 0
    ? `${toFaDigits(hours)} ساعت`
    : `${toFaDigits(`${hours}:${String(rest).padStart(2, "0")}`)} ساعت`;
}

/** Compact «۷٫۵ س» for dense tables and chart axes. */
export function hoursShort(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  return toFaDigits((Math.round((minutes / 60) * 10) / 10).toFixed(1).replace(".", "٫"));
}
