// Data provider abstraction — switch DATA_PROVIDER=mock|laravel. No UI changes required.
import type { ApiEnvelope } from "@/lib/types";

export interface DataProviderConfig {
  baseUrl: string; version: string; timeoutMs: number; authStrategy: "bearer" | "cookie" | "none";
}

const config: DataProviderConfig = {
  baseUrl: process.env.LARAVEL_API_BASE_URL ?? "http://localhost:8000/api",
  version: process.env.LARAVEL_API_VERSION ?? "v1",
  timeoutMs: Number(process.env.LARAVEL_API_TIMEOUT_MS ?? "15000"),
  authStrategy: (process.env.LARAVEL_AUTH_STRATEGY as DataProviderConfig["authStrategy"]) ?? "bearer",
};

export const getProviderConfig = () => config;
export const getDataProviderName = () => (process.env.DATA_PROVIDER?.trim() ? process.env.DATA_PROVIDER.trim() : "mock").toLowerCase();

/** Laravel API provider — contract-complete, inert until LARAVEL_* env vars are configured. */
export class LaravelApiProvider {
  constructor(private cfg: DataProviderConfig = config) {}
  async request<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown, token?: string): Promise<ApiEnvelope<T>> {
    const res = await fetch(`${this.cfg.baseUrl}/${this.cfg.version}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(this.cfg.authStrategy === "bearer" && token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(this.cfg.timeoutMs),
      credentials: this.cfg.authStrategy === "cookie" ? "include" : "same-origin",
    });
    const json = (await res.json()) as ApiEnvelope<T>;
    if (!res.ok) throw new Error((json as { error?: { message?: string } })?.error?.message ?? `Laravel API error ${res.status}`);
    return json;
  }
}
