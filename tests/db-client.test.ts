/**
 * Regression (PR #14): the PrismaClient kept on globalThis outlived a hot reload after `prisma generate`,
 * so the dev server kept answering with the old schema (no LeaveType.active → every type "inactive").
 * A reloaded client module (a new PrismaClient class) must get a new instance; the same one must not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const global = globalThis as unknown as { prisma?: unknown; prismaClass?: unknown };

afterEach(() => {
  delete global.prisma;
  delete global.prismaClass;
  vi.unstubAllEnvs();
});

async function loadFresh() {
  // Like a hot reload: every module, the generated client included, is evaluated again.
  vi.resetModules();
  return import("@/server/db/client");
}

describe("getDb across hot reloads", () => {
  it("reuses one client while the generated client is unchanged", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pw@localhost:5432/none");
    const { getDb } = await loadFresh();
    expect(getDb()).toBe(getDb());
  });

  it("builds a new client when the generated client was reloaded", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pw@localhost:5432/none");
    const first = (await loadFresh()).getDb();
    const second = (await loadFresh()).getDb();
    expect(second).not.toBe(first);
    expect(second.constructor).not.toBe(first.constructor);
  });

  it("an instance from before this fix (no class recorded) is replaced", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pw@localhost:5432/none");
    const stale = { $disconnect: vi.fn(async () => {}) };
    global.prisma = stale;
    const { getDb } = await loadFresh();
    expect(getDb()).not.toBe(stale);
    expect(stale.$disconnect).toHaveBeenCalledOnce();
  });
});
