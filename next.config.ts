import type { NextConfig } from "next";
import { execSync } from "node:child_process";

// A build stamp so a bug report can name the exact code the browser is running. Without it,
// "the menu entry is missing" is impossible to confirm or refute from the outside.
const gitSha = (() => {
  try { return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); }
  catch { return "unknown"; }
})();

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_SHA: gitSha,
    NEXT_PUBLIC_BUILD_HAS_GRADE_PAGE: "1",
  },
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: false },
  // Allow the Arena preview proxy (e2b.app) to request dev assets; keeps the
  // live preview consistent with future Next.js versions.
  allowedDevOrigins: ["*.e2b.app", "localhost:3000"],
  // A production build must never write into the directory a running dev server serves
  // from: the two produce different chunk names, and the browser then receives a page whose
  // references and files disagree (the symptom is a stale menu plus a runtime TypeError in a
  // code that no longer exists in HEAD). `npm run verify:build` sets this.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};
export default nextConfig;
