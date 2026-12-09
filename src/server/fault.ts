import { cookies } from "next/headers";
import { e2eFaultsRefusal } from "./env";

/**
 * Test hook for e2e: forces a page to fail so its error state can be checked (TEST_PLAN §5 E7).
 * Does nothing unless E2E_FAULTS=true, which only playwright.config.ts sets; a cookie names the page.
 * next.config.ts already refuses that setting on Vercel; this checks again at the point of use.
 */
export async function injectFault(page: "dashboard" | "calendar" | "audit" | "settings", env: Record<string, string | undefined> = process.env): Promise<void> {
  const refusal = e2eFaultsRefusal(env);
  if (refusal) throw new Error(refusal);
  if (env.E2E_FAULTS !== "true") return;
  if ((await cookies()).get("e2e-fault")?.value === page) throw new Error(`E2E injected fault: ${page}`);
}
