/** The e2e database: E2E_DATABASE_URL, or "<DATABASE_URL name>_e2e". It is wiped on every run. */
export function e2eDatabaseUrl(): string {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file; CI sets variables directly
  }
  let url = process.env.E2E_DATABASE_URL;
  if (!url) {
    if (!process.env.DATABASE_URL) throw new Error("Set E2E_DATABASE_URL or DATABASE_URL (see .env.example)");
    const derived = new URL(process.env.DATABASE_URL);
    derived.pathname = `${derived.pathname}_e2e`;
    url = derived.toString();
  }
  const name = new URL(url).pathname.slice(1);
  if (!name.includes("e2e")) throw new Error(`Refusing to wipe "${name}": the e2e database name must contain "e2e"`);
  return url;
}

/** The password of the seeded accounts in the e2e database. Call after e2eDatabaseUrl() loaded .env. */
export const e2eSeedPassword = () => process.env.SEED_USER_PASSWORD || "e2e-only-password";
