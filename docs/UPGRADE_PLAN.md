# Cheraghestan Upgrade Plan — Field Sales & Visitor Management

Audit of the existing codebase (Next.js 15 / React 19 / TS strict / TanStack Query / Zustand / MapLibre / Tailwind) and the phased delivery plan for the enterprise upgrade. **Status legend:** ✅ done · 🟡 delivered as production-usable **demo** (labelled, backend authority pending) · ⬜ planned (not started — no fake buttons shipped).

Last updated: 2026-12-03 (attendance, free OSRM routing, order workflow, and product catalog CRUD pass) · branch `arena/f49cf281-arena` · seed v9

> **v3 deep-audit pass — see [CODE_AUDIT.md](CODE_AUDIT.md) for the authoritative audit.** 16 critical defects found & fixed (server-authoritative orders, atomic demo store, GPS evidence-gap honesty, build-enforced lint); promotion tiers/stacking shipped; 62 tests green. Since then shipped: visit form builder (P9), automation rule engine, report builder (P10/P11), geofence hysteresis engine + stop-review workflow (P5), IndexedDB outbox + sync center. Still ⬜: Playwright, Next 16, repository interfaces, attachments outbox.

## Gap analysis (before this upgrade)

| Area (spec §) | Before | Target |
|---|---|---|
| §2 Iran specifics | Jalali display, FA digits, RTL, ریال/تومان labels, ISO timestamps | ✅ kept & enforced everywhere new; Rial amounts stay ریال internally, units labelled |
| §3 UI/UX | Premium-ish shell: sidebar groups + collapse, topbar (⌘K search, notif bell, Jalali date, breadcrumbs, demo badge) | + Sync/offline indicator, progressive-disclosure patterns, new components below |
| §4 Visitors | Rich profile (stats, tabs, live tab, targets) | + GPS playback tab (§5) — profile otherwise kept |
| §5 GPS intelligence | Live sim + route history list; no replay, no stop detection, no quality scoring | ✅/🟡 **Shipped:** Playback tab (play/pause/1–30x/Jalali timeline/stop seek), road-following movement + dwell stops in seed v2, stop detection + trust scoring (pure, unit-tested), nearest-customer hints, explicit "stop ≠ visit" labelling. ~~geofence multi-observation arrival engine, manual stop reclassification~~ **Shipped:** geofence hysteresis engine + stop-review workflow with reviewer history (P5) |
| §6 Dynamic fields | Hardcoded customer columns only | ✅ **Shipped end-to-end:** data-driven definitions (2 groups, 12 seeded electrical-shop fields), visual builder in Settings (create/edit/reorder/activate), runtime card on customer profile (grouped, progressive disclosure, filled-count), shared client/server validation, `409 FIELD_IN_USE` delete protection, 22 field types |
| §7 Visits | Planned/completed lifecycle + timeline via activities | Kept; unplanned visit flow exists; form-builder for visits = ✅ (P9: versioned definitions, signature/GPS/photo, repeating tables) |
| §8 Orders / §9 commercial | Cart + % discount + draft/submit/approve + approval workflow | ✅/🟡 **Shipped:** promotions & free-goods engine (buy-X-get-Y, value-threshold, brand gift, priority/conflict rules, expiry, "N units left" hints) **8 unit tests**, gifts separated from paid totals everywhere (list/detail/submit), server-recomputed gift valuation, **idempotency keys verified end-to-end** (201 → 200 replay), 6 payment methods, live credit-limit panel + over-limit warning, manual gift only for supervisor/GM + mandatory reason; lifecycle includes submit, approve/reject, processing, complete, cancel, and status history. **Pending:** promotions admin UI (writes), stock reservation for gifts — promotions served read-only at `/promotions` |
| §9 Product catalog | Seeded catalog readable by orders/promotions only; no write UI | ✅ Product list/search/filter with add/edit forms; server validates integer Rials, stock, optional tier prices and case-insensitive unique SKU; writes restricted to GM/operations manager. Products are not deleted to protect order/promotion history. |
| §10 Routes | Route builder used geometric demo optimization | ✅ Wired to free OSRM by default: road distance/time matrix optimizes stop order, actual road geometry is displayed; clearly-labelled demo fallback if OSRM is unavailable. Public endpoint has no SLA/live traffic. |
| §11 Attendance | Read-only simulated visitor records | ✅ Two GPS-validated flows: fixed staff at configured fixed-site geofence and visitors at first/last route stop. Shift, working days, site coordinates, radius, GPS accuracy and timezone are environment-configurable; `.env.example` values are demo defaults to confirm before real use. |
| §12 Tasks / messaging | Kanban + customers | Messaging **provider boundary documented, not faked** (no "sent" claims without provider) |
| §13 Dashboards/reports | Role-based dashboard, 3 report tabs, CSV export | Drill-down from charts = ⬜; report builder = ✅ (metric × dimension × window + saved templates; drill-down to filtered lists still ⬜) |
| §14 Alerts/automation | 11 categories + priority + mark-read; rules hardcoded in detection points | Configurable rules engine = ✅ (lazy evaluation, cooldown, Settings «قواعد و هشدارها»); notifications API kept |
| §15 Permissions/audit | Client-side RBAC matrix (3 roles), approval workflow | 🟡 Gift/discount permission gates; server authority = Laravel Policy (docs/LARAVEL.md); audit activities feed exists |
| §16 Stack | Tailwind, lucide, RHF, Zod, TanStack Query/Table, Zustand, Recharts, MapLibre, Vitest | Kept — **no AG Grid** (TanStack Table sufficient); **no new deps required** except none |
| §17 API-first/Laravel | `/api/v1` envelope, `LaravelApiProvider` skeleton, DATA_PROVIDER switch, docs | Kept; new endpoints follow same contract; outbox dedupes server-side via clientRequestId |
| §18 Offline | None | 🟡 **Shipped:** Outbox (localStorage) with explicit states, auto-flush on `online` events, topbar SyncChip with retry, idempotent replay via server dedupe, explicit "saved locally" toast — never fakes success. **Shipped:** IndexedDB-first outbox + settings «مرکز همگام‌سازی» (retry/discard, failure classes). **Pending:** attachments payloads, automatic conflict merge (by design: user decides), service-worker read-through cache |
| §19 Demo data | 150 customers / 12 visitors, deterministic seed | seedVersion→v8 (bump in `seed-version.ts` + migration/gate via `isSaneDataset`): product **brands**, customer **credit limits**, **custom-field values**, **3 promotions** (+1 expired for testing), **road-following GPS + dwell stops** |
| §20 Edge cases (updated) | — | Handled now: double submit (idempotency), expired/conflicted promotions, field deleted-while-in-use (blocked → deactivate), no-GPS customers (already supported), price/promo drift → gift prices recomputed server-side at POST time |
| §21 Visitor workspace | Manager density everywhere; `/orders/new` usable on desktop | 🟡 Order workspace pending-sync states + gifts/discounts obvious; dedicated mobile shell = ⬜ (layout already responsive; full visitor mode ⬜) |
| §22 Tests | was 18 Vitest | Now **107 Vitest / 16 files** (promotions, geo-intel, field-defs, outbox-core, offline-outbox, report-builder, visit-forms, rules, repositories, routing, permissions, …) |
| §23 Phased delivery | — | This document; each phase builds & stays green |

## Phase delivery map (current)

- **Phase 1 Foundation** — ✅ visual system + topbar **SyncChip** (offline/pending/failed states), applied this pass.
- **Phase 2 Customer & visitor intelligence** — ✅ custom fields end-to-end (builder in Settings, runtime card, validation) · ✅ GPS playback + stops + trust score (this pass). Visit form-builder ✅ (P9).
- **Phase 3 Orders & commercial** — ✅ free-goods engine + gifts in API/UI (list/detail/submit), payment methods, credit warnings, idempotency (this pass). Promotions admin UI ⬜ (seeded via `PROMOTIONS`, served read-only at `/promotions`).
- **Phase 4 GPS & maps** — ✅ playback + stops + trust scoring + plausible demo movement; ✅ attendance geofences for fixed staff and route visitors; ✅ free OSRM road routing with explicit geometric fallback.
- **Phase 5 Management intelligence** — ✅ rule engine + report builder shipped. Chart drill-down ⬜ (values are aggregates; not yet clickable to filtered lists).
- **Phase 6 Reliability & integration** — ✅ outbox hardened (backoff/classification/lease/cross-tab lock) + **IndexedDB persistence with verified legacy migration** + `visit.complete`/`customer.note` kinds + settings «مرکز همگام‌سازی» (per-item retry/discard) + server dedupe (clientRequestId) + honest sync labelling. Playwright E2E ⬜ (browser CDNs unreachable here — `npm run smoke` HTTP suite added as CI-friendly interim, 15 checks green), repository seam ✅ orders slice (rest ⬜), attachments payloads, PWA ⬜.

## Explicit decisions

1. **No fake integrations.** SMS/WhatsApp/accounting/Isabell: adapter boundaries documented; UI never claims a message was sent.
2. **Backend remains authority in production.** Frontend previews price/gift math; `/api/v1/orders` recomputes gift values from the product master at submit.
3. **Custom fields are data, never columns.** Definitions live in the demo store (`customerFieldDefinitions`), values on the customer (`customValues`) — zero schema changes per field.
4. **Demo GPS is labelled simulation** everywhere it appears.
5. **محدودیت‌ها و ریسک‌ها:** browser storage used for outbox (localStorage) — suitable for demo-scale payloads (orders); large attachments need IndexedDB (⬜).
