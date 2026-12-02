// Repository seam for the Laravel migration.
// These interfaces capture the EXACT access patterns the demo store serves today for the orders slice —
// nothing more. Routes are not migrated yet on purpose: the demo store's synchronous mutate() is what
// makes orders atomic in this codebase, and rewriting routes against an unproven async contract in one
// step would be a blind rewrite. See docs/LARAVEL.md and docs/CODE_AUDIT.md §4.
import type { Order } from "@/lib/types";

export interface OrderListFilter {
  status?: string;
  visitorId?: string;
  customerId?: string;
}

export interface OrderRepository {
  list(filter?: OrderListFilter): Promise<Order[]>;
  findById(id: string): Promise<Order | null>;
  /** idempotency lookup — server replays the original order on a duplicate clientRequestId */
  findByClientRequestId(clientRequestId: string): Promise<Order | null>;
  /** Append a fully server-computed order (pricing/discounts/gifts already authoritative). Returns the stored order. */
  insert(order: Order): Promise<Order>;
}
