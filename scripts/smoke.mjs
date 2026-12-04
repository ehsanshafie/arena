#!/usr/bin/env node
// HTTP smoke suite — dependency-free end-to-end check against a RUNNING server.
// NOT a browser E2E replacement (Playwright is blocked in this sandbox: browser CDNs unreachable).
// Covers: auth, auth-gating, core list envelopes, custom report math rows, template create→delete self-clean.
// Usage: npm run smoke           (defaults to http://127.0.0.1:3000)
//        BASE=http://host:port npm run smoke
const BASE = (process.env.BASE ?? "http://127.0.0.1:3000").replace(/\/$/, "");
let failures = 0;
const ok = (name, cond, extra = "") => {
  const pass = !!cond;
  console.log(`${pass ? "✓" : "✗"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!pass) failures++;
};
const j = (r) => r.json().catch(() => null);

const loginRes = await fetch(`${BASE}/api/v1/auth/login`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: "gm@cheraghestan.ir", password: "demo1234" }),
});
const login = await j(loginRes);
const demoUserId = login?.data?.user?.id;
ok("login (gm) selects the demo account", loginRes.status === 200 && demoUserId === "user-gm-01" && !login?.data?.token);
const H = { "x-demo-user-id": demoUserId ?? "", "content-type": "application/json" };
const dashboard = await fetch(`${BASE}/api/v1/dashboard/overview?range=today`, { headers: H });
ok("selected demo identity reaches protected dashboard", dashboard.status === 200, `HTTP ${dashboard.status}`);

// unauthenticated ⇒ 401 UNAUTHENTICATED (never 200/500)
const unauth = await fetch(`${BASE}/api/v1/reports/custom`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const unauthBody = await j(unauth);
ok("unauthenticated /reports/custom ⇒ 401 UNAUTHENTICATED", unauth.status === 401 && unauthBody?.error?.code === "UNAUTHENTICATED");

// core list endpoints: HTTP 200 + envelope success + array payload
for (const [label, path] of [
  ["visitors list", "/api/v1/visitors?per_page=5"],
  ["customers list", "/api/v1/customers?per_page=5"],
  ["orders list", "/api/v1/orders?per_page=5"],
  ["visits list", "/api/v1/visits?per_page=5"],
  ["promotions list", "/api/v1/promotions"],
  ["geofence", "/api/v1/geofence"],
  ["report templates", "/api/v1/report-templates"],
]) {
  const r = await fetch(`${BASE}${path}`, { headers: H });
  const b = await j(r);
  ok(label, r.status === 200 && b?.success === true, `HTTP ${r.status}`);
}

// custom report: rows carry both orders and value; window is respected by construction
const rep = await fetch(`${BASE}/api/v1/reports/custom`, { method: "POST", headers: H, body: JSON.stringify({ metric: "sales", dimension: "day", days: 7 }) });
const repBody = await j(rep);
ok("custom report returns rows with orders+value", rep.status === 200 && Array.isArray(repBody?.data?.rows) && repBody.data.rows.length > 0 && repBody.data.rows.every(r => typeof r.value === "number" && typeof r.orders === "number"), `${repBody?.data?.rows?.length ?? 0} rows`);

// template create → list contains it → delete → list clean (self-cleaning roundtrip)
const name = `smoke-template-${Date.now()}`;
const created = await fetch(`${BASE}/api/v1/report-templates`, { method: "POST", headers: H, body: JSON.stringify({ name, metric: "orders", dimension: "visitor", days: 7 }) });
const createdBody = await j(created);
const tplId = createdBody?.data?.id;
ok("report template create", (created.status === 201 || created.status === 200) && !!tplId, tplId ?? "no id");
if (tplId) {
  const list = await j(await fetch(`${BASE}/api/v1/report-templates`, { headers: H }));
  ok("template appears in list", Array.isArray(list?.data) && list.data.some(t => t.id === tplId));
  const del = await fetch(`${BASE}/api/v1/report-templates?id=${encodeURIComponent(tplId)}`, { method: "DELETE", headers: H });
  const delBody = await j(del);
  ok("template delete (owner) ⇒ success", del.status === 200 && delBody?.data?.deleted === true);
  const list2 = await j(await fetch(`${BASE}/api/v1/report-templates`, { headers: H }));
  ok("template gone after delete", Array.isArray(list2?.data) && !list2.data.some(t => t.id === tplId));
}

// login throttle page still reachable (UI shell)
const home = await fetch(`${BASE}/login`);
ok("/login renders", home.status === 200);
const logoutRes = await fetch(`${BASE}/api/v1/auth/logout`, { method: "POST" });
const logoutBody = await j(logoutRes);
ok("logout is cookie-free and succeeds", logoutRes.status === 200 && logoutBody?.data?.loggedOut === true && !logoutRes.headers.has("set-cookie"));

console.log(failures === 0 ? "\nSMOKE ✓ all checks passed" : `\nSMOKE ✗ ${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
