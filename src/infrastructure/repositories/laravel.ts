// Laravel implementation — contract-complete, INERT until the environment is configured.
// It never fabricates success: without LARAVEL_API_BASE_URL every call rejects with a clear configuration error.
import { LaravelApiProvider } from "@/infrastructure/api/provider";
import type { Order } from "@/lib/types";
import type { OrderRepository, OrderListFilter } from "./types";

export class LaravelNotConfiguredError extends Error {
  constructor() {
    super("DATA_PROVIDER=laravel but LARAVEL_API_BASE_URL is not configured — refusing to pretend a connection exists. Set the LARAVEL_* env vars (see docs/LARAVEL.md).");
    this.name = "LaravelNotConfiguredError";
  }
}

export class LaravelOrderRepository implements OrderRepository {
  private provider: LaravelApiProvider | null = null;
  private get cfg() {
    const baseUrl = process.env.LARAVEL_API_BASE_URL;
    if (!baseUrl) throw new LaravelNotConfiguredError();
    return (this.provider ??= new LaravelApiProvider({
      baseUrl,
      version: process.env.LARAVEL_API_VERSION ?? "v1",
      timeoutMs: Number(process.env.LARAVEL_API_TIMEOUT_MS ?? "15000"),
      authStrategy: (process.env.LARAVEL_AUTH_STRATEGY as "bearer" | "cookie" | "none") ?? "bearer",
    }));
  }
  private token: string | undefined;
  /** Sanctum token is supplied by the caller's auth context — the seam never hardcodes credentials. */
  withToken(token: string | undefined) { this.token = token; return this; }
  async list(filter: OrderListFilter = {}): Promise<Order[]> {
    const qs = new URLSearchParams();
    if (filter.status) qs.set("status", filter.status);
    if (filter.visitorId) qs.set("visitor_id", filter.visitorId);
    if (filter.customerId) qs.set("customer_id", filter.customerId);
    const suffix = qs.toString() ? `?${qs}` : "";
    const res = await this.cfg.request<Order[]>("GET", `/orders${suffix}`, undefined, this.token);
    return res.data;
  }
  async findById(id: string): Promise<Order | null> {
    const res = await this.cfg.request<Order>("GET", `/orders/${encodeURIComponent(id)}`, undefined, this.token);
    return res.data ?? null;
  }
  async findByClientRequestId(clientRequestId: string): Promise<Order | null> {
    const res = await this.cfg.request<Order | null>("GET", `/orders?client_request_id=${encodeURIComponent(clientRequestId)}`, undefined, this.token);
    return res.data ?? null;
  }
  async insert(order: Order): Promise<Order> {
    const res = await this.cfg.request<Order>("POST", `/orders`, order, this.token);
    return res.data;
  }
}
