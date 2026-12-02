// Mock implementation backed by the demo store (deterministic seed + optional file persistence).
import { demoStore } from "@/infrastructure/mock/store";
import type { Order } from "@/lib/types";
import type { OrderRepository, OrderListFilter } from "./types";

export class MockOrderRepository implements OrderRepository {
  async list(filter: OrderListFilter = {}): Promise<Order[]> {
    return demoStore.data.orders.filter(o =>
      (filter.status ? o.status === filter.status : true) &&
      (filter.visitorId ? o.visitorId === filter.visitorId : true) &&
      (filter.customerId ? o.customerId === filter.customerId : true));
  }
  async findById(id: string): Promise<Order | null> {
    return demoStore.data.orders.find(o => o.id === id) ?? null;
  }
  async findByClientRequestId(clientRequestId: string): Promise<Order | null> {
    return demoStore.data.orders.find(o => o.clientRequestId === clientRequestId) ?? null;
  }
  async insert(order: Order): Promise<Order> {
    return demoStore.mutate(ds => { ds.orders.push(order); return order; });
  }
}
