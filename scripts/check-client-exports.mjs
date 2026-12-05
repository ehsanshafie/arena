#!/usr/bin/env node
// ─── Guard: a client chunk must never read a member its module does not export ───
// Turbopack's esm interop yields `undefined` for an export the module does not declare —
// no build error. That is exactly how the attendance settings card died in the browser:
//     TypeError: Cannot read properties of undefined (reading 'Sat')
// (`WEEKDAY_LABELS[day]` with the shared module not exporting that name in the served chunk).
//
// This script fetches the chunks the dev server actually serves, reads every module's export
// table, and checks every imported-member access against it.
//
//   node scripts/check-client-exports.mjs            (dev server on :3000)
//   BASE_URL=… CHECK_PAGES=/settings,/commissions node scripts/check-client-exports.mjs
const base = process.env.BASE_URL ?? "http://localhost:3000";
const pages = (process.env.CHECK_PAGES ?? "/settings,/attendance,/commissions,/commission-grades,/dashboard").split(",");

/** `[project]/src/lib/x.ts [app-client] (ecmascript) <locals>` → `src/lib/x.ts` */
const modulePath = raw => raw.replace(/^\[project\]\//, "").split(" [")[0].trim();

const fetchText = async url => {
  const response = await fetch(url.startsWith("http") ? url : base + url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
};

const chunkUrls = new Set();
for (const page of pages) {
  const html = await fetchText(page);
  for (const match of html.matchAll(/\/_next\/static\/chunks\/[^"']+\.js/g)) chunkUrls.add(match[0]);
}
const sources = new Map();
for (const url of chunkUrls) sources.set(url, await fetchText(url));

/** alias → module path, from `alias = ctx.i("[project]/…")` pairs in the chunk source. */
const importsOf = code => {
  const pairs = [];
  const pattern = /([A-Za-z_$][\w$]*)\s*=\s*(?:__turbopack_context__|[A-Za-z_$][\w$]*)\.i\(\s*\\?"(\[project][^"\\]+)\\?"\s*\)/g;
  for (const match of code.matchAll(pattern)) pairs.push([match[1], modulePath(match[2])]);
  return pairs;
};

/** Export names of the module registered under `path` (the registration is `"<path>…",((ctx)=>…)`). */
const exportsOf = (code, path) => {
  const names = new Set();
  const pattern = new RegExp(`${escapeRegExp(path)}[^"]*"\\s*,\\s*\\(`, "g");
  for (const match of code.matchAll(pattern)) {
    const window = code.slice(match.index, match.index + 12000);
    const table = window.match(/\.s\(\[([\s\S]{0,9000}?)\]\)/);
    if (!table) continue;
    for (const pair of table[1].matchAll(/"([A-Za-z_$][\w$]*)"\s*,\s*(?:\("|\(\)\s*=>|0\s*,)/g)) names.add(pair[1]);
    if (names.size) break;
  }
  return names;
};

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const exportsByPath = new Map();
const problems = [];
let bindings = 0;
let accesses = 0;

for (const [url, code] of sources) {
  for (const [alias, path] of importsOf(code)) {
    if (!path.startsWith("src/")) continue;
    if (!exportsByPath.has(path)) {
      for (const source of sources.values()) {
        const names = exportsOf(source, path);
        if (names.size) { exportsByPath.set(path, names); break; }
      }
    }
    const names = exportsByPath.get(path);
    if (!names) continue;
    bindings += 1;
    const access = new RegExp(`${escapeRegExp(alias)}\\["([A-Za-z_$][\\w$]*)"\\]`, "g");
    const seen = new Set();
    for (const match of code.matchAll(access)) {
      const name = match[1];
      if (seen.has(name)) continue;
      seen.add(name);
      accesses += 1;
      if (!names.has(name)) problems.push({ url, name, path });
    }
  }
}

if (problems.length) {
  console.error("✖ a client chunk reads an export its module does not declare:");
  for (const problem of problems) console.error(`  - ${problem.name} ← ${problem.path} (${problem.url})`);
  process.exit(1);
}
if (!bindings) {
  console.error("✖ no import bindings were resolved — the chunk format changed; fix the checker");
  process.exit(2);
}
console.log(`✓ ${accesses} imported-member accesses across ${bindings} bindings (${sources.size} chunks on ${pages.length} pages)`);
