import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";

/**
 * One client per process, kept on globalThis so dev hot reload does not open a new pool on every edit.
 * It is kept together with the class it was built from: after `prisma generate` (a schema change), hot
 * reload brings a new PrismaClient class, and the old instance would still answer with the old schema —
 * e.g. rows without a new column, read as `undefined` (PR #14: every leave type looked inactive).
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaClass?: typeof PrismaClient };

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/** Lazy so that importing this module never needs a database (e.g. during build). */
export function getDb(): PrismaClient {
  if (globalForPrisma.prisma && globalForPrisma.prismaClass !== PrismaClient) {
    // Built from a previous generation of the client: let it close its pool, and use a fresh one.
    void globalForPrisma.prisma.$disconnect().catch(() => {});
    globalForPrisma.prisma = undefined;
  }
  globalForPrisma.prisma ??= createClient();
  globalForPrisma.prismaClass = PrismaClient;
  return globalForPrisma.prisma;
}
