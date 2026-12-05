// Server-side demo store: deterministic seed + JSON file persistence for mutations.
// Demo changes survive reloads; `resetDemoData()` restores the deterministic seed.
//
// Reliability contract (demo-scale, NOT a production database):
//  - Atomic writes: tmp file + rename (no torn files after a crash).
//  - Corrupted snapshot: moved aside to `demo-store.corrupt-<ts>.json`, dataset re-seeded; never silently discarded.
//  - Schema gate: only snapshots with the current SEED_VERSION and a sane shape load; anything else re-seeds.
//  - Persistence failures THROW (mutate() rejects) — a failed write is never reported as success.
//  - DATA_PROVIDER != "mock" ⇒ persistence disabled entirely (in-memory only); demo routes are expected to be disabled too.
//  - DEMO_STORE_PERSIST=0 disables file writes while keeping the mock dataset.
//  - Single process owns the file. If you run N instances, they MUST NOT share it — use an external store (Laravel).
import fs from "node:fs";
import path from "node:path";
import { generateDataset } from "./generator";
import { defaultAccessControlState, normalizeLevels } from "@/lib/access-control";
import { DEMO_SEED_VERSION } from "./seed-version";
import type { DemoDataset } from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "demo-store.json");
const SEED_VERSION = DEMO_SEED_VERSION; // shared constant — bump in seed-version.ts + add a migration entry

const persistenceEnabled = () =>
  (process.env.DEMO_STORE_PERSIST ?? "1") !== "0" && (process.env.DATA_PROVIDER ?? "mock").toLowerCase() === "mock";

/** Minimal structural validation — catches truncated/foreign JSON before it poisons the demo. */
function isSaneDataset(v: unknown): v is DemoDataset {
  if (!v || typeof v !== "object") return false;
  const d = v as Record<string, unknown>;
  const arrays: (keyof DemoDataset)[] = [
    "users", "territories", "customers", "products", "visits", "orders", "routes", "tasks",
    "attendance", "notifications", "activities", "locations", "customerFieldGroups",
    "customerFieldDefinitions", "catalog", "promotions", "automationRules", "visitFormDefinitions", "visitFormResponses", "stopReviews", "reportTemplates",
    "commissionGrades", "visitorCompensation", "salesTargets", "workLocations",
  ];
  // `attendanceSettings` is an object, not a list — validate its shape separately so a
  // snapshot is never rejected (and silently re-seeded) because of a type mix-up.
  const settingsOk = !!d.attendanceSettings && typeof d.attendanceSettings === "object" && !Array.isArray(d.attendanceSettings);
  return arrays.every(k => Array.isArray(d[k])) && settingsOk && d.seedVersion === SEED_VERSION;
}

/**
 * Fills access-control keys added after a snapshot was written, so an older (but
 * still version-compatible) file never yields undefined levels. Unknown feature keys
 * are dropped and invalid values fall back to the built-in baselines.
 */
function normalizeAccessControl(ds: DemoDataset): DemoDataset {
  const stored = (ds as { accessControl?: Partial<DemoDataset["accessControl"]> }).accessControl;
  const fallback = defaultAccessControlState();
  ds.accessControl = {
    defaults: {
      sales_supervisor: normalizeLevels(stored?.defaults?.sales_supervisor, fallback.defaults.sales_supervisor),
      visitor: normalizeLevels(stored?.defaults?.visitor, fallback.defaults.visitor),
    },
    overrides: Object.fromEntries(
      Object.entries(stored?.overrides ?? {}).map(([userId, levels]) => [userId, normalizeLevels(levels, {})]),
    ),
    updatedAt: typeof stored?.updatedAt === "string" ? stored.updatedAt : null,
    updatedBy: typeof stored?.updatedBy === "string" ? stored.updatedBy : null,
  };
  return ds;
}

/**
 * Versioned migration hook: returns null when migration is impossible (caller re-seeds).
 * v11 → v12: the market catalog + per-customer baskets were introduced. An older snapshot has
 * no `catalog`; we re-seed rather than run a half-migration, because the seed *is* the vocabulary
 * and a customer basket cannot be inferred from orders (it describes goods we never sold).
 */
function migrateSnapshot(raw: unknown): DemoDataset | null {
  if (isSaneDataset(raw)) return normalizeAccessControl(raw);
  return null;
}

class DemoStore {
  private dataset: DemoDataset | null = null;
  /** serializes mutations within this process (sync body, but defensive against future async fns) */
  private queue: Promise<unknown> = Promise.resolve();

  private load(): DemoDataset {
    if (this.dataset) return this.dataset;
    if (persistenceEnabled() && fs.existsSync(DATA_FILE)) {
      try {
        const rawText = fs.readFileSync(DATA_FILE, "utf8");
        const migrated = migrateSnapshot(JSON.parse(rawText));
        if (migrated) { this.dataset = migrated; return migrated; }
        const backup = `${DATA_FILE}.corrupt-${Date.now()}`;
        fs.renameSync(DATA_FILE, backup);
        console.warn(`[demo-store] persisted snapshot failed validation; moved aside to ${path.basename(backup)} and re-seeding`);
      } catch (err) {
        try {
          const backup = `${DATA_FILE}.corrupt-${Date.now()}`;
          fs.renameSync(DATA_FILE, backup);
          console.warn(`[demo-store] persisted snapshot unreadable; moved aside to ${path.basename(backup)} and re-seeding:`, err);
        } catch {
          console.warn("[demo-store] persisted snapshot unreadable and could not be moved aside; re-seeding in memory:", err);
        }
      }
    } else if (persistenceEnabled() && !fs.existsSync(DATA_FILE)) {
      // fresh environment — seed
    } else {
      console.warn("[demo-store] persistence disabled (DATA_PROVIDER!=mock or DEMO_STORE_PERSIST=0) — in-memory dataset only");
    }
    this.dataset = generateDataset();
    try {
      this.persistOrThrow();
    } catch (err) {
      // Fresh seed with no persisted snapshot to protect — degrade to in-memory instead of failing every route.
      // (Mutations, unlike the seed, are never allowed to fail silently.)
      console.warn("[demo-store] could not persist fresh seed; continuing in-memory:", err);
    }
    return this.dataset;
  }

  /** Atomic: write to tmp then rename. Throws on failure — callers must not claim persistence otherwise. */
  private persistOrThrow() {
    if (!this.dataset || !persistenceEnabled()) return;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.dataset), "utf8");
      fs.renameSync(tmp, DATA_FILE); // atomic on POSIX & Windows (same volume)
    } catch (err) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* best effort */ }
      throw new Error(`[demo-store] failed to persist demo snapshot: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  get data(): DemoDataset { return this.load(); }

  mutate<T>(fn: (ds: DemoDataset) => T): T {
    const ds = this.load();
    const result = fn(ds);
    this.persistOrThrow(); // throws on failure — no silent success
    return result;
  }

  /** Async serialization point for future async mutators; proves queued execution in tests. */
  async mutateAsync<T>(fn: (ds: DemoDataset) => T | Promise<T>): Promise<T> {
    const run = this.queue.then(() => this.mutate(fn as (ds: DemoDataset) => T));
    this.queue = run.catch(() => undefined);
    return run as Promise<T>;
  }

  reset(): DemoDataset {
    this.dataset = generateDataset();
    this.persistOrThrow();
    return this.dataset;
  }
}

// Survive Next.js dev HMR module reloads
const g = globalThis as unknown as { __cheraghestanDemoStore?: DemoStore };
export const demoStore = g.__cheraghestanDemoStore ?? (g.__cheraghestanDemoStore = new DemoStore());

export const resetDemoData = () => demoStore.reset();
