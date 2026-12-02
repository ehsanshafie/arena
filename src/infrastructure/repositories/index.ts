// Factory — picks the implementation from DATA_PROVIDER. Unknown providers throw (fail closed).
import { getDataProviderName } from "@/infrastructure/api/provider";
import { MockOrderRepository } from "./mock";
import { LaravelOrderRepository } from "./laravel";
import type { OrderRepository } from "./types";

export function getOrderRepository(): OrderRepository {
  const provider = getDataProviderName();
  if (provider === "mock") return new MockOrderRepository();
  if (provider === "laravel") return new LaravelOrderRepository();
  throw new Error(`Unknown DATA_PROVIDER "${provider}" — expected "mock" or "laravel"`);
}

export type { OrderRepository, OrderListFilter } from "./types";
