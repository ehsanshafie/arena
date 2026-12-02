// Repository seam tests — proves the factory picks the right implementation and the mock
// implementation actually works against the demo store. Routes are NOT migrated yet (honest seam).
import { describe, it, expect, beforeAll, vi, afterEach } from "vitest";

beforeAll(() => {
  // never touch the persisted demo-store snapshot from tests
  process.env.DEMO_STORE_PERSIST = "0";
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("getOrderRepository factory", () => {
  it("defaults to the mock repository", async () => {
    vi.stubEnv("DATA_PROVIDER", "");
    const { getOrderRepository } = await import("@/infrastructure/repositories");
    expect(getOrderRepository().constructor.name).toBe("MockOrderRepository");
  });

  it("is case-insensitive", async () => {
    vi.stubEnv("DATA_PROVIDER", "MOCK");
    const { getOrderRepository } = await import("@/infrastructure/repositories");
    expect(getOrderRepository().constructor.name).toBe("MockOrderRepository");
  });

  it("selects Laravel for DATA_PROVIDER=laravel (inert until configured)", async () => {
    vi.stubEnv("DATA_PROVIDER", "laravel");
    const { getOrderRepository } = await import("@/infrastructure/repositories");
    expect(getOrderRepository().constructor.name).toBe("LaravelOrderRepository");
  });

  it("fails closed on unknown providers", async () => {
    vi.stubEnv("DATA_PROVIDER", "oracle");
    const { getOrderRepository } = await import("@/infrastructure/repositories");
    expect(() => getOrderRepository()).toThrow(/Unknown DATA_PROVIDER/);
  });
});

describe("LaravelOrderRepository (unconfigured)", () => {
  it("rejects with a clear configuration error instead of pretending a connection", async () => {
    vi.stubEnv("DATA_PROVIDER", "laravel");
    vi.stubEnv("LARAVEL_API_BASE_URL", "");
    const { LaravelOrderRepository, LaravelNotConfiguredError } = await import("@/infrastructure/repositories/laravel");
    const repo = new LaravelOrderRepository();
    await expect(repo.findById("o1")).rejects.toBeInstanceOf(LaravelNotConfiguredError);
  });

  it("issues the contract URL with bearer auth when configured", async () => {
    vi.stubEnv("DATA_PROVIDER", "laravel");
    vi.stubEnv("LARAVEL_API_BASE_URL", "https://panel.example.com/api");
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ success: true, data: { id: "o-9", items: [], total: 0 } }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    });
    const { LaravelOrderRepository } = await import("@/infrastructure/repositories/laravel");
    const repo = new LaravelOrderRepository().withToken("tok-123");
    const found = await repo.findById("o-9");
    expect(found?.id).toBe("o-9");
    expect(calls[0].url).toBe("https://panel.example.com/api/v1/orders/o-9");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer tok-123");
  });
});

describe("MockOrderRepository (against the real demo store)", () => {
  it("findByClientRequestId roundtrips an inserted order", async () => {
    const { MockOrderRepository } = await import("@/infrastructure/repositories/mock");
    const repo = new MockOrderRepository();
    const marker = `repo-test-${Date.now()}`;
    const synthetic = {
      id: `ord-repo-test-${Date.now()}`, code: "TEST-REPO-1",
      customerId: "cust-nonexistent", visitorId: "user-nonexistent", visitId: null,
      items: [], total: 1, status: "draft" as const, notes: "repo seam test",
      gifts: [], paymentMethod: "transfer" as const,
      clientRequestId: marker, createdAt: new Date().toISOString(), approvedAt: null, rejectedReason: null,
    };
    await repo.insert(synthetic);
    const found = await repo.findByClientRequestId(marker);
    expect(found?.id).toBe(synthetic.id);
    expect(await repo.findByClientRequestId("definitely-not-here")).toBeNull();
  });
});
