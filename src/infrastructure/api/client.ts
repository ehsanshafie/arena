// Typed fetch client for the REST API. The UI never imports mock records directly.
// Responsibilities: base URL, mock demo identity, request-id,
// timeout, consistent error model, PER-REQUEST idempotency keys.
// Retry policy: GETs may retry once on network failure; writes NEVER auto-retry
// (blind retry of a financial POST can double-charge — replays must use clientRequestId).
import type { ApiEnvelope, ApiMeta } from "@/lib/types";
import { useAuth } from "@/lib/store/auth";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message); this.name = "ApiError";
  }
}

type DemoAuthWindow = Window & { __cheraghestanDemoUserId?: string | null };

/** Share the selected mock account between Next client chunks without browser cookies or tokens. */
export function setDemoAuthUserId(userId: string | null) {
  if (typeof window !== "undefined") (window as DemoAuthWindow).__cheraghestanDemoUserId = userId;
}

function readDemoUserId(): string | null {
  if (typeof window === "undefined") return null;
  const runtimeUserId = (window as DemoAuthWindow).__cheraghestanDemoUserId;
  return runtimeUserId || useAuth.getState().user?.id || null;
}

const newRequestId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? `req-${crypto.randomUUID()}` : `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let sessionExpiryRedirecting = false;
function recoverExpiredSession() {
  if (typeof window === "undefined" || window.location.pathname === "/login" || sessionExpiryRedirecting) return;
  sessionExpiryRedirecting = true;
  setDemoAuthUserId(null);
  useAuth.getState().logout();
  window.location.replace("/login?session=expired");
}

async function request<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | boolean | undefined>): Promise<{ data: T; meta?: ApiMeta }> {
  const qs = query ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
  const demoUserId = readDemoUserId();
  const doFetch = () => fetch(`/api/v1${path}${qs}`, {
    method,
    credentials: "same-origin",
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(demoUserId ? { "x-demo-user-id": demoUserId } : {}),
      "x-request-id": newRequestId(),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  let res: Response;
  try {
    res = await doFetch();
  } catch (err) {
    // one safe retry for idempotent reads only
    if (method === "GET") {
      try { res = await doFetch(); }
      catch { throw new ApiError(0, "NETWORK_ERROR", "ارتباط با سرور برقرار نشد — اتصال اینترنت را بررسی کنید"); }
    } else {
      const msg = err instanceof Error && err.name === "TimeoutError" ? "درخواست با زمان‌تمام مواجه شد — لطفاً دوباره تلاش کنید" : "ارتباط با سرور برقرار نشد — اتصال اینترنت را بررسی کنید";
      throw new ApiError(0, "NETWORK_ERROR", msg);
    }
  }

  let json: (ApiEnvelope<T> & { meta?: ApiMeta }) | { success: false; error: { code: string; message: string; details?: unknown } };
  try { json = await res.json(); } catch { throw new ApiError(res.status, "BAD_RESPONSE", "پاسخ سرور قابل خواندن نیست"); }
  if (!json.success) {
    if (res.status === 401 && json.error.code === "UNAUTHENTICATED" && path !== "/auth/login") recoverExpiredSession();
    throw new ApiError(res.status, json.error.code, json.error.message, json.error.details);
  }
  // A successful business write can affect dashboards, stock, calendars and related
  // documents at once. Notify the shared query cache instead of relying on every
  // screen to know all downstream query keys. Auth and report computations are not writes.
  if (typeof window !== "undefined" && method !== "GET" && !path.startsWith("/auth/") && !path.startsWith("/reports/")) {
    window.dispatchEvent(new Event("demo:data-changed"));
  }
  return { data: json.data, meta: json.meta };
}

export const api = {
  get: <T>(path: string, query?: Record<string, string | number | boolean | undefined>) => request<T>("GET", path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
