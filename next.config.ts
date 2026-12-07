import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enables forbidden(), so pages a role may not open answer with a real 403.
  experimental: {
    authInterrupts: true,
    // Leave attachments are up to 5 MB (src/domain/leave/file-type.ts) plus the rest of the form.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
