// Server-side demo store: deterministic seed + JSON file persistence for mutations.
// Demo changes survive reloads; `resetDemoData()` restores the deterministic seed.
import fs from "node:fs";
import path from "node:path";
import { generateDataset } from "./generator";
import type { DemoDataset } from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "demo-store.json");
const SEED_VERSION = 2;

class DemoStore {
  private dataset: DemoDataset | null = null;

  private load(): DemoDataset {
    if (this.dataset) return this.dataset;
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, "utf8");
        const parsed = JSON.parse(raw) as DemoDataset;
        if (parsed.seedVersion === SEED_VERSION) { this.dataset = parsed; return parsed; }
      }
    } catch (err) {
      console.warn("[demo-store] persisted snapshot unreadable, re-seeding:", err);
    }
    this.dataset = generateDataset();
    this.persist();
    return this.dataset;
  }

  private persist() {
    if (!this.dataset) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.dataset), "utf8");
    } catch (err) {
      console.warn("[demo-store] failed to persist demo snapshot:", err);
    }
  }

  get data(): DemoDataset { return this.load(); }

  mutate<T>(fn: (ds: DemoDataset) => T): T {
    const ds = this.load();
    const result = fn(ds);
    this.persist();
    return result;
  }

  reset(): DemoDataset {
    this.dataset = generateDataset();
    this.persist();
    return this.dataset;
  }
}

// Survive Next.js dev HMR module reloads
const g = globalThis as unknown as { __cheraghestanDemoStore?: DemoStore };
export const demoStore = g.__cheraghestanDemoStore ?? (g.__cheraghestanDemoStore = new DemoStore());

export const resetDemoData = () => demoStore.reset();
