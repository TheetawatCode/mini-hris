/** Which database db:reset-demo is about to wipe, and whether it may. */

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export type ResetTarget = { host: string; database: string };

/** Never includes the user or password. A `?host=` parameter overrides the URL's host, as in node-postgres. */
export function resetTarget(databaseUrl: string | undefined): ResetTarget {
  let url: URL;
  try {
    url = new URL(databaseUrl ?? "");
  } catch {
    // The URL parser's own error would echo the connection string, password included.
    throw new Error("db:reset-demo: DATABASE_URL is missing or not a valid URL.");
  }
  return {
    host: url.searchParams.getAll("host").at(-1) || url.hostname,
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

export function assertResetAllowed(target: ResetTarget, env: Record<string, string | undefined>): void {
  if (LOCAL_HOSTS.includes(target.host) || env.ALLOW_REMOTE_RESET === "yes") return;
  throw new Error(
    `db:reset-demo refused: host "${target.host}" (database "${target.database}") is not localhost or 127.0.0.1. ` +
      "To wipe a remote demo database on purpose, run with ALLOW_REMOTE_RESET=yes.",
  );
}
