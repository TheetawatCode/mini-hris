/**
 * Build command on Vercel (vercel.json). Migrations run only for production: preview deployments
 * share the same database. They run after a successful build, so a broken build changes nothing.
 */
import { execFileSync } from "node:child_process";
import { buildSteps } from "./build-steps";

for (const args of buildSteps(process.env)) execFileSync("pnpm", args, { stdio: "inherit" });
