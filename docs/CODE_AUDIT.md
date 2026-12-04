# Cheraghestan Field Sales — Source-Code Audit (CODE_AUDIT)

**Date:** 2026-12-02 (deep audit pass) · **Branch:** `arena/2dc8cb23-arena` · **Scope:** full repository (`src/`, `tests/`, `docs/`, configs)
**Method:** read every source file; compare against `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/UPGRADE_PLAN.md`, `docs/LARAVEL.md`, `docs/REALTIME.md`; run typecheck, lint (real ESLint), unit tests, production build, and HTTP smoke tests against the running app. **The documentation was never used as evidence that something works.**

> **Auth follow-up (2026-12-03):** This audit records the 2026-12-02 token-auth implementation and its test results. Subsequent Arena preview logs showed successful login responses followed by `401` on protected dashboard/notification calls. To remove browser-cookie and cross-worker token handling from this mock-only demo, the current code now selects a known demo user at login and sends `x-demo-user-id` on protected API calls; logout clears client state. This header is forgeable and is **not real authentication**. References below to random tokens, token revocation, cookie behavior, or token-based smoke results are historical and do not describe the current implementation; see `docs/API.md` for the current contract. Follow-up verification: 135 unit tests, typecheck, build, HTTP smoke, and a real headless Chromium login/reload/logout flow all passed; all four demo roles remained on the dashboard with dashboard/notification API `200` responses before and after reload.

## تحلیل داشبورد و گزارش‌ها (دسامبر ۲۰۲۶)

- موتور تحلیلی واحد: `src/lib/analytics.ts` (پنجرهٔ زمانی، فیلترها، سری، بریک‌داون، ماتریس، پیش‌بینی، RFM، هوش انبار) + `src/lib/analytics-service.ts` (payload داشبورد/گزارش). هر دو صفحه از همین هسته می‌خوانند تا اعداد داشبورد و گزارش هیچ‌گاه واگرا نشوند.
- API: `GET /analytics/dashboard` و `GET /analytics/reports` (فیلتر یکسان، `403` برای ویزیتور، محدودسازی سرپرست در سرور).
- UI: `src/components/analytics/{charts,FilterBar}.tsx` — KPI با sparkline و مقایسهٔ دوره، روند + پیش‌بینی + brush، قیف، heatmap روز×ساعت، رادار تیمی، دونات پرداخت، پارتو، treemap، RFM scatter، ماتریس دوبعدی، کارت امتیاز تیم، هوش انبار/مشتری، بینش‌های قاعده‌محور، نماهای ذخیره‌شده، خروجی CSV/چاپ، جدول عددی `details` برای دسترسی‌پذیری.
- دادهٔ نمایشی (seed v11): ویزیت‌های تاریخی ۱۵–۸۹ روز قبل و سفارش‌های مشتق از آن‌ها، حجم سفارش متناسب با قیمت کالا، و یک مشتری بدون برنامهٔ آینده برای تست پلنر. `computeDashboard` قدیمی و تست‌هایش دست‌نخورده‌اند.
- تست‌ها: `tests/analytics.test.ts` (۱۰ تست واحد: پنجره‌ها، فیلترها، سری/بریک‌داون، payloadها، پیش‌بینی، پارس پارامتر)، `tests/management-dashboard-ui.test.tsx` و `tests/reports-analytics-ui.test.tsx` بازنویسی شدند (۱۰ تست UI).


## Legend

- ✅ **Fully implemented & verified** — code exists and is exercised by build/tests/HTTP smoke.
- 🟡 **Implemented but incomplete / demo-grade** — works with explicitly labelled limitations.
- 🟠 **Demo-only** — must not be mistaken for production behavior.
- 📄 **Documentation-only** — described but not implemented.
- ❌ **Broken / incorrectly implemented** — found defect (all → fixed in this pass, see below).
- ⬜ **Missing** — not implemented.

---

## 1) Critical defects found (❌ → fixed in this pass)

| # | Defect (before) | Impact | Fix |
|---|---|---|---|
| C1 | `POST /orders` trusted client `unitPrice` and `discountPct` | Any user could order at price 1 ریال, give themselves 100% discount | Server resolves catalog price; client price ignored. Discount capped per role (visitor 10%, supervisor 30%, GM 100%) → `DISCOUNT_LIMIT_EXCEEDED` 403 |
| C2 | Promotion gifts were taken at face value (`reason: "promotion"`, any productId/qty accepted) | Client could claim any product as a "promotional gift" at catalog price | Server re-runs `evaluatePromotions` on server-priced cart; claimed gift must match an applied promo (product, qty ≤ grant); else `GIFT_NOT_ELIGIBLE` 422 with the engine's reason |
| C3 | Manual gifts had no approval gate | Free gifts of arbitrary qty to anyone | `reason="manual"` requires supervisor/GM role + non-empty reason; `approvedById` recorded on the gift + in the audit activity; visitor → `MANUAL_GIFT_FORBIDDEN` 403 |
| C4 | Demo tokens were enumerable (`demo-token-user-vis-01`) | Anyone could forge any user token | Login now issues 128-bit random tokens held in a module-scoped registry; server restart invalidates sessions; `POST /auth/logout` revokes. Docs still state this is *demo auth*, not Sanctum |
| C5 | No server-side authorization on any mutating route | Client RBAC was the only barrier; any anonymous caller could approve orders, reset demo, edit customers | `requireAuth` / `requirePermission` gates on **every mutating route**: orders (owner-or-manager), approve/reject (orders.approve), customers (customers.manage; visitor path only `customValues`+`addNote`), visits (visitor forced to self; reassign → manager), tasks (owner flips status only, else tasks.manage), territories/routes/visitors/custom-fields/promotions (manage perms), notifications (auth) |
| C6 | Demo reset unauthenticated + always on | Anyone could wipe the demo dataset; unsafe under a real backend | `POST /demo/reset` → GM only (`demo.reset`), and **403 when `DATA_PROVIDER != "mock"`** or `DEMO_RESET_ENABLED=false` |
| C7 | Totals computed with floating-point math (`qty * price * (1 - pct/100)`) | Rounding drift on large orders | Integer Rial math (`src/lib/order-math.ts`), one rounding step per line |
| C8 | Stock never checked nor decremented | Overselling invisible; "available stock" was fiction | Paid items & gifts validated against `products.stock` (409 `INSUFFICIENT_STOCK` / `GIFT_STOCK_INSUFFICIENT`); stock **committed at submit** (and on draft→active / approval), **released on cancel/reject** |
| C9 | Credit limit only a client-side warning | Visitors could book unlimited credit | Server check: payable > (creditLimit − outstandingBalance) ⇒ **409 `CREDIT_LIMIT_EXCEEDED`** for non-managers; GM/supervisor may override and it is recorded in the audit activity. Drafts exempt |
| C10 | Outbox `syncing` state stuck forever after a crash; no backoff; 4xx retried forever; storage failure silent; duplicate flush across tabs | Lost/duplicated orders; infinite retry of doomed payloads | `outbox-core.ts` (pure): lease-based crash recovery (`syncing` → `pending` after 60s lease), exponential backoff (5s→15min cap), failure classification (network/5xx retry; 4xx/validation → `failed`, manual retry only), `MAX_ATTEMPTS=8`, cross-tab lock + BroadcastChannel, storage failure ⇒ `add()` throws and the UI **keeps the form** and shows an explicit error |
| C11 | `detectStops` could emit a "stop" spanning a 3-hour tracking gap | Fabricated continuous presence from two clustered observations | Sessions split at `maxGapMinutes` (default 10); stops never span a gap; merging allowed only within a session. New `splitSessions`/`countClockAnomalies` exports with tests |
| C12 | Missing accuracy treated as decent (`?? 30`); missing speed as zero speed; single opaque quality number | Overstated confidence; misleading "proof" | Missing accuracy ⇒ cannot be `high` (score capped at 70); missing speed is not zero speed; quality now returns a **factor-by-factor breakdown** (`factors[]`, impact points) + `sessionCount` + clock anomalies. Stops carry `reasons[]` |
| C13 | Playback drew one continuous line across no-evidence gaps | Visually fabricated route | Trail split into sessions; gaps get dashed white "no-data" markers and an amber "نشست‌های جداگانه Nگانه" banner; factor breakdown shown under quality card |
| C14 | `DEMO_ACCOUNTS` password checked, but token issued was static; login had no throttling; `DEMO_AUTH_ENABLED=false` unsupported | Brute force + enumeration | 10 attempts / 10 min / IP throttle (in-process, 429 `LOGIN_THROTTLED`); demo auth fully disabled when `DEMO_AUTH_ENABLED=false` or `DATA_PROVIDER≠mock` |
| C15 | `eslint.ignoreDuringBuilds: true`, `next lint` non-functional (no config) | Lint was decorative | Flat `eslint.config.mjs` (next/core-web-vitals + next/typescript), `npm run lint` → **0 errors** (48 warnings kept as non-blocking), `ignoreDuringBuilds: false` — build now enforces lint |
| C16 | `demoStore` wrote non-atomically; corrupt JSON silently reseeded; persistence failures swallowed | Torn files; silent data loss; false "saved" claims | tmp+rename atomic writes; corrupt snapshot moved to `demo-store.corrupt-<ts>.json` before reseed; schema gate (`seedVersion===2` + shape check); `mutate()` **throws** on persist failure (no silent success); persistence disabled when `DATA_PROVIDER≠mock`/`DEMO_STORE_PERSIST=0` |

## 2) Feature classification (current reality)

| Area | Status | Evidence |
|---|---|---|
| Auth (mock identity selection + throttle) | 🟠 Explicitly mock-only and forgeable; 📄 Sanctum = docs | Follow-up browser test: all 4 demo roles login→dashboard/notifications 200, hard reload stays signed in, logout clears local state; HTTP smoke also passes |
| Order API (server authority) | ✅ Verified this pass | Smoke: client `unitPrice:1` ignored → catalog 890000; 50% discount → 403; promotional gift w/o eligibility → 422 `GIFT_NOT_ELIGIBLE`; manual gift → 403/422/approvedById; replay same `clientRequestId` → 200 same order; stock 8200→8197 after order |
| Order math (integer Rials) | ✅ | `src/lib/order-math.ts` + `tests/order-math.test.ts` |
| Promotions & free goods engine | 🟡 Deterministic engine works & is tested; per-order evaluation only | Priority/conflict/expiry/tiers/stackable — `src/lib/promotions.ts`, 13 tests incl. multi-tier, stacking block, explanations |
| Promotions **campaign usage limits / per-customer limits / scoped campaigns** | ✅ | Engine `PromoContext` (usageLimitTotal / usageLimitPerCustomer / customerIds/territoryIds/visitorIds) — real grants counted from `ds.orders[].gifts[].promotionId`; skip reasons `usage_limit`/`customer_limit`/`out_of_scope` with Persian explanations; admin UI caps+scope selectors; 3 new engine tests |
| Promotions admin UI | ✅ (new) | `/promotions` — list/create/edit/duplicate/activate/deactivate/delete(in-use⇒deactivate) + live sample-cart rule preview; GM-only writes (`settings.manage`) |
| Order detail gifts section, list badges | ✅ | `src/app/(app)/orders/[id]/page.tsx`, `orders/page.tsx` |
| Custom fields (definitions as data, builder, runtime card, validation) | 🟡 Engine+UI+validation verified; advanced rules partial | `src/lib/field-defs.ts` + builder + `CustomFieldsCard`; delete-in-use → 409; **conditional visibility/required, min/max, regex, versioning: ⬜** (see §4) |
| GPS intelligence (stops, quality, replay) | 🟡 Correct & explainable now; still demo telemetry | Playback tab + `geo-intel.ts` (session split, factors) — 8 tests |
| Geofence multi-observation engine | ⬜ | Still not implemented. Arrival = visit check-in only |
| Stop reclassification workflow (manager review of stops) | ⬜ | Not implemented; UI explicitly labels stops as "not visits" |
| Offline outbox | ✅ (demo scope) | lease recovery/backoff/classification/lock — async IndexedDB-first backend with verified one-time localStorage→IDB migration (legacy key renamed, never dropped) and localStorage fallback; kinds: `order.create`, `visit.complete`, `customer.note` (wired into orders/visits/customers flows on network failure); **sync center UI** in Settings (queued/failed items, failure class, retry/discard — human decides conflicts) — `offline-outbox.test.ts` (5 tests) + `outbox-core.test.ts` (8 tests). Attachments/file payloads: ⬜ |
| Demo store reliability | ✅ (demo scope) | Atomic writes, corruption quarantine, throw-on-failure; multi-instance sharing ⬜ (by design — single owner; docs say external store required) |
| Provider abstraction (mock↔Laravel switch) | 🟠 Partial | `DATA_PROVIDER` config + timeout + auth header + correlation id + GET-only retry in client; **repository seam defined for the orders slice only** (`infrastructure/repositories/` — interfaces, proven mock impl against the real demo store, inert Laravel impl that throws `LaravelNotConfiguredError` until `LARAVEL_API_BASE_URL` is set, fail-closed factory; 7 tests). **API routes not migrated yet** — they still read `demoStore` directly; no interfaces for other domains (correct: no fake decoupling claim) |
| Server authorization matrix | ✅ on mutating routes (this pass) | Every mutating route gated; GET routes remain readable in demo (documented; Laravel policies are the real boundary) |
| Reports (3 presets + CSV) + builder | ✅ | Presets + CSV; **builder implemented**: «ساخت گزارش سفارشی» tab — metric × dimension × window computed live (`src/lib/report-builder.ts`, 5 tests) + saved templates (`/api/v1/reports/custom`, `/api/v1/report-templates`, demo persistence, owner/GM delete) |
| Customer price lists | ✅ | Tier-aware pricing end-to-end (server authority) — `/orders/new` preview, `/api/v1/orders` re-pricing, `/customers` create with tier; seed v3 |
| Report templates | ✅ (new) | Saved metric×dimension×window combos, owner/GM delete — demo persistence |
| Rule engine (configurable automation) | ✅ (demo-scale) | `src/lib/rules.ts` (pure, tested: 7 tests) + `/api/v1/rules` CRUD (GM-only writes) + Settings → «قواعد و هشدارها»; lazy evaluation on the notifications feed with cooldown dedup from persisted notifications; quiet hours; target roles. **No background scheduler — production needs a worker/Laravel cron** |
| Performance scoring | 🟡 Simple KPI aggregates; configurable weights ⬜ | `src/infrastructure/mock/stats.ts` |
| Visit form builder | ✅ (demo-scale) | `src/lib/visit-forms.ts` + `/api/v1/visit-forms[/{id}]` + `/api/v1/visit-form-responses` + Settings → «فرم گزارش ویزیت» + «فرم گزارش» on visits rows; version-pinned answers (`formVersion`); 7 engine tests |
| Visitor dedicated mobile mode | ⬜ | Layout responsive; no dedicated mode |
| Realtime (Reverb/Echo boundary) | 📄 | docs/REALTIME.md is a contract; no simulated event is shown as live |
| Map tiles | 🟠 documented | Public OSM tiles (demo); production path documented in **docs/MAPS.md** (self-host OpenMapTiles / commercial tile SLA) — not yet contracted or configured |
| Routing engine | 🟡 Geometric demo heuristic, labelled | `RoutingProvider` abstraction exists; geometric provider is labelled non-traffic-aware; production providers (OSRM/Valhalla/Mapbox…) documented in **docs/MAPS.md** — not wired |
| CI | 🟡 Commands documented; workflow file not added | `typecheck && lint && test && build` |

## 3) Security weaknesses (status after fix)

1. ~~Client trusted for all financial inputs~~ → **fixed C1/C2/C7** (server authority; client is preview).
2. Demo identity is **deliberately forgeable**: the mock-only `x-demo-user-id` header selects a known account so browser clients need no cookie/token session. This is safe only for synthetic demo data; **Sanctum + Laravel Policy are required for production** (docs/LARAVEL.md).
3. ~~No server authorization~~ → **fixed C5** (all mutating routes). Residual: GET routes are publicly readable in the demo; Laravel Policies must scope reads by team/territory (documented as REQUIRED).
4. ~~Demo reset wipe~~ → **fixed C6**.
5. ~~Fake persistence success~~ → **fixed C10/C16**.
6. ~~Brute-force login~~ → **fixed C14** (throttle + DEMO_AUTH_ENABLED kill-switch).
7. ~~Lint/build bypass~~ → **fixed C15** (build enforces lint).
8. **Still open (by design / documented):** demo identity is a forgeable custom header, not a security boundary; rate limiting currently covers login only (all routes need edge limits for production); no audit-log table (activity feed is demo-scale); per-tenant isolation N/A in demo.

## 4) Missing functionality (not implemented — do not claim)

- ~~Visit form builder~~ → ✅ implemented: versioned definitions (§4 P9), repeating product/competitor tables, signature capture, GPS questions (real capture + labelled simulated fallback), photo capture, draft answers persisted only on submit
- ~~Automation rule engine~~ → ✅ implemented (see §2). Escalation chains (notify manager when unread) — ⬜ still
- ~~Report builder~~ → ✅ implemented (drill-down to the underlying list remains ⬜: values are aggregates, not clickable to filtered records)
- ~~Geofence arrival/departure engine with hysteresis~~ → ✅ implemented (`src/lib/geo-intel.ts` hysteresis engine; `GET /api/v1/geofence`; map UI + per-stop review; unit-tested — geo-intel.test.ts)
- ~~Stop → confirmed-visit classification workflow~~ → ✅ implemented with reviewer history (`/api/v1/stop-reviews`; PlaybackPanel review UI; manager decision recorded, never auto-promoted to a confirmed visit)
- ~~Customer-specific price lists~~ → ✅ implemented: PriceTier retail/wholesale/key_account; server re-prices from tier (`resolveUnitPrice`); orders/new preview synced; `/customers` POST accepts priceTier; seed v3
- ~~Advanced custom-field capabilities~~ → ✅ implemented (P8: conditional visibility/required, min/max/regex/length, definition versioning, value history, repeating table groups — `field-defs.ts` + tests)
- ~~IndexedDB outbox + sync center~~ → ✅ implemented (see table above). Attachments/file outbox payloads: ⬜
- Automatic conflict resolution (CRDT/merge) — ⬜ **by design**: conflicts are surfaced to the user; no silent merge
- Checked-in Playwright suite — ⬜ **not added**: browser CDNs are unreachable. The auth follow-up did run a one-off real Chromium browser test using npm-hosted tooling (all four roles, reload persistence, dashboard/notifications, logout) and it passed; that temporary harness is not part of the repository. `npm run smoke` remains a separate dependency-free HTTP smoke, not a browser E2E replacement.
- Repository seam for remaining domains (customers/visits/products/…) and full route migration — ⬜ orders slice only, see above
- Next.js 16 upgrade — 🟠 **not performed** (see §7)
- Multi-instance demo persistence (shared store) — 📄 documented as not supported by design

## 5) Performance & bundle

- Production build passes; First Load JS ≈ **103 kB** shared (Next 15.5.29). Largest app chunk: `visitors/[id]` (~312 kB, includes recharts + live map stack) — visible candidate for dynamic-import splitting, **not yet split**.
- maplibre-gl loads via static imports in map components; Playwright-less environment makes measuring interaction latency impossible here; Next build reports per-route sizes (see build log) — used as the baseline.
- No duplicate packages detected in lockfile scan for core libs (single next/react/maplibre/recharts).
- No new heavy dependencies were added in this pass (rule: no deps without concrete reason). `@eslint/eslintrc` is pulled transitively (used by eslint.config.mjs via `FlatCompat` — already present in tree).

## 6) Documentation discrepancies (docs claimed → reality before this pass → now)

| Docs claimed | Reality before | Reality now |
|---|---|---|
| "orders validated server-side; gift values recomputed" | Client prices & arbitrary gifts accepted | True server authority (C1/C2/C7) |
| "idempotent submit (clientRequestId)" | True | Kept + verified (201→200 replay) |
| "server RBAC matrix" | Frontend-only matrix | Enforced on mutating routes (C5) |
| "demo-only auth; Sanctum for prod" | Token = `demo-token-<userId>` (forgeable) | Mock-only `x-demo-user-id` identity selection; intentionally forgeable, throttled login, client-side logout; browser-tested follow-up |
| "offline-safe order creation (localStorage outbox)" | Stuck `syncing`, no backoff, silent storage failure | Lease recovery, backoff, classification, truthful errors (C10) |
| "stop detection ≠ proof; quality scoring" | Stops spanned gaps; accuracy missing = "good"; opaque score | Session split; honest confidence; factor breakdown (C11/C12) |
| "CI: lint+typecheck+tests+build" | Lint bypassed at build; no eslint config | Real lint in build; commands documented |
| "Next.js 16 target" | Installed 15.5.29; 16 not evaluated | Assessment written (§7); **not upgraded** — no fake claim |
| "LaravelApiProvider switch via DATA_PROVIDER" | Skeleton only, direct fetch client | Client hardened (token/timeout/correlation/GET-retry); repository layer ⬜; Laravel integration 📄 |
| "promotions: multi-threshold " | Single threshold only (value promos granted exactly 1) | Quantity/value tiers implemented (deepest qualified wins); stackable=false blocking; explanations everywhere |

## 7) Next.js 16 upgrade assessment (NOT executed — deliberate)

Installed: **Next 15.5.29, React 19.3.1, maplibre-gl 6.20, recharts 3.11, tailwind 3.4, TS 5.9.**
Risks: route-handler caching semantics changed in 16; `next lint` removed (we already migrated to flat eslint CLI); React 19.2+ features assumed; maplibre SSR boundaries; unknown Arena deploy target. Blind upgrade violates the task's own "do not blindly upgrade" rule. **Decision: stay on 15.5.x (latest 15), upgrade in a dedicated pass with full regression suite + deploy-environment confirmation.** Prerequisites: (1) Playwright E2E green, (2) bundle analyzer pass, (3) staged deploy, (4) dependency audit (`npm audit` — see below).

**`npm audit` (2026-12-02):** reports high-severity advisories in dev-tooling transitive deps (see `npm audit` output). No runtime advisory requiring emergency action for this demo; must be triaged before production — **documented, not silently ignored.**

## 8) Test & build evidence (this pass)

- `npm run typecheck` → **0 errors**
- `npm run lint` → **0 errors**, 48 warnings (unused vars etc., non-blocking, listed) — was previously unconfigured/bypassed
- `npx vitest run` → **16 files, 107/107 pass** (order-math, outbox-core, offline-outbox, promotions, geo-intel, field-defs, dataset, routing, permissions, format, stats, report-builder, visit-forms, rules, repositories, …)
- `npm run build` → **✓ Compiled successfully**, 43/43 pages generated, lint enforced
- HTTP smoke (production server, `next start`): see §1 smoke column; forged token 401; login 200; order-create with hostile price → server repriced; 50% discount (visitor cap 10 / supervisor 30) → 403; ineligible gift → 422; manual gift approvedById recorded; stock 8200→8197; logout → token dead; `/demo/reset` 401 anon / 403 supervisor / 200 GM; `/promotions` create 403 supervisor / 201 GM / delete unused 200
- Test residue cleaned via `POST /demo/reset` (GM) after smoke — deterministic seed restored

## 9) Files modified (this pass)

Security: `api/v1/orders/route.ts`, `orders/[id]/route.ts`, `orders/[id]/approve/route.ts`, `orders/[id]/reject/route.ts`, `customers/route.ts`, `customers/[id]/route.ts`, `visits/route.ts`, `visits/[id]/route.ts`, `tasks/[id]/route.ts`, `tasks/route.ts`, `visitors/**`, `territories/**`, `routes/**`, `custom-fields/**`, `notifications/**`, `promotions/**` (+ new `[id]`), `demo/reset/route.ts`, `auth/login/route.ts`, `auth/logout/route.ts` (new), `lib/server-auth.ts` (new), `lib/order-math.ts` (new).
Reliability: `infrastructure/mock/store.ts`, `lib/offline-outbox.ts`, `lib/outbox-core.ts` (new), `infrastructure/api/client.ts`, `components/layout/SyncChip.tsx`, `app/(app)/orders/new/page.tsx`.
GPS: `lib/geo-intel.ts` (rewritten), `components/map/PlaybackPanel.tsx`, `components/ui.tsx` (Badge title).
Promotions: `lib/promotions.ts` (tiers/stackable/explanations), `lib/types.ts`, `app/(app)/promotions/page.tsx` (new), `components/layout/Sidebar.tsx`.
Config/tooling: `eslint.config.mjs` (new), `package.json` (`lint` script), `next.config.ts` (lint enforced), tests ×6.

## 10) Remaining Laravel integration requirements (unchanged, still REQUIRED)

1. Laravel Sanctum auth endpoints + ability/permission seeder mirroring `PERMISSION_MATRIX` (extend: `visits.create`, `gifts.manual`, `orders.credit_override`).
2. Policies for **reads** (visitors: own customers/orders/locations only; supervisors: their territories) — this pass only gates writes.
3. Server re-implementation of order authority (pricing, discount caps, promotion re-evaluation, credit, stock commit/release transaction) — the demo routes now encode the *exact* semantics to port.
4. `order_gifts`, `promotions` (+ tiers, stackable), `customer_field_*` tables per docs/LARAVEL.md; `orders.client_request_id` unique.
5. Idempotency contract for **all** write endpoints (currently only orders).
6. Realtime via Reverb/Echo per docs/REALTIME.md; no simulated event may reach the UI as "live".
7. Edge rate limiting + audit log table (demo activity feed is not an audit trail).
8. Production tile provider with commercial license; OSRM/Valhalla routing service.

## 11) Honest bottom line

This is now a **safer, more truthful demo** — not a production system. Critical financial/auth/persistence/GPS-honesty defects are fixed and *evidenced* (tests + build + HTTP smoke). Completed in the second pass: customer price lists (tier-aware server pricing), promotion campaign usage limits & customer/territory/visitor scope, a configurable automation rule engine (lazy evaluation, cooldown), the full P8 field-rule engine (conditional visibility/required, min/max, regex, definition versioning, value history, repeating table groups), the P9 visit form builder (versioned, signature/GPS/photo), the two known outbox defects (double `attempts` increment on flush; circular `OutboxStatus` import), the geofence engine (hysteresis) with a manager-reviewed stop classification workflow, and the report builder (metric × dimension × window, saved templates), and the IndexedDB outbox with a settings «مرکز همگام‌سازی» (sync center: queue visibility, failure classes, per-item retry/discard, backend indicator, IDB migration with verification) plus `visit.complete`/`customer.note` kinds wired end-to-end. Remaining unimplemented areas are marked ⬜ (Playwright, Next 16, visitor mobile shell, repository interfaces, attachments outbox, automatic conflict merge). No documentation was allowed to claim otherwise.
