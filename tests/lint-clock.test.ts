/**
 * SPEC A7: only src/server/clock.ts may read the wall clock for business "today".
 * Proves the ESLint rule really fires where it should, so a config change cannot silently drop it.
 */
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function clockErrors(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((message) => /businessToday|Pass time into src\/domain/.test(message.message));
}

describe("wall-clock lint rule", () => {
  it.each([
    "src/domain/leave/x.ts",
    "src/server/services/x.ts",
    "src/server/auth/x.ts",
    "app/(app)/leave/x.ts",
  ])("rejects new Date() and Date.now() in %s", async (file) => {
    const errors = await clockErrors(file, "export const a = new Date();\nexport const b = Date.now();\n");
    expect(errors).toHaveLength(2);
  });

  it("allows parsing a date string", async () => {
    expect(await clockErrors("src/server/services/x.ts", 'export const a = new Date("2026-12-15");\n')).toEqual([]);
  });

  it("exempts the clock itself", async () => {
    expect(await clockErrors("src/server/clock.ts", "export const a = new Date();\n")).toEqual([]);
  });
}, 60_000);
