import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin tracing root so Next.js stops picking the FinanceV3 lockfile as root.
  outputFileTracingRoot: __dirname,
};

export default nextConfig;
