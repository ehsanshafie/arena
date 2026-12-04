import { defineConfig } from "vitest/config";
import path from "path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { env: { DEMO_STORE_PERSIST: "0" }, environment: "node", include: ["tests/**/*.test.{ts,tsx}"] },
});
