import { describe, expect, it, vi } from "vitest";

const cookie = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "e2e-fault" && cookie.value ? { value: cookie.value } : undefined) }),
}));

const { injectFault } = await import("@/server/fault");

describe("injectFault", () => {
  it("refuses again at the point of use on Vercel, whatever the cookie says", async () => {
    for (const env of [{ VERCEL_ENV: "production" }, { VERCEL_ENV: "preview" }, { VERCEL: "1" }]) {
      cookie.value = undefined;
      await expect(injectFault("calendar", { E2E_FAULTS: "true", ...env })).rejects.toThrow(/E2E_FAULTS=true ใช้ร่วมกับ/);
    }
  });

  it("does nothing without E2E_FAULTS, even with the cookie", async () => {
    cookie.value = "calendar";
    await expect(injectFault("calendar", { VERCEL: "1", VERCEL_ENV: "production" })).resolves.toBeUndefined();
    await expect(injectFault("calendar", { E2E_FAULTS: "false" })).resolves.toBeUndefined();
  });

  it("fails only the page the cookie names, when allowed", async () => {
    // NODE_ENV does not matter: e2e runs the production build.
    const env = { E2E_FAULTS: "true", NODE_ENV: "production" };
    cookie.value = "calendar";
    await expect(injectFault("calendar", env)).rejects.toThrow("E2E injected fault: calendar");
    await expect(injectFault("audit", env)).resolves.toBeUndefined();
    cookie.value = undefined;
    await expect(injectFault("calendar", env)).resolves.toBeUndefined();
  });
});
