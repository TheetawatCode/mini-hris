import { beforeAll, describe, expect, it } from "vitest";
import { authorizeDemo, authorizePassword, hashPassword } from "@/server/auth/credentials";
import { DEMO_ACCOUNTS } from "@/server/auth/demo";
import { DemoAccountInactiveError, DemoAccountNotFoundError } from "@/server/auth/demo-errors";
import { db, setupTestDb } from "./db";
import { makeEmployee } from "./factories";

setupTestDb();

const NOW = new Date("2026-12-07T00:00:00.000Z"); // business today
const PASSWORD = "correct horse battery staple";
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

describe("password sign-in", () => {
  it("accepts the right password, case-insensitive email", async () => {
    const { user } = await makeEmployee({ passwordHash });
    const actor = await authorizePassword(db, { email: user.email.toUpperCase(), password: PASSWORD }, NOW);
    expect(actor?.userId).toBe(user.id);
  });

  it("rejects a wrong password", async () => {
    const { user } = await makeEmployee({ passwordHash });
    await expect(authorizePassword(db, { email: user.email, password: "wrong" }, NOW)).resolves.toBeNull();
  });

  it("rejects an unknown email", async () => {
    await expect(
      authorizePassword(db, { email: "nobody@example.com", password: PASSWORD }, NOW),
    ).resolves.toBeNull();
  });

  it.each([{}, { email: "not-an-email", password: PASSWORD }, { email: "a@example.com", password: "" }])(
    "rejects malformed input %j",
    async (input) => {
      await expect(authorizePassword(db, input, NOW)).resolves.toBeNull();
    },
  );

  it("rejects a former employee", async () => {
    const { user } = await makeEmployee({ passwordHash, endDate: "2026-09-30" });
    await expect(authorizePassword(db, { email: user.email, password: PASSWORD }, NOW)).resolves.toBeNull();
  });
});

describe("demo sign-in", () => {
  async function makeDemoAccounts() {
    for (const [role, email] of Object.entries(DEMO_ACCOUNTS)) {
      const { user } = await makeEmployee({ role: role as keyof typeof DEMO_ACCOUNTS });
      await db.user.update({ where: { id: user.id }, data: { email } });
    }
  }

  it.each(["EMPLOYEE", "MANAGER", "HR"] as const)("signs in as the %s demo account when DEMO_MODE=true", async (role) => {
    await makeDemoAccounts();
    const actor = await authorizeDemo(db, { role }, NOW, { DEMO_MODE: "true" });
    expect(actor).toMatchObject({ role, email: DEMO_ACCOUNTS[role] });
  });

  it.each([undefined, "false", "TRUE", "1", ""])("is refused when DEMO_MODE=%s", async (value) => {
    await makeDemoAccounts();
    await expect(authorizeDemo(db, { role: "HR" }, NOW, { DEMO_MODE: value })).resolves.toBeNull();
  });

  it("rejects an unknown role", async () => {
    await makeDemoAccounts();
    await expect(authorizeDemo(db, { role: "ADMIN" }, NOW, { DEMO_MODE: "true" })).resolves.toBeNull();
  });

  it("throws DemoAccountNotFoundError when the demo account is missing (database not seeded)", async () => {
    await expect(authorizeDemo(db, { role: "HR" }, NOW, { DEMO_MODE: "true" })).rejects.toThrow(DemoAccountNotFoundError);
  });

  it("throws DemoAccountInactiveError when the account exists but employment has ended", async () => {
    await makeDemoAccounts();
    await db.employee.updateMany({ data: { endDate: new Date("2026-01-31T00:00:00.000Z"), startDate: new Date("2020-01-01T00:00:00.000Z") } });
    await expect(authorizeDemo(db, { role: "HR" }, NOW, { DEMO_MODE: "true" })).rejects.toThrow(DemoAccountInactiveError);
  });
});
