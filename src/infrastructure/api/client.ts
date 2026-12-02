// Typed fetch client for the demo REST API. The UI never imports mock records directly.
import type { ApiEnvelope, ApiMeta } from "@/lib/types";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message); this.name = "ApiError";
  }
}

async function request<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | boolean | undefined>): Promise<{ data: T; meta?: ApiMeta }> {
  const qs = query ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
  const res = await fetch(`/api/v1${path}${qs}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  let json: ApiEnvelope<T> | { success: false; error: { code: string; message: string; details?: unknown } };
  try { json = await res.json(); } catch { throw new ApiError(res.status, "BAD_RESPONSE", "پاسخ سرور قابل خواندن نیست"); }
  if (!json.success) throw new ApiError(res.status, json.error.code, json.error.message, json.error.details);
  return { data: json.data, meta: json.meta };
}

export const api = {
  get: <T>(path: string, query?: Record<string, string | number | boolean | undefined>) => request<T>("GET", path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
