import { describe, expect, it } from "vitest";
import { assertResetAllowed, resetTarget } from "../prisma/reset-target";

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
