/**
 * The connection `prisma migrate` uses. On Neon, DATABASE_URL is pooled (PgBouncer) and migrations
 * need the direct connection in DATABASE_URL_UNPOOLED; locally only DATABASE_URL is set.
 */
export function migrationUrl(env: Record<string, string | undefined>): string {
  // Empty fallback lets `generate` and `validate` run without a database.
  return env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || "";
}
