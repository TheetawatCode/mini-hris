import { describe, expect, it } from "vitest";
import { migrationUrl } from "../prisma/migration-url";

describe("migrationUrl", () => {
  it("prefers the direct connection", () => {
    expect(migrationUrl({ DATABASE_URL: "pooled", DATABASE_URL_UNPOOLED: "direct" })).toBe("direct");
  });

  it.each([undefined, ""])("falls back to DATABASE_URL when DATABASE_URL_UNPOOLED=%s", (unpooled) => {
    expect(migrationUrl({ DATABASE_URL: "local", DATABASE_URL_UNPOOLED: unpooled })).toBe("local");
  });

  it("is empty without either, so generate and validate still run", () => {
    expect(migrationUrl({})).toBe("");
  });
});
