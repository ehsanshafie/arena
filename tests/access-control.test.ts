import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { demoStore } from "@/infrastructure/mock/store";
import {
  ACCESS_FEATURE_KEYS, ACCESS_MODULES, ACCESS_SUBJECT_ROLES, defaultAccessControlState,
  describeLevels, diffLevels, effectiveLevels, featureForPath, levelRank, normalizeLevels,
  overrideCount, resolveLevel, roleBaseline, sanitizeLevels,
  type AccessControlState,
} from "@/lib/access-control";
import { hasAccess } from "@/lib/permissions";
import { hasPermission } from "@/lib/server-auth";
import { GET as getAccess, PATCH as patchRole, POST as postUser } from "@/app/api/v1/access-levels/route";
import { POST as createCustomer } from "@/app/api/v1/customers/route";
import { GET as listVisitors } from "@/app/api/v1/visitors/route";
import { GET as getCustomer } from "@/app/api/v1/customers/[id]/route";

const snapshot: AccessControlState = structuredClone(demoStore.data.accessControl ?? defaultAccessControlState());

beforeEach(() => { demoStore.data.accessControl = structuredClone(snapshot); });
afterEach(() => { demoStore.data.accessControl = structuredClone(snapshot); });

const request = (path: string, userId: string | null, method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost/api/v1${path}`, {
    method,
    headers: { ...(userId ? { "x-demo-user-id": userId } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

describe("access-level catalog", () => {
  it("defines a level for every feature in every configurable role baseline", () => {
    const state = defaultAccessControlState();
    for (const role of ACCESS_SUBJECT_ROLES) {
      const baseline = roleBaseline(role, state);
      expect(Object.keys(baseline).sort()).toEqual([...ACCESS_FEATURE_KEYS].sort());
      expect(Object.values(baseline).every(level => ["none", "view", "edit"].includes(level))).toBe(true);
    }
  });

  it("keeps feature keys unique across modules", () => {
    const keys = ACCESS_MODULES.flatMap(module => module.features.map(f => f.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives the visitor baseline no admin/settings/approval powers but full day-to-day field work", () => {
    const baseline = roleBaseline("visitor");
    expect(baseline.settings).toBe("none");
    expect(baseline.customer_ledger).toBe("none");
    expect(baseline.order_approve).toBe("none");
    expect(baseline.my_day).toBe("view");
    expect(baseline.visits).toBe("edit");
    expect(baseline.order_create).toBe("edit");
  });

  it("ranks levels and enforces edit ⊃ view", () => {
    expect(levelRank("none")).toBeLessThan(levelRank("view"));
    expect(levelRank("view")).toBeLessThan(levelRank("edit"));
  });

  it("resolves overrides above the role baseline and normalizes stored values", () => {
    const state: AccessControlState = {
      defaults: { sales_supervisor: { ...roleBaseline("sales_supervisor"), orders: "view" }, visitor: roleBaseline("visitor") },
      overrides: { "user-vis-01": { orders: "edit", bogus_key: "edit" as never } },
      updatedAt: null, updatedBy: null,
    };
    expect(resolveLevel("sales_supervisor", "user-sup-01", "orders", state)).toBe("view");
    expect(resolveLevel("visitor", "user-vis-01", "orders", state)).toBe("edit");
    expect(resolveLevel("visitor", "user-vis-02", "orders", state)).toBe("view");
    expect(effectiveLevels("visitor", "user-vis-01", state).orders).toBe("edit");
    expect(resolveLevel("visitor", "user-vis-01", "not_a_feature", state)).toBe("none");
    expect(overrideCount("visitor", "user-vis-01", state)).toBe(1);
  });

  it("drops unknown keys and invalid levels from client payloads", () => {
    const clean = sanitizeLevels({ orders: "edit", hacker: "edit", reports: "superuser" }, {});
    expect(clean).toEqual({ orders: "edit" });
    expect(normalizeLevels(undefined, { orders: "view" })).toEqual({ orders: "view" });
  });

  it("maps routes to features, including the visitor-specific day view", () => {
    expect(featureForPath("/customers/c-1")).toBe("customers_list");
    expect(featureForPath("/settings")).toBe("settings");
    expect(featureForPath("/dashboard")).toBe("operations_dashboard");
    expect(featureForPath("/dashboard", "visitor")).toBe("my_day");
    expect(featureForPath("/unknown")).toBeNull();
  });

  it("summarises and diffs matrices", () => {
    const before = roleBaseline("visitor");
    const after = { ...before, orders: "none" as const };
    const diff = diffLevels(before, after);
    expect(diff).toHaveLength(1);
    expect(diff[0]).toMatchObject({ key: "orders", from: "view", to: "none" });
    const summary = describeLevels(before);
    expect(summary.total).toBe(ACCESS_FEATURE_KEYS.length);
    expect(summary.hidden + summary.view + summary.edit).toBe(summary.total);
  });
});

describe("permission bridge", () => {
  it("denies a static-matrix permission when the feature is configured as hidden", () => {
    expect(hasPermission("visitor", "tasks.manage")).toBe(true);
    demoStore.data.accessControl.defaults.visitor.tasks = "view";
    expect(hasPermission("visitor", "tasks.manage")).toBe(false);
    expect(hasPermission("visitor", "tasks.manage", "user-vis-01")).toBe(false);
    // supervisor unaffected
    expect(hasPermission("sales_supervisor", "tasks.manage")).toBe(true);
  });

  it("grants manage when a role is widened in Settings", () => {
    expect(hasAccess("sales_supervisor", "territories.manage", null, demoStore.data.accessControl)).toBe(false);
    demoStore.data.accessControl.defaults.sales_supervisor.territories = "edit";
    expect(hasAccess("sales_supervisor", "territories.manage", null, demoStore.data.accessControl)).toBe(true);
    // static matrix remains the fallback when no configuration is supplied
    expect(hasAccess("sales_supervisor", "territories.manage")).toBe(false);
  });

  it("never delegates the destructive demo reset", () => {
    demoStore.data.accessControl.defaults.sales_supervisor.data_reset = "edit";
    expect(hasPermission("sales_supervisor", "demo.reset")).toBe(false);
    expect(hasPermission("general_manager", "demo.reset")).toBe(true);
  });
});

describe("access-levels API", () => {
  it("returns the full configuration to the general manager", async () => {
    const res = await getAccess(request("/access-levels", "user-gm-01"));
    expect(res.status).toBe(200);
    const payload = (await res.json()).data;
    expect(payload.canManage).toBe(true);
    expect(payload.people.length).toBeGreaterThan(10);
    expect(payload.state.defaults.visitor).toBeTruthy();
    expect(payload.modules.length).toBe(ACCESS_MODULES.length);
  });

  it("returns only the caller's own levels to a visitor", async () => {
    const res = await getAccess(request("/access-levels", "user-vis-01"));
    const payload = (await res.json()).data;
    expect(payload.scope).toBe("self");
    expect(payload.canManage).toBe(false);
    expect(payload.state).toBeUndefined();
    expect(Object.keys(payload.self).sort()).toEqual([...ACCESS_FEATURE_KEYS].sort());
  });

  it("rejects configuration changes from non-managers", async () => {
    const patch = await patchRole(request("/access-levels", "user-sup-01", "PATCH", { scope: "role", role: "visitor", levels: { orders: "none" } }));
    expect(patch.status).toBe(403);
    const post = await postUser(request("/access-levels", "user-vis-01", "POST", { scope: "user", userId: "user-vis-02", action: "reset" }));
    expect(post.status).toBe(403);
    expect(demoStore.data.accessControl.defaults.visitor.orders).toBe("view");
  });

  it("persists a role baseline patch and rejects stale client versions", async () => {
    const first = await patchRole(request("/access-levels", "user-gm-01", "PATCH", {
      scope: "role", role: "visitor", levels: { reports: "view", customer_ledger: "view" }, version: snapshot.updatedAt ?? "seed",
    }));
    expect(first.status).toBe(200);
    expect(demoStore.data.accessControl.defaults.visitor.reports).toBe("view");
    expect(demoStore.data.accessControl.defaults.visitor.customer_ledger).toBe("view");
    // untouched keys keep their previous value
    expect(demoStore.data.accessControl.defaults.visitor.orders).toBe("view");

    const stale = await patchRole(request("/access-levels", "user-gm-01", "PATCH", {
      scope: "role", role: "visitor", levels: { reports: "none" }, version: "seed",
    }));
    expect(stale.status).toBe(409);
  });

  it("stores a per-user override, then resets it back to the role baseline", async () => {
    const set = await postUser(request("/access-levels", "user-gm-01", "POST", {
      scope: "user", userId: "user-vis-03", action: "set", levels: { orders: "none", customer_ledger: "view" },
    }));
    expect(set.status).toBe(200);
    expect(demoStore.data.accessControl.overrides["user-vis-03"]).toMatchObject({ orders: "none", customer_ledger: "view" });
    expect(overrideCount("visitor", "user-vis-03", demoStore.data.accessControl)).toBeGreaterThan(0);
    // other visitors unaffected
    expect(resolveLevel("visitor", "user-vis-04", "orders", demoStore.data.accessControl)).toBe("view");

    const reset = await postUser(request("/access-levels", "user-gm-01", "POST", { scope: "user", userId: "user-vis-03", action: "reset" }));
    expect(reset.status).toBe(200);
    expect(demoStore.data.accessControl.overrides["user-vis-03"]).toBeUndefined();
    expect(resolveLevel("visitor", "user-vis-03", "orders", demoStore.data.accessControl)).toBe("view");
  });

  it("clears overrides when a role is switched", async () => {
    demoStore.mutate(ds => { ds.accessControl.overrides["user-vis-05"] = { orders: "none" }; });
    const res = await postUser(request("/access-levels", "user-gm-01", "POST", { scope: "user", userId: "user-vis-05", action: "role", role: "sales_supervisor" }));
    expect(res.status).toBe(200);
    expect(demoStore.data.users.find(u => u.id === "user-vis-05")!.role).toBe("sales_supervisor");
    expect(demoStore.data.accessControl.overrides["user-vis-05"]).toBeUndefined();
    demoStore.mutate(ds => { ds.users.find(u => u.id === "user-vis-05")!.role = "visitor"; });
  });
});

describe("server enforcement of configured levels", () => {
  it("blocks a hidden section at the API even for a role that used to have access", async () => {
    const allowed = await listVisitors(request("/visitors", "user-sup-01"));
    expect(allowed.status).toBe(200);

    demoStore.data.accessControl.defaults.sales_supervisor.visitors = "none";
    const blocked = await listVisitors(request("/visitors", "user-sup-01"));
    expect(blocked.status).toBe(403);
  });

  it("turns «فقط نمایش» into rejected writes but keeps reads working", async () => {
    const body = { name: "مشتری آزمایشی دسترسی", category: "فروشگاه برق", contactPerson: "تست", phones: ["09120000001"], address: "اصفهان" };
    const created = await createCustomer(request("/customers", "user-sup-01", "POST", body));
    expect(created.status).toBe(201);
    const createdId = (await created.json()).data.id as string;

    demoStore.data.accessControl.defaults.sales_supervisor.customer_create = "view";
    const denied = await createCustomer(request("/customers", "user-sup-01", "POST", { ...body, phones: ["09120000002"] }));
    expect(denied.status).toBe(403);

    const list = await getCustomer(request(`/customers/${createdId}`, "user-sup-01"), { params: Promise.resolve({ id: createdId }) });
    expect(list.status).toBe(200);
    demoStore.mutate(ds => { ds.customers = ds.customers.filter(c => c.id !== createdId); });
  });

  it("hides the customer ledger for visitors by default and reveals it when granted", async () => {
    const customer = demoStore.data.customers[0];
    const hidden = await getCustomer(request(`/customers/${customer.id}`, "user-vis-01"), { params: Promise.resolve({ id: customer.id }) });
    if (hidden.status === 200) {
      const payload = (await hidden.json()).data;
      expect(payload.ledgerVisible).toBe(false);
      expect(payload.outstandingBalance).toBeNull();
    }
    demoStore.data.accessControl.defaults.visitor.customers_list = "edit";
    demoStore.data.accessControl.defaults.visitor.customer_ledger = "view";
    const shown = await getCustomer(request(`/customers/${customer.id}`, "user-vis-01"), { params: Promise.resolve({ id: customer.id }) });
    if (shown.status === 200) {
      const payload = (await shown.json()).data;
      expect(payload.ledgerVisible).toBe(true);
      expect(typeof payload.outstandingBalance).toBe("number");
    }
  });
});
