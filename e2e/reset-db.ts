// Run by global-setup.ts with DATABASE_URL pointing at the e2e database.
// The same code path as `pnpm db:reset-demo` (prisma/reset-demo.ts), so e2e starts from what a reset leaves.
import { PrismaPg } from "@prisma/adapter-pg";
import { resetDemo } from "../prisma/reset-demo";
import { PrismaClient } from "../src/server/db/generated/client";

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.includes("e2e")) throw new Error("Refusing to wipe a database not named *e2e*");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
try {
  await resetDemo(db, { password: process.env.SEED_USER_PASSWORD! }, { ...process.env, DEMO_MODE: "true" }, () => {});
} finally {
  await db.$disconnect();
}
