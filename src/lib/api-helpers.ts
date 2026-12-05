// Shared helpers for the demo REST API: envelopes, pagination, filtering, validation errors.
import { NextRequest, NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import type { ApiMeta } from "./types";

export const ok = <T>(data: T, meta?: ApiMeta, status = 200) =>
  NextResponse.json({ success: true, data, ...(meta ? { meta } : {}) }, { status });

export const created = <T>(data: T) =>
  NextResponse.json({ success: true, data }, { status: 201 });

export const fail = (status: number, code: string, message: string, details?: unknown) =>
  NextResponse.json({ success: false, error: { code, message, ...(details ? { details } : {}) } }, { status });

export const notFound = (what = "رکورد") => fail(404, "NOT_FOUND", `${what} یافت نشد`);

export function zodFail(err: ZodError) {
  return fail(422, "VALIDATION_ERROR", "داده‌های ارسالی نامعتبر است",
    err.issues.map(i => ({ path: i.path.join("."), message: i.message })));
}

const FA_TO_EN: Record<string, string> = { "۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9" };
export const normalizeSearch = (s: string) =>
  s.replace(/[۰-۹]/g, d => FA_TO_EN[d] ?? d).replace(/ي/g, "ی").replace(/ك/g, "ک").trim().toLowerCase();

export interface ListQuery<T> {
  page: number; perPage: number; q: string; sort: string; dir: "asc" | "desc";
  items: T[]; total: number; totalPages: number;
}

export function listQuery<T extends Record<string, unknown>>(
  all: T[], sp: URLSearchParams, opts: {
    searchFields?: (keyof T & string)[];
    /** extra searchable text per item — for fields that are not plain strings (e.g. phone lists) */
    searchExtra?: (item: T, q: string) => boolean;
    filter?: (item: T, sp: URLSearchParams) => boolean;
    sortDefault?: string;
    perPageDefault?: number;
  } = {},
): ListQuery<T> {
  const q = normalizeSearch(sp.get("q") ?? sp.get("search") ?? "");
  let items = all.filter(it => (opts.filter ? opts.filter(it, sp) : true));
  if (q && (opts.searchFields?.length || opts.searchExtra)) {
    items = items.filter(it =>
      opts.searchFields?.some(f => normalizeSearch(String(it[f] ?? "")).includes(q))
      || Boolean(opts.searchExtra?.(it, q)));
  }
  const sort = sp.get("sort") ?? opts.sortDefault ?? "id";
  const dir = (sp.get("dir") ?? "desc") === "asc" ? "asc" : "desc";
  items = [...items].sort((a, b) => {
    const av = a[sort as keyof T], bv = b[sort as keyof T];
    if (av == null && bv == null) return 0;
    if (av == null) return 1; if (bv == null) return -1;
    const cmp = typeof av === "number" && typeof bv === "number"
      ? av - bv : String(av).localeCompare(String(bv), "fa");
    return dir === "asc" ? cmp : -cmp;
  });
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const perPage = Math.min(200, Math.max(1, Number(sp.get("per_page") ?? String(opts.perPageDefault ?? 20)) || 20));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const start = (page - 1) * perPage;
  return { page, perPage, q, sort, dir, items: items.slice(start, start + perPage), total, totalPages };
}

export const apiMeta = (l: ListQuery<unknown>): ApiMeta =>
  ({ page: l.page, perPage: l.perPage, total: l.total, totalPages: l.totalPages });

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<{ data: T } | { response: NextResponse }> {
  try {
    const raw = await req.json();
    return { data: schema.parse(raw) };
  } catch (err) {
    if (err instanceof ZodError) return { response: zodFail(err) };
    return { response: fail(400, "BAD_JSON", "بدنه درخواست JSON معتبر نیست") };
  }
}

/** Wrap a handler with consistent unexpected-error handling */
export function withErrors<A extends unknown[]>(fn: (...args: A) => Promise<Response> | Response) {
  return async (...args: A): Promise<Response> => {
    try { return await fn(...args); }
    catch (err) {
      console.error("[api] unhandled error:", err);
      return fail(500, "INTERNAL_ERROR", "خطای داخلی سرور دمو");
    }
  };
}
