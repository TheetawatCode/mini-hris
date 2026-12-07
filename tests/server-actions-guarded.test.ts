/**
 * CLAUDE.md rule 3: every Server Action and Route Handler checks auth on the server.
 * Each exported action / handler must call a guard. Public entry points are listed below with a reason.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC: Record<string, string> = {
  "app/login/actions.ts": "sign-in and sign-out create or end the session; there is no user yet",
  "app/api/auth/[...nextauth]/route.ts": "Auth.js protocol endpoints",
};

const GUARD = /\brequire(User|Role|SelfOrRole)\(/;

const files = ["app", "src"]
  .flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => join(dir, file)),
  )
  .filter((file) => /\.tsx?$/.test(file) && !file.includes("generated"));

const actionFiles = files.filter((file) => /^\s*["']use server["']/.test(readFileSync(file, "utf8")));
const routeFiles = files.filter((file) => /(^|\/)route\.ts$/.test(file));

/** Splits a module into its exported functions' source text (good enough for our code style). */
function exportedFunctions(source: string): { name: string; body: string }[] {
  const starts = [...source.matchAll(/export\s+(?:async\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*=/g)];
  return starts.map((match, i) => ({
    name: match[1] ?? match[2] ?? "?",
    body: source.slice(match.index, starts[i + 1]?.index ?? source.length),
  }));
}

describe("server entry points are guarded", () => {
  it("public allow-list only names files that exist", () => {
    for (const file of Object.keys(PUBLIC)) expect(files).toContain(file);
  });

  const guarded = [...actionFiles, ...routeFiles].filter((file) => !(file in PUBLIC));

  it.each(guarded.length ? guarded : ["(none yet)"])("%s calls a guard in every export", (file) => {
    if (file === "(none yet)") return;
    for (const fn of exportedFunctions(readFileSync(file, "utf8"))) {
      expect(fn.body, `${file}: ${fn.name} must call requireUser/requireRole/requireSelfOrRole`).toMatch(GUARD);
    }
  });
});
