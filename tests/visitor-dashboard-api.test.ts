import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as loginDemo } from "@/app/api/v1/auth/login/route";
import { POST as logoutDemo } from "@/app/api/v1/auth/logout/route";
import { GET as getVisitorDashboard } from "@/app/api/v1/dashboard/visitor/route";
import { GET as getOperationsDashboard } from "@/app/api/v1/dashboard/overview/route";
import { GET as getSalesSummary } from "@/app/api/v1/dashboard/sales-summary/route";
import { GET as getNotifications, POST as markNotificationsRead } from "@/app/api/v1/notifications/route";
import { PATCH as patchNotification } from "@/app/api/v1/notifications/[id]/route";
import { demoStore } from "@/infrastructure/mock/store";
import { DEMO_ACCOUNTS } from "@/lib/permissions";
import type { AppNotification } from "@/lib/types";

const request = (path: string, userId?: string, method = "GET", body?: unknown) => new NextRequest(`http://localhost/api/v1${path}`, {
  method,
  headers: { ...(userId ? { "x-demo-user-id": userId } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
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
  it("requires a known demo identity for the visitor dashboard", async () => {
    const anonymous = await getVisitorDashboard(request("/dashboard/visitor"));
    const unknownIdentity = await getVisitorDashboard(request("/dashboard/visitor", "not-a-demo-user"));
    expect(anonymous.status).toBe(401);
    expect(unknownIdentity.status).toBe(401);
  });

  it("returns only the signed-in visitor's operational records", async () => {
    const visitorId = "user-vis-01";
    const response = await getVisitorDashboard(request("/dashboard/visitor", visitorId));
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

    const feedResponse = await getNotifications(request("/notifications", visitorId));
    expect(feedResponse.status).toBe(200);
    const feed = await feedResponse.json() as { data: { items: AppNotification[] } };
    expect(feed.data.items.some(notification => notification.id === own.id)).toBe(true);
    expect(feed.data.items.some(notification => notification.id === other.id)).toBe(false);

    const markResponse = await markNotificationsRead(request("/notifications", visitorId, "POST", { action: "mark_all_read" }));
    expect(markResponse.status).toBe(200);
    expect(demoStore.data.notifications.find(notification => notification.id === own.id)?.read).toBe(true);
    expect(demoStore.data.notifications.find(notification => notification.id === other.id)?.read).toBe(false);

    const foreignPatch = await patchNotification(request(`/notifications/${other.id}`, visitorId, "PATCH", { read: true }), { params: Promise.resolve({ id: other.id }) });
    expect(foreignPatch.status).toBe(404);
  });

  it("does not expose the operations overview to visitors", async () => {
    const visitorId = "user-vis-01";
    const response = await getOperationsDashboard(request("/dashboard/overview?range=30d", visitorId));
    const salesSummaryResponse = await getSalesSummary(request("/dashboard/sales-summary?range=30d", visitorId));
    expect(response.status).toBe(403);
    expect(salesSummaryResponse.status).toBe(403);
  });

  it.each(DEMO_ACCOUNTS)("authenticates $label across independent API routes", async account => {
    const loginResponse = await loginDemo(request("/auth/login", undefined, "POST", {
      username: account.username, password: account.password,
    }));
    expect(loginResponse.status).toBe(200);
    const loginBody = await loginResponse.json() as { data: { user: { id: string; name: string; role: string }; demo: boolean } };
    expect(loginBody.data.user.id).toBe(account.userId);
    expect(loginBody.data.demo).toBe(true);
    expect(loginBody.data).not.toHaveProperty("token");
    expect(loginResponse.headers.get("set-cookie")).toBeNull();

    if (account.userId === "user-vis-01") {
      const personalDashboard = await getVisitorDashboard(request("/dashboard/visitor", loginBody.data.user.id));
      const managementDashboard = await getOperationsDashboard(request("/dashboard/overview", loginBody.data.user.id));
      expect(personalDashboard.status).toBe(200);
      expect(managementDashboard.status).toBe(403);
    } else {
      const dashboard = await getOperationsDashboard(request("/dashboard/overview", loginBody.data.user.id));
      expect(dashboard.status).toBe(200);
    }
  });

  it("keeps demo logout stateless and cookie-free", async () => {
    const response = await logoutDemo();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, data: { loggedOut: true } });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("continues to serve the operations overview to authorized non-visitor roles", async () => {
    const response = await getOperationsDashboard(request("/dashboard/overview?range=30d", "user-gm-01"));
    expect(response.status).toBe(200);
    const body = await response.json() as { data: { kpis: { totalVisitors: number } } };
    expect(body.data.kpis.totalVisitors).toBeGreaterThan(0);
  });
});

it("does not let a sales supervisor request another supervisor's visitor in the overview", async () => {
  const ownSupervisor = "user-sup-01";
  const otherVisitor = demoStore.data.users.find(user => user.role === "visitor" && user.supervisorId !== ownSupervisor)!;
  const response = await getOperationsDashboard(request(`/dashboard/overview?visitor_id=${otherVisitor.id}`, ownSupervisor));
  expect(response.status).toBe(200);
  const body = await response.json() as { data: { kpis: { totalVisitors: number; todaySales: number }; recentOrders: unknown[] } };
  expect(body.data.kpis.totalVisitors).toBe(0);
  expect(body.data.kpis.todaySales).toBe(0);
  expect(body.data.recentOrders).toEqual([]);
});
