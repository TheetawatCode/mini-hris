import { describe, expect, it } from "vitest";
import { ForbiddenError, UnauthenticatedError } from "@/server/auth/errors";
import { createGuards } from "@/server/auth/guards";
import { db, setupTestDb } from "./db";
import { makeEmployee } from "./factories";

setupTestDb();

const NOW = new Date("2026-12-07T05:00:00.000Z"); // 12:00 in Bangkok

function guardsFor(userId: string | null, now = NOW) {
  return createGuards({ getSessionUserId: async () => userId, db: () => db, now: () => now });
}

describe("requireUser", () => {
  it("rejects a request with no session", async () => {
    await expect(guardsFor(null).requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("rejects a session whose user no longer exists", async () => {
    await expect(guardsFor("no-such-user").requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("returns the actor with role and employee from the database", async () => {
    const { user, employee } = await makeEmployee({ role: "MANAGER" });
    const actor = await guardsFor(user.id).requireUser();
    expect(actor).toMatchObject({ userId: user.id, role: "MANAGER", employeeId: employee.id });
  });

  it("keeps access on the last working day, in Bangkok time", async () => {
    const { user } = await makeEmployee({ endDate: "2026-12-07" });
    // 23:30 on 7 Dec in Bangkok is still 16:30 UTC the same day.
    await expect(guardsFor(user.id, new Date("2026-12-07T16:30:00.000Z")).requireUser()).resolves.toBeTruthy();
  });

  it("drops access once the end date has passed in Bangkok, even with a live session", async () => {
    const { user } = await makeEmployee({ endDate: "2026-12-07" });
    // 00:30 on 8 Dec in Bangkok is still 7 Dec in UTC.
    const afterMidnight = new Date("2026-12-07T17:30:00.000Z");
    await expect(guardsFor(user.id, afterMidnight).requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe("requireRole", () => {
  it.each([
    ["EMPLOYEE", false],
    ["MANAGER", false],
    ["HR", true],
  ] as const)("HR-only action as %s → allowed: %s", async (role, allowed) => {
    const { user } = await makeEmployee({ role });
    const attempt = guardsFor(user.id).requireRole("HR");
    if (allowed) await expect(attempt).resolves.toMatchObject({ role });
    else await expect(attempt).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("accepts any of several roles", async () => {
    const { user } = await makeEmployee({ role: "MANAGER" });
    await expect(guardsFor(user.id).requireRole("MANAGER", "HR")).resolves.toMatchObject({ role: "MANAGER" });
  });

  it("uses the current role, not the one at sign-in", async () => {
    const { user } = await makeEmployee({ role: "HR" });
    await db.user.update({ where: { id: user.id }, data: { role: "EMPLOYEE" } });
    await expect(guardsFor(user.id).requireRole("HR")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("checks the session before the role", async () => {
    await expect(guardsFor(null).requireRole("HR")).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe("requireSelfOrRole", () => {
  it("lets an employee reach their own record", async () => {
    const { user, employee } = await makeEmployee();
    await expect(guardsFor(user.id).requireSelfOrRole(employee.id, "HR")).resolves.toMatchObject({
      employeeId: employee.id,
    });
  });

  it("stops an employee reaching someone else's record", async () => {
    const { user } = await makeEmployee();
    const other = await makeEmployee();
    await expect(guardsFor(user.id).requireSelfOrRole(other.employee.id, "HR")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("stops a manager reaching another employee's record when only HR is allowed", async () => {
    const manager = await makeEmployee({ role: "MANAGER" });
    const report = await makeEmployee({ managerId: manager.employee.id });
    await expect(
      guardsFor(manager.user.id).requireSelfOrRole(report.employee.id, "HR"),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets HR reach anyone", async () => {
    const hr = await makeEmployee({ role: "HR" });
    const other = await makeEmployee();
    await expect(guardsFor(hr.user.id).requireSelfOrRole(other.employee.id, "HR")).resolves.toMatchObject({
      role: "HR",
    });
  });

  it("with no roles given, only the person themself passes", async () => {
    const hr = await makeEmployee({ role: "HR" });
    const other = await makeEmployee();
    await expect(guardsFor(hr.user.id).requireSelfOrRole(other.employee.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
