import { afterEach, describe, expect, it, vi } from "vitest";
import { api, setDemoAuthUserId } from "@/infrastructure/api/client";

afterEach(() => {
  setDemoAuthUserId(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("mock demo identity transport", () => {
  it("sends the selected identity on same-origin API calls without tokens or cookies", async () => {
    vi.stubGlobal("window", { location: { pathname: "/dashboard" } });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: { ready: true } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    setDemoAuthUserId("user-gm-01");
    const result = await api.get<{ ready: boolean }>("/dashboard/overview");

    expect(result.data.ready).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-demo-user-id"]).toBe("user-gm-01");
    expect((init.headers as Record<string, string>).authorization).toBeUndefined();
    expect(init.credentials).toBe("same-origin");
  });

  it("stops sending the identity immediately when it is cleared", async () => {
    vi.stubGlobal("window", { location: { pathname: "/dashboard" } });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: { loggedOut: true } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    setDemoAuthUserId("user-gm-01");
    setDemoAuthUserId(null);
    await api.post<{ loggedOut: boolean }>("/auth/logout");

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-demo-user-id"]).toBeUndefined();
  });
});
