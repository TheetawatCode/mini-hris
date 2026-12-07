import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enables forbidden(), so pages a role may not open answer with a real 403.
  experimental: { authInterrupts: true },
};

export default nextConfig;
