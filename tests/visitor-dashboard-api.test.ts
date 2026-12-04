import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as loginDemo } from "@/app/api/v1/auth/login/route";
import { GET as getVisitorDashboard } from "@/app/api/v1/dashboard/visitor/route";
import { GET as getOperationsDashboard } from "@/app/api/v1/dashboard/overview/route";
import { GET as getSalesSummary } from "@/app/api/v1/dashboard/sales-summary/route";
import { GET as getNotifications, POST as markNotificationsRead } from "@/app/api/v1/notifications/route";
import { PATCH as patchNotification } from "@/app/api/v1/notifications/[id]/route";
import { demoStore } from "@/infrastructure/mock/store";
import { DEMO_ACCOUNTS } from "@/lib/permissions";
import { DEMO_AUTH_COOKIE, issueDemoToken } from "@/lib/server-auth";
import type { AppNotification } from "@/lib/types";

const request = (path: string, token?: string, method = "GET", body?: unknown, cookie?: string) => new NextRequest(`http://localhost/api/v1${path}`, {
  method,
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const createdNotificationIds: string[] = [];
const scopedNotification = (id: string, visitorId: string): AppNotification => ({
  id, category: "visitor_offline", title: id, body: "آزمایش محدودهٔ اعلان", priority: "low",
  createdAt: new Date().toISOString(), read: false, entityType: "visitor", entityId: visitorId, demo: true,
});

afterEach(() => {
  if (createdNotificationIds.length) {
    const ids = new Set(createdNotificationIds.splice(0));
    demoStore.mutate(data => { data.notifications = data.notifications.filter(notification => !ids.has(notification.id)); });
  }
});

describe("role-specific dashboards", () => {
  it("requires authentication for the visitor dashboard", async () => {
    const response = await getVisitorDashboard(request("/dashboard/visitor"));
    expect(response.status).toBe(401);
  });

  it("returns only the signed-in visitor's operational records", async () => {
    const visitorId = "user-vis-01";
    const token = issueDemoToken(visitorId);
    const response = await getVisitorDashboard(request("/dashboard/visitor", token));
    expect(response.status).toBe(200);
    const body = await response.json() as { data: {
      visitor: { id: string };
      route: { visitorId: string; stops: Array<{ customer: { id: string } | null }> } | null;
      visits: Array<{ visitorId: string }>;
      tasks: Array<{ visitorId: string }>;
      recentOrders: Array<{ visitorId: string }>;
    } };

    expect(body.data.visitor.id).toBe(visitorId);
    expect(body.data.visits.every(visit => visit.visitorId === visitorId)).toBe(true);
    expect(body.data.tasks.every(task => task.visitorId === visitorId)).toBe(true);
    expect(body.data.recentOrders.every(order => order.visitorId === visitorId)).toBe(true);
    if (body.data.route) {
      expect(body.data.route.visitorId).toBe(visitorId);
      expect(body.data.route.stops.every(stop => stop.customer === null || typeof stop.customer.id === "string")).toBe(true);
    }
  });

  it("limits a visitor's notification feed and read actions to their own records", async () => {
    const visitorId = "user-vis-01";
    const own = scopedNotification("scope-test-own-notification", visitorId);
    const other = scopedNotification("scope-test-other-notification", "user-vis-02");
    createdNotificationIds.push(own.id, other.id);
    demoStore.mutate(data => { data.notifications.push(own, other); });
    const token = issueDemoToken(visitorId);

    const feedResponse = await getNotifications(request("/notifications", token));
    expect(feedResponse.status).toBe(200);
    const feed = await feedResponse.json() as { data: { items: AppNotification[] } };
    expect(feed.data.items.some(notification => notification.id === own.id)).toBe(true);
    expect(feed.data.items.some(notification => notification.id === other.id)).toBe(false);

    const markResponse = await markNotificationsRead(request("/notifications", token, "POST", { action: "mark_all_read" }));
    expect(markResponse.status).toBe(200);
    expect(demoStore.data.notifications.find(notification => notification.id === own.id)?.read).toBe(true);
    expect(demoStore.data.notifications.find(notification => notification.id === other.id)?.read).toBe(false);

    const foreignPatch = await patchNotification(request(`/notifications/${other.id}`, token, "PATCH", { read: true }), { params: Promise.resolve({ id: other.id }) });
    expect(foreignPatch.status).toBe(404);
  });

  it("does not expose the operations overview to visitors", async () => {
    const visitorToken = issueDemoToken("user-vis-01");
    const response = await getOperationsDashboard(request("/dashboard/overview?range=30d", visitorToken));
    const salesSummaryResponse = await getSalesSummary(request("/dashboard/sales-summary?range=30d", visitorToken));
    expect(response.status).toBe(403);
    expect(salesSummaryResponse.status).toBe(403);
  });

  it.each(DEMO_ACCOUNTS)("authenticates $label across independent API routes", async account => {
    const loginResponse = await loginDemo(request("/auth/login", undefined, "POST", {
      username: account.username, password: account.password,
    }));
    expect(loginResponse.status).toBe(200);
    const loginBody = await loginResponse.json() as { data: { user: { id: string; name: string; role: string }; token: string } };
    expect(loginBody.data.user.id).toBe(account.userId);

    if (account.userId === "user-vis-01") {
      const personalDashboard = await getVisitorDashboard(request("/dashboard/visitor", loginBody.data.token));
      const managementDashboard = await getOperationsDashboard(request("/dashboard/overview", loginBody.data.token));
      expect(personalDashboard.status).toBe(200);
      expect(managementDashboard.status).toBe(403);
    } else {
      const dashboard = await getOperationsDashboard(request("/dashboard/overview", loginBody.data.token));
      expect(dashboard.status).toBe(200);
    }

    const setCookie = loginResponse.headers.get("set-cookie");
    expect(setCookie).toContain(`${DEMO_AUTH_COOKIE}=`);
    const cookiePair = setCookie?.split(";")[0];
    const cookieDashboard = account.userId === "user-vis-01"
      ? await getVisitorDashboard(request("/dashboard/visitor", undefined, "GET", undefined, cookiePair))
      : await getOperationsDashboard(request("/dashboard/overview", undefined, "GET", undefined, cookiePair));
    expect(cookieDashboard.status).toBe(200);
  });

  it("sets a Secure SameSite=None cookie even when an HTTPS preview reaches Next as internal HTTP", async () => {
    const response = await loginDemo(new NextRequest("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "gm@cheraghestan.ir", password: "demo1234" }),
    }));
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie.toLowerCase()).toContain("samesite=none");
    expect(setCookie.toLowerCase()).toContain("; secure");
  });

  it("rejects a token if its signature is modified", async () => {
    const token = issueDemoToken("user-gm-01");
    const [payloadAndTokenPrefix, signature] = token.split(".");
    const firstSignatureChar = signature[0] === "A" ? "B" : "A";
    const tamperedToken = `${payloadAndTokenPrefix}.${firstSignatureChar}${signature.slice(1)}`;
    const response = await getOperationsDashboard(request("/dashboard/overview", tamperedToken));
    expect(response.status).toBe(401);
  });

  it("continues to serve the operations overview to authorized non-visitor roles", async () => {
    const managerToken = issueDemoToken("user-gm-01");
    const response = await getOperationsDashboard(request("/dashboard/overview?range=30d", managerToken));
    expect(response.status).toBe(200);
    const body = await response.json() as { data: { kpis: { totalVisitors: number } } };
    expect(body.data.kpis.totalVisitors).toBeGreaterThan(0);
  });
});
