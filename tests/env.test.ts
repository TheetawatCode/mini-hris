import { describe, expect, it } from "vitest";
import { checkEnv } from "@/server/env";

describe("checkEnv", () => {
  it.each([undefined, "", "  ", "15/12/2026", "2026-02-30", "2569-12-15T00:00"])(
    "stops in demo mode when DEMO_TODAY=%s, naming what to add to .env",
    (value) => {
      expect(() => checkEnv({ DEMO_MODE: "true", DEMO_TODAY: value })).toThrow(/\.env: DEMO_TODAY="2026-12-15"/);
    },
  );

  it("accepts a real ISO day in demo mode", () => {
    expect(() => checkEnv({ DEMO_MODE: "true", DEMO_TODAY: "2026-12-15" })).not.toThrow();
  });

  it.each([undefined, "", "postgresql://u:p@db.example.com/demo"])("treats DATABASE_URL_UNPOOLED=%s as optional", (url) => {
    expect(() => checkEnv({ DATABASE_URL_UNPOOLED: url })).not.toThrow();
  });

  it.each([undefined, "false"])("does not need DEMO_TODAY when DEMO_MODE=%s", (mode) => {
    expect(() => checkEnv({ DEMO_MODE: mode })).not.toThrow();
  });
});
