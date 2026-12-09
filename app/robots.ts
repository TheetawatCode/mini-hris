import type { MetadataRoute } from "next";

/**
 * Everything is allowed: signed-out crawlers are redirected to /login by the proxy and never see
 * the app pages. A blanket Disallow would also mark every page "not crawlable" in Lighthouse's SEO audit.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" } };
}
