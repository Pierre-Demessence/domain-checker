import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin tracing root so Next.js stops picking the FinanceV3 lockfile as root.
  outputFileTracingRoot: __dirname,
  // Emit a minimal self-contained server bundle for the Docker runtime stage.
  output: "standalone",
};

export default nextConfig;
