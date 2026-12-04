// Server-side rule evaluation: evaluates pure engine output, applies cooldown against
// persisted notifications, and stores firings as real notifications. Used by the
// notifications feed (lazy evaluation) and available to a future worker/Laravel scheduler.
import crypto from "node:crypto";
import { demoStore } from "@/infrastructure/mock/store";
import { evaluateRules, applyCooldown } from "./rules";
import type { AppNotification } from "./types";

const MAX_FIRINGS_PER_PASS = 25;

/** Idempotent within cooldown windows. Returns the number of notifications created.
 *  Writes ONLY when at least one firing survives cooldown — plain reads stay read-only. */
export function runRuleEvaluation(now: Date = new Date()): number {
  const ds = demoStore.data;
  const candidates = applyCooldown(evaluateRules(ds, now), ds.notifications, ds.automationRules, now)
    .slice(0, MAX_FIRINGS_PER_PASS);
  if (candidates.length === 0) return 0;
  let created = 0;
  demoStore.mutate(dsInner => {
    // re-check cooldown inside the mutation (another pass may have raced us)
    const fresh = applyCooldown(candidates, dsInner.notifications, dsInner.automationRules, now);
    for (const f of fresh) {
      const notif: AppNotification = {
        id: `notif-${crypto.randomUUID()}`,
        category: f.category, title: f.title, body: f.body,
        priority: f.priority, createdAt: f.createdAt, read: false,
        entityType: f.entityType, entityId: f.entityId, demo: true, ruleId: f.ruleId,
      };
      dsInner.notifications.unshift(notif);
      created++;
    }
  });
  return created;
}
