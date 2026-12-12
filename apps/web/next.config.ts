import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@lorsain/content", "@lorsain/types", "@lorsain/sim-core", "@lorsain/db"],
  // Dev server may be hit as 127.0.0.1 while Next binds as localhost — keep CSS/JS loading for QA.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;