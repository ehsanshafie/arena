// Regression guard: the analytics endpoints are identity-gated, so the screens must
// never call them anonymously. A raw fetch() (no x-demo-user-id) is exactly the bug
// that made both pages show «برای این عملیات باید وارد شوید».
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { GET as dashboardGET } from "@/app/api/v1/analytics/dashboard/route";
import { GET as reportsGET } from "@/app/api/v1/analytics/reports/route";
import { demoStore } from "@/infrastructure/mock/store";

const get = (route: (req: NextRequest) => Promise<Response>, path: string, userId?: string) =>
  route(new NextRequest(`http://localhost/api/v1${path}`, { headers: userId ? { "x-demo-user-id": userId } : {} }));

const SCREENS = [
  "src/components/dashboard/ManagementDashboard.tsx",
  "src/app/(app)/reports/page.tsx",
  "src/components/analytics/useAnalyticsQuery.ts",
];
/** Comments may mention fetch(); only real call sites matter. */
const code = (file: string) => readFileSync(file, "utf8").replace(/\/\/.*$/gm, "");

describe("analytics screens are never anonymous", () => {
  it("rejects an anonymous request with the login message both pages were showing", async () => {
    for (const [route, path] of [[dashboardGET, "/analytics/dashboard"], [reportsGET, "/analytics/reports"]] as const) {
      const response = await get(route, path);
      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body.error.code).toBe("UNAUTHENTICATED");
      expect(body.error.message).toContain("وارد شوید");
    }
  });

  it("answers a general manager and blocks visitors on both endpoints", async () => {
    const gmDashboard = await get(dashboardGET, "/analytics/dashboard?range=7d", "user-gm-01");
    expect(gmDashboard.status).toBe(200);
    expect((await gmDashboard.json()).data.kpis).toHaveLength(6);
    const gmReports = await get(reportsGET, "/analytics/reports?range=7d&dimension=brand", "user-gm-01");
    expect(gmReports.status).toBe(200);
    expect((await gmReports.json()).data.breakdown.length).toBeGreaterThan(0);
    const visitor = demoStore.data.users.find(user => user.role === "visitor")!;
    expect((await get(dashboardGET, "/analytics/dashboard", visitor.id)).status).toBe(403);
    expect((await get(reportsGET, "/analytics/reports", visitor.id)).status).toBe(403);
  });

  it("scopes a supervisor on the server no matter what supervisor_id the client sends", async () => {
    const supervisor = demoStore.data.users.find(user => user.role === "sales_supervisor")!;
    const other = demoStore.data.users.find(user => user.role === "sales_supervisor" && user.id !== supervisor.id);
    const query = other ? `?supervisor_id=${other.id}` : "";
    const response = await get(dashboardGET, `/analytics/dashboard${query}`, supervisor.id);
    expect(response.status).toBe(200);
    const data = (await response.json()).data;
    expect(data.filters.supervisorId).toBe(supervisor.id);
    const scopedVisitors = demoStore.data.users.filter(user => user.role === "visitor" && user.supervisorId === supervisor.id).map(user => user.id);
    expect(data.options.visitors.every((visitor: { id: string }) => scopedVisitors.includes(visitor.id))).toBe(true);
  });

  it("keeps both screens on the typed API client instead of raw fetch", () => {
    for (const file of SCREENS) {
      const source = code(file);
      expect(source, `${file} must not call fetch() directly — use the api client`).not.toMatch(/\bfetch\(/);
    }
    const dashboard = readFileSync(SCREENS[0], "utf8");
    const reports = readFileSync(SCREENS[1], "utf8");
    expect(dashboard).toContain("useAnalyticsQuery<Payload>(\"dashboard\"");
    expect(reports).toContain("useAnalyticsQuery<Payload>(\"reports\"");
  });
});
