import { describe, expect, it } from "vitest";
import { assertResetAllowed, resetTarget, seedPassword } from "../prisma/reset-target";

const check = (url: string, env: Record<string, string> = {}) => () => assertResetAllowed(resetTarget(url), env);

describe("db:reset-demo target", () => {
  it.each(["localhost:5434", "127.0.0.1:5432"])("allows the local host %s", (host) => {
    expect(check(`postgresql://u:p@${host}/mini_hris?schema=public`)).not.toThrow();
  });

  it.each([
    "postgresql://u:p@db.example.com/mini_hris",
    "postgresql://u:p@localhost.example.com/mini_hris",
    "postgresql://u:p@10.0.0.5/mini_hris",
    "postgresql://u:p@localhost/mini_hris?host=db.example.com",
    "postgresql://u:p@localhost/mini_hris?host=localhost&host=db.example.com",
    "postgresql:///mini_hris",
  ])("refuses %s", (url) => {
    expect(check(url)).toThrow(/ALLOW_REMOTE_RESET=yes/);
  });

  it("allows a remote host only with ALLOW_REMOTE_RESET=yes exactly", () => {
    const url = "postgresql://u:p@db.example.com/mini_hris";
    expect(check(url, { ALLOW_REMOTE_RESET: "yes" })).not.toThrow();
    expect(check(url, { ALLOW_REMOTE_RESET: "true" })).toThrow(/refused/);
  });

  it("names the host and database without the credentials", () => {
    expect(resetTarget("postgresql://admin:s3cret@db.example.com:5432/demo?sslmode=require")).toEqual({
      host: "db.example.com",
      database: "demo",
    });
  });

  it.each([undefined, "not a url with s3cret"])("rejects DATABASE_URL=%s without echoing it", (url) => {
    expect(() => resetTarget(url)).toThrow("db:reset-demo: DATABASE_URL is missing or not a valid URL.");
  });
});

describe("seed password", () => {
  const local = "postgresql://u:p@localhost:5434/mini_hris";
  const remote = "postgresql://u:p@db.example.com/demo";
  const run = (env: Record<string, string | undefined>) => {
    const logged: string[] = [];
    const password = seedPassword(env, () => "generated", (message) => logged.push(message));
    return { password, logged };
  };

  it("uses SEED_USER_PASSWORD and logs nothing", () => {
    const env = { DATABASE_URL: remote, ALLOW_REMOTE_RESET: "yes", SEED_USER_PASSWORD: "given" };
    expect(run(env)).toEqual({ password: "given", logged: [] });
  });

  it("generates and prints one only for a local database", () => {
    const { password, logged } = run({ DATABASE_URL: local });
    expect(password).toBe("generated");
    expect(logged.join()).toContain("generated");
  });

  it.each([
    { DATABASE_URL: remote },
    { DATABASE_URL: remote, ALLOW_REMOTE_RESET: "yes" },
    { DATABASE_URL: local, ALLOW_REMOTE_RESET: "yes" },
    { DATABASE_URL: remote, SEED_USER_PASSWORD: "" },
  ])("stops without generating on a server: %o", (env) => {
    const generated: string[] = [];
    expect(() =>
      seedPassword(env, () => (generated.push("x"), "x"), (message) => generated.push(message)),
    ).toThrow("SEED_USER_PASSWORD is required for a remote database. Nothing was changed.");
    expect(generated).toEqual([]);
  });
});
