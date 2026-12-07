/** The integration-test database URL, with guards against pointing tests at real data. */
export function testDatabaseUrl(): string {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file; CI sets variables directly
  }
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set (see .env.example)");
  if (url === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL: tests truncate every table");
  }
  const dbName = new URL(url).pathname.slice(1);
  if (!dbName.includes("test")) {
    throw new Error(`Refusing to run integration tests against "${dbName}": name must contain "test"`);
  }
  return url;
}
