import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: false },
  typescript: { ignoreBuildErrors: false },
  // Allow the Arena preview proxy (e2b.app) to request dev assets; keeps the
  // live preview consistent with future Next.js versions.
  allowedDevOrigins: ["*.e2b.app", "localhost:3000"],
};
export default nextConfig;
