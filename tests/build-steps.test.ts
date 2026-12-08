import { describe, expect, it } from "vitest";
import { buildSteps } from "../scripts/build-steps";

describe("Vercel build steps", () => {
  it("migrates after the build in production", () => {
    expect(buildSteps({ VERCEL_ENV: "production" })).toEqual([["run", "build"], ["run", "db:deploy"]]);
  });

  it.each([undefined, "preview", "development"])("never migrates when VERCEL_ENV=%s", (value) => {
    expect(buildSteps({ VERCEL_ENV: value })).toEqual([["run", "build"]]);
  });
});
