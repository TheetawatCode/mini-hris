import type { NextConfig } from "next";
import { checkEnv } from "./src/server/env";

// Next has loaded .env by now. Throwing here stops dev, build and start.
checkEnv();

const nextConfig: NextConfig = {
  // Fonts read from disk at run time (temporary PDF spike, docs/BACKLOG.md M5).
  outputFileTracingIncludes: { "/api/dev/pdf-spike": ["./assets/fonts/*"] },
  // Enables forbidden(), so pages a role may not open answer with a real 403.
  experimental: {
    authInterrupts: true,
    // Leave attachments are up to 5 MB (src/domain/leave/file-type.ts) plus the rest of the form.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
