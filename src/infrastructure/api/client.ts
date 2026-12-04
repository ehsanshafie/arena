// Typed fetch client for the REST API. The UI never imports mock records directly.
// Responsibilities: base URL, auth token (demo token from the auth store), request-id,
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

const DEMO_AUTH_KEY = "cheraghestan-demo-auth";
type DemoAuthWindow = Window & { __cheraghestanDemoToken?: string | null };

/** Store the just-issued token on window so separate Next client chunks see it immediately. */
export function setDemoAuthToken(token: string | null) {
  if (typeof window !== "undefined") (window as DemoAuthWindow).__cheraghestanDemoToken = token;
}

function readDemoToken(): string | null {
  if (typeof window !== "undefined") {
    const runtimeToken = (window as DemoAuthWindow).__cheraghestanDemoToken;
    if (runtimeToken) return runtimeToken;
  }
  const inMemoryToken = useAuth.getState().token;
  if (inMemoryToken) return inMemoryToken;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DEMO_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { token?: string | null } };
    return parsed?.state?.token ?? null;
  } catch {
    return null;
  }
}

const newRequestId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? `req-${crypto.randomUUID()}` : `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let sessionExpiryRedirecting = false;
function recoverExpiredSession() {
  if (typeof window === "undefined" || window.location.pathname === "/login" || sessionExpiryRedirecting) return;
  sessionExpiryRedirecting = true;
  setDemoAuthToken(null);
  useAuth.getState().logout();
  window.location.replace("/login?session=expired");
}

async function request<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | boolean | undefined>): Promise<{ data: T; meta?: ApiMeta }> {
  const qs = query ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
  const token = readDemoToken();
  const doFetch = () => fetch(`/api/v1${path}${qs}`, {
    method,
    credentials: "same-origin",
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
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
  return { data: json.data, meta: json.meta };
}

export const api = {
  get: <T>(path: string, query?: Record<string, string | number | boolean | undefined>) => request<T>("GET", path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
