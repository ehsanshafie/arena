import { describe, it, expect } from "vitest";
import { evaluateRules, applyCooldown } from "@/lib/rules";
import type { DemoDataset, AutomationRule, AppNotification } from "@/lib/types";

const NOW = new Date("2026-12-02T10:00:00.000Z");

const rule = (over: Partial<AutomationRule> & { trigger: AutomationRule["trigger"] }): AutomationRule => ({
  id: `r-${over.trigger}`, name: `rule ${over.trigger}`, enabled: true,
  threshold: 15, severity: "high", targetRoles: ["general_manager"],
  quietHours: null, cooldownMin: 60,
  createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), demo: true,
  ...over,
});

const ds = (over: Partial<DemoDataset>): DemoDataset => ({
  users: [], territories: [], customers: [], products: [], visits: [], orders: [],
  routes: [], tasks: [], attendance: [], notifications: [], activities: [], locations: [],
  customerFieldGroups: [], customerFieldDefinitions: [], promotions: [], automationRules: [],
  seedVersion: 5, generatedAt: NOW.toISOString(),
  ...over,
}) as DemoDataset;

const notif = (over: Partial<AppNotification>): AppNotification => ({
  id: "n-1", category: "gps_unavailable", title: "t", body: "b", priority: "high",
  createdAt: NOW.toISOString(), read: false, demo: true, ruleId: null, entityId: undefined,
  ...over,
});

describe("rules engine", () => {
  it("stale_gps fires for visitors with no or stale location", () => {
    const d = ds({
      users: [
        { id: "v-old", role: "visitor", name: "قدیمی", phone: "", email: "", title: "", supervisorId: null, territoryIds: [], status: "moving", dailyTarget: 0, hireDate: "", avatarColor: "", initials: "ق" } as never,
        { id: "v-fresh", role: "visitor", name: "تازه", phone: "", email: "", title: "", supervisorId: null, territoryIds: [], status: "moving", dailyTarget: 0, hireDate: "", avatarColor: "", initials: "ت" } as never,
      ],
      locations: [{ visitorId: "v-fresh", ts: new Date(NOW.getTime() - 5 * 60000).toISOString(), lat: 32.65, lng: 51.67, speed: 10, heading: 0 }],
      automationRules: [rule({ trigger: "stale_gps", threshold: 15 })],
    });
    const fired = evaluateRules(d, NOW);
    expect(fired.map(f => f.entityId)).toEqual(["v-old"]);
  });

  it("missed_visit fires only for overdue planned visits", () => {
    const d = ds({
      visits: [
        { id: "vis-late", visitorId: "v-1", customerId: "c-1", plannedAt: new Date(NOW.getTime() - 60 * 60000).toISOString(), startedAt: null, completedAt: null, status: "planned", purpose: "", result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false },
        { id: "vis-done", visitorId: "v-1", customerId: "c-1", plannedAt: new Date(NOW.getTime() - 60 * 60000).toISOString(), startedAt: null, completedAt: null, status: "completed", purpose: "", result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false },
      ],
      automationRules: [rule({ trigger: "missed_visit", threshold: 30 })],
    });
    expect(evaluateRules(d, NOW).map(f => f.entityId)).toEqual(["vis-late"]);
  });

  it("pending_approval_hours fires for orders waiting beyond the threshold", () => {
    const d = ds({
      orders: [
        { id: "o-old", code: "CH-1", customerId: "c-1", visitorId: "v-1", visitId: null, items: [], total: 0, status: "pending_approval", notes: "", gifts: [], paymentMethod: "cash", createdAt: new Date(NOW.getTime() - 5 * 3600000).toISOString(), approvedAt: null, rejectedReason: null },
        { id: "o-new", code: "CH-2", customerId: "c-1", visitorId: "v-1", visitId: null, items: [], total: 0, status: "pending_approval", notes: "", gifts: [], paymentMethod: "cash", createdAt: new Date(NOW.getTime() - 30 * 60000).toISOString(), approvedAt: null, rejectedReason: null },
      ],
      automationRules: [rule({ trigger: "pending_approval_hours", threshold: 4 })],
    });
    expect(evaluateRules(d, NOW).map(f => f.entityId)).toEqual(["o-old"]);
  });

  it("customer_inactive_days uses the latest order per customer", () => {
    const d = ds({
      customers: [
        { id: "c-old", name: "قدیمی", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: null, tags: [], status: "active", outstandingBalance: 0, creditLimit: 0, priceTier: "retail", createdAt: "2026-01-01T00:00:00.000Z", createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
        { id: "c-recent", name: "تازه", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: null, tags: [], status: "active", outstandingBalance: 0, creditLimit: 0, priceTier: "retail", createdAt: "2026-01-01T00:00:00.000Z", createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
      ],
      orders: [{ id: "o1", code: "CH-1", customerId: "c-recent", visitorId: "v-1", visitId: null, items: [], total: 0, status: "approved", notes: "", gifts: [], paymentMethod: "cash", createdAt: new Date(NOW.getTime() - 2 * 86400000).toISOString(), approvedAt: null, rejectedReason: null }],
      automationRules: [rule({ trigger: "customer_inactive_days", threshold: 45 })],
    });
    expect(evaluateRules(d, NOW).map(f => f.entityId)).toEqual(["c-old"]);
  });

  it("credit_exceeded fires only above the limit; overdue_followup_days only for past-due open tasks", () => {
    const d = ds({
      customers: [
        { id: "c-over", name: "عبوری", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: null, tags: [], status: "active", outstandingBalance: 150, creditLimit: 100, priceTier: "retail", createdAt: "2026-01-01T00:00:00.000Z", createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
        { id: "c-ok", name: "سالم", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: null, tags: [], status: "active", outstandingBalance: 50, creditLimit: 100, priceTier: "retail", createdAt: "2026-01-01T00:00:00.000Z", createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null },
      ],
      tasks: [
        { id: "t-late", title: "پیگیری", description: "", visitorId: "v-1", customerId: null, priority: "high", dueDate: new Date(NOW.getTime() - 10 * 86400000).toISOString(), status: "open", createdAt: NOW.toISOString(), completedAt: null },
        { id: "t-done", title: "انجام‌شده", description: "", visitorId: "v-1", customerId: null, priority: "high", dueDate: new Date(NOW.getTime() - 10 * 86400000).toISOString(), status: "done", createdAt: NOW.toISOString(), completedAt: NOW.toISOString() },
      ],
      automationRules: [rule({ trigger: "credit_exceeded", threshold: 0 }), rule({ trigger: "overdue_followup_days", threshold: 7 })],
    });
    const fired = evaluateRules(d, NOW);
    expect(fired.map(f => f.entityId).sort()).toEqual(["c-over", "t-late"]);
  });

  it("quiet hours suppress firing; disabled rules never fire", () => {
    const d = ds({
      automationRules: [
        rule({ trigger: "credit_exceeded", quietHours: { from: "09:00", to: "11:00" } }), // NOW=10:00 inside
        { ...rule({ trigger: "missed_visit" }), enabled: false },
      ],
      customers: [{ id: "c-over", name: "x", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: null, tags: [], status: "active", outstandingBalance: 10, creditLimit: 1, priceTier: "retail", createdAt: "2026-01-01T00:00:00.000Z", createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null }],
      visits: [{ id: "vis", visitorId: "v-1", customerId: "c-1", plannedAt: new Date(NOW.getTime() - 3600000).toISOString(), startedAt: null, completedAt: null, status: "planned", purpose: "", result: null, notes: "", checkIn: null, checkOut: null, orderId: null, followUpRequired: false }],
    });
    expect(evaluateRules(d, NOW)).toHaveLength(0);
  });

  it("cooldown suppresses re-firing within the window against persisted notifications", () => {
    const firings = evaluateRules(ds({
      customers: [{ id: "c-over", name: "x", category: "", contactPerson: "", phones: [], address: "", lat: null, lng: null, territoryId: null, assignedVisitorId: null, tags: [], status: "active", outstandingBalance: 10, creditLimit: 1, priceTier: "retail", createdAt: "2026-01-01T00:00:00.000Z", createdBy: "", notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null }],
      automationRules: [rule({ trigger: "credit_exceeded", threshold: 0, cooldownMin: 60 })],
    }), NOW);
    expect(firings).toHaveLength(1);
    const recent = notif({ ruleId: firings[0].ruleId, entityId: firings[0].entityId, createdAt: new Date(NOW.getTime() - 10 * 60000).toISOString() });
    expect(applyCooldown(firings, [recent], [rule({ trigger: "credit_exceeded", cooldownMin: 60 })], NOW)).toHaveLength(0);
    const old = notif({ ruleId: firings[0].ruleId, entityId: firings[0].entityId, createdAt: new Date(NOW.getTime() - 120 * 60000).toISOString() });
    expect(applyCooldown(firings, [old], [rule({ trigger: "credit_exceeded", cooldownMin: 60 })], NOW)).toHaveLength(1);
  });
});
