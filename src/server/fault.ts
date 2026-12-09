import { cookies } from "next/headers";

/**
 * Test hook for e2e: forces a page to fail so its error state can be checked (TEST_PLAN §5 E7).
 * Does nothing unless E2E_FAULTS=true, which only playwright.config.ts sets; a cookie names the page.
 */
export async function injectFault(page: "dashboard" | "calendar" | "audit"): Promise<void> {
  if (process.env.E2E_FAULTS !== "true") return;
  if ((await cookies()).get("e2e-fault")?.value === page) throw new Error(`E2E injected fault: ${page}`);
}
