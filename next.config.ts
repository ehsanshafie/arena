import type { NextConfig } from "next";
const nextConfig: NextConfig = {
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
