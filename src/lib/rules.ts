// Automation rules engine — pure, deterministic, unit-tested.
//
// Design honesty notes:
//  - Evaluation is LAZY and demo-scoped: the API evaluates rules on read/write boundaries
//    (notifications feed polls) and persists firings as real notifications. There is no
//    background scheduler in this demo; in production this runs in a worker/cron.
//  - Cooldown is computed from persisted notifications carrying `ruleId`+`entityId`, so it
//    survives reloads and cannot double-fire inside the window.
//  - Quiet hours suppress firing entirely for that evaluation pass (not queued).
//  - Rules never mutate business data; they only surface notifications for humans to act on.
import { detectStops, DEFAULT_STOP_RULE } from "./geo-intel";
import { RULE_TRIGGER_LABELS, type AutomationRule, type AppNotification, type DemoDataset, type NotificationCategory, type RuleTrigger } from "./types";

export interface RuleFiring {
  ruleId: string; ruleName: string; trigger: RuleTrigger;
  category: NotificationCategory;
  title: string; body: string;
  priority: "low" | "medium" | "high";
  entityType: string; entityId: string;
  /** cooldown key — same rule+entity within `cooldownMin` suppresses re-firing */
  dedupeKey: string;
  createdAt: string;
}

const TRIGGER_CATEGORY: Record<RuleTrigger, NotificationCategory> = {
  stale_gps: "gps_unavailable",
  long_stop: "long_stop",
  missed_visit: "missed_visit",
  pending_approval_hours: "order_approval",
  customer_inactive_days: "customer_inactive",
  credit_exceeded: "credit_exceeded",
  overdue_followup_days: "task_overdue",
};

const severityPriority = (sev: AutomationRule["severity"]): RuleFiring["priority"] =>
  sev === "high" ? "high" : sev === "medium" ? "medium" : "low";

const inQuietHours = (now: Date, quiet: AutomationRule["quietHours"]): boolean => {
  if (!quiet) return false;
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const from = toMin(quiet.from), to = toMin(quiet.to);
  if (from == null || to == null) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  return from <= to ? cur >= from && cur < to : cur >= from || cur < to; // overnight window supported
};

const minutesAgo = (now: Date, isoTs: string | null | undefined): number | null => {
  if (!isoTs) return null;
  const t = Date.parse(isoTs);
  return Number.isFinite(t) ? (now.getTime() - t) / 60000 : null;
};

const daysBetween = (now: Date, isoTs: string | null | undefined): number | null => {
  const m = minutesAgo(now, isoTs);
  return m == null ? null : m / 1440;
};

const firing = (rule: AutomationRule, now: Date, entityType: string, entityId: string, body: string): RuleFiring => ({
  ruleId: rule.id, ruleName: rule.name, trigger: rule.trigger,
  category: TRIGGER_CATEGORY[rule.trigger],
  title: `${RULE_TRIGGER_LABELS[rule.trigger]} — ${rule.name}`,
  body,
  priority: severityPriority(rule.severity),
  entityType, entityId,
  dedupeKey: `${rule.id}:${entityType}:${entityId}`,
  createdAt: now.toISOString(),
});

/** Evaluate all enabled rules against a dataset snapshot. Pure — the caller decides what to persist. */
export function evaluateRules(ds: DemoDataset, now: Date = new Date()): RuleFiring[] {
  const out: RuleFiring[] = [];
  for (const rule of ds.automationRules) {
    if (!rule.enabled) continue;
    if (inQuietHours(now, rule.quietHours)) continue;

    switch (rule.trigger) {
      case "stale_gps": {
        const latest = new Map<string, string>();
        for (const r of ds.locations) {
          const cur = latest.get(r.visitorId);
          if (!cur || r.ts > cur) latest.set(r.visitorId, r.ts);
        }
        for (const u of ds.users) {
          if (u.role !== "visitor" || u.status === "shift_completed") continue;
          const last = latest.get(u.id);
          const age = minutesAgo(now, last);
          if (age == null || age > rule.threshold) {
            out.push(firing(rule, now, "visitor", u.id,
              age == null ? `ویزیتور ${u.name} هیچ داده مکانی ثبت نکرده است.` : `آخرین موقعیت ویزیتور ${u.name} حدود ${Math.round(age)} دقیقه پیش ثبت شده (آستانهٔ قاعده: ${rule.threshold} دقیقه).`));
          }
        }
        break;
      }
      case "long_stop": {
        const byVisitor = new Map<string, typeof ds.locations>();
        for (const r of ds.locations) {
          const arr = byVisitor.get(r.visitorId) ?? [];
          arr.push(r); byVisitor.set(r.visitorId, arr);
        }
        for (const [visitorId, recs] of byVisitor) {
          const stops = detectStops(recs, { ...DEFAULT_STOP_RULE, minDurationSec: rule.threshold * 60 });
          for (const stop of stops) {
            const startAge = minutesAgo(now, stop.startTs);
            // only surface recent stops (last 24h) — demo history shouldn't re-alert forever
            if (startAge != null && startAge < 24 * 60 && stop.durationSec >= rule.threshold * 60) {
              out.push(firing(rule, now, "stop", `${visitorId}:${stop.startTs}`,
                `توقف حدود ${Math.round(stop.durationSec / 60)} دقیقه‌ای برای ویزیتور ${ds.users.find(u => u.id === visitorId)?.name ?? visitorId} شناسایی شد (اطمینان: ${stop.confidence === "high" ? "بالا" : stop.confidence === "medium" ? "متوسط" : "پایین"}).`));
            }
          }
        }
        break;
      }
      case "missed_visit": {
        const pending = ds.visits.filter(v => { const age = minutesAgo(now, v.plannedAt); return (v.status === "planned" || v.status === "assigned") && age != null && age > rule.threshold; });
        for (const v of pending) {
          out.push(firing(rule, now, "visit", v.id, `ویزیت برنامه‌ریزی‌شده از ${Math.round(minutesAgo(now, v.plannedAt)!)} دقیقه پیش شروع نشده است (آستانه: ${rule.threshold} دقیقه).`));
        }
        break;
      }
      case "pending_approval_hours": {
        const pending = ds.orders.filter(o => o.status === "pending_approval" && (minutesAgo(now, o.createdAt) ?? 0) / 60 > rule.threshold);
        for (const o of pending) {
          out.push(firing(rule, now, "order", o.id, `سفارش ${o.code} بیش از ${rule.threshold} ساعت منتظر تأیید مانده است.`));
        }
        break;
      }
      case "customer_inactive_days": {
        const lastOrder = new Map<string, string>();
        for (const o of ds.orders) {
          const cur = lastOrder.get(o.customerId);
          if (!cur || o.createdAt > cur) lastOrder.set(o.customerId, o.createdAt);
        }
        for (const c of ds.customers) {
          if (c.status !== "active") continue;
          const last = lastOrder.get(c.id);
          const days = daysBetween(now, last ?? c.createdAt);
          if (days != null && days > rule.threshold) {
            out.push(firing(rule, now, "customer", c.id,
              `مشتری ${c.name} ${Math.round(days)} روز است سفارشی ثبت نکرده (آستانه: ${rule.threshold} روز).`));
          }
        }
        break;
      }
      case "credit_exceeded": {
        for (const c of ds.customers) {
          if (c.status === "inactive") continue;
          if (c.creditLimit > 0 && c.outstandingBalance > c.creditLimit) {
            out.push(firing(rule, now, "customer", c.id,
              `ماندهٔ بدهکار ${c.name} از سقف اعتبار عبور کرده است.`));
          }
        }
        break;
      }
      case "overdue_followup_days": {
        for (const t of ds.tasks) {
          if (t.status === "done") continue;
          const days = daysBetween(now, t.dueDate);
          if (days != null && days > rule.threshold) {
            out.push(firing(rule, now, "task", t.id,
              `وظیفهٔ «${t.title}» بیش از ${Math.round(days)} روز از سررسید گذشته و هنوز باز است.`));
          }
        }
        break;
      }
    }
  }
  return out;
}

/** Drop firings already covered by a persisted notification inside the cooldown window. */
export function applyCooldown(firings: RuleFiring[], existing: AppNotification[], rules: AutomationRule[], now: Date = new Date()): RuleFiring[] {
  const byId = new Map(rules.map(r => [r.id, r]));
  return firings.filter(f => {
    const rule = byId.get(f.ruleId);
    const cooldownMs = (rule?.cooldownMin ?? 60) * 60_000;
    return !existing.some(n => n.ruleId === f.ruleId && n.entityId === f.entityId && (now.getTime() - Date.parse(n.createdAt)) < cooldownMs);
  });
}
