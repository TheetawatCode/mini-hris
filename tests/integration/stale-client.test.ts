/**
 * Regression (PR #14): a Prisma client generated before LeaveType.active existed returned leave types
 * without it, `undefined` read as inactive, and every type silently closed. The queries that decide
 * whether a type is open select `active` by name, so such a client must fail loudly instead.
 *
 * A real stale client is generated here from the schema minus that column, and used on the test database.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/server/db/generated/client";
import { getLeaveFormData, listMyLeave, previewLeave, submitLeave } from "@/server/services/leave";
import { getSettings, setLeaveTypeActive } from "@/server/services/settings";
import { setupTestDb } from "./db";
import { day, makeEmployee, makeLeaveType } from "./factories";
import { testDatabaseUrl } from "./test-database-url";

setupTestDb();

const DIR = join(__dirname, ".stale-client");
const TODAY = day("2026-12-15");

let stale: PrismaClient;

beforeAll(async () => {
  const schema = readFileSync(join(__dirname, "../../prisma/schema.prisma"), "utf8");
  const withoutActive = schema
    .replace(/^\s*active\s+Boolean.*$/m, "")
    .replace(/output\s*=\s*".*"/, 'output = "./generated"');
  expect(withoutActive).not.toMatch(/^\s*active\s+Boolean/m);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, "schema.prisma"), withoutActive);
  execFileSync("pnpm", ["exec", "prisma", "generate", "--schema", join(DIR, "schema.prisma")], { stdio: "pipe" });
  // Not a literal path: the folder exists only once generated, so typecheck on a clean checkout must not resolve it.
  const url = pathToFileURL(join(DIR, "generated", "client.ts")).href;
  const { PrismaClient: StaleClient } = (await import(/* @vite-ignore */ url)) as {
    PrismaClient: new (options: { adapter: PrismaPg }) => unknown;
  };
  // A different generation of the same client: the services accept it at runtime, as the dev server did.
  stale = new StaleClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) }) as unknown as PrismaClient;
}, 120_000);

afterAll(() => stale?.$disconnect());

let member: Awaited<ReturnType<typeof makeEmployee>>;
let hr: Awaited<ReturnType<typeof makeEmployee>>;
let typeId: string;

beforeEach(async () => {
  member = await makeEmployee({ startDate: "2020-01-01" });
  hr = await makeEmployee({ role: "HR" });
  typeId = (await makeLeaveType({ code: "VACATION" })).id;
});

/** Prisma's validation error, naming the field the stale client does not know. */
const UNKNOWN_ACTIVE = expect.objectContaining({ name: "PrismaClientValidationError", message: expect.stringMatching(/active/) });

describe("a Prisma client without LeaveType.active fails loudly", () => {
  it("the stale client itself works, and without a select it hides the column (what went wrong)", async () => {
    const rows = await stale.leaveType.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty("active");
  });

  it("every query that decides whether a type is open throws instead of reading it as inactive", async () => {
    const leave = { leaveTypeId: typeId, startDate: "2027-01-04", endDate: "2027-01-04", reason: "พักผ่อน" };
    await expect(listMyLeave(stale, member.actor, TODAY)).rejects.toEqual(UNKNOWN_ACTIVE);
    await expect(getLeaveFormData(stale, member.actor, TODAY)).rejects.toEqual(UNKNOWN_ACTIVE);
    await expect(previewLeave(stale, member.actor, leave)).rejects.toEqual(UNKNOWN_ACTIVE);
    await expect(submitLeave(stale, member.actor, leave)).rejects.toEqual(UNKNOWN_ACTIVE);
    await expect(getSettings(stale, hr.actor, 2027)).rejects.toEqual(UNKNOWN_ACTIVE);
    await expect(setLeaveTypeActive(stale, hr.actor, typeId, false)).rejects.toEqual(UNKNOWN_ACTIVE);
  });
});
