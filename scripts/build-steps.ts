/** The pnpm commands of a Vercel build, in order. */
export function buildSteps(env: Record<string, string | undefined>): string[][] {
  const build = [["run", "build"]];
  return env.VERCEL_ENV === "production" ? [...build, ["run", "db:deploy"]] : build;
}
