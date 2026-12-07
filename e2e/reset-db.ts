// Run by global-setup.ts with DATABASE_URL pointing at the e2e database.
import { PrismaPg } from "@prisma/adapter-pg";
import { seedDatabase } from "../prisma/seed";
import { PrismaClient } from "../src/server/db/generated/client";

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.includes("e2e")) throw new Error("Refusing to wipe a database not named *e2e*");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
try {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  await seedDatabase(db, { password: process.env.SEED_USER_PASSWORD! });
} finally {
  await db.$disconnect();
}
