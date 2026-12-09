import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Business "today" comes from the one server clock (SPEC A7). Parsing a date string is fine;
    // reading the wall clock is not. AuditLog.at and createdAt/updatedAt use DB defaults (now()).
    files: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
    ignores: ["src/server/clock.ts", "**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Use businessToday() from @/server/clock." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "Use businessToday() from @/server/clock.",
        },
      ],
    },
  },
  {
    // src/domain is pure: no Prisma, Next, clock or env (CLAUDE.md "Layout").
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(next($|/)|@prisma/|prisma($|/)|@/server/)|(^|/)server/",
              message: "src/domain must stay pure: pass data, time and config in.",
            },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Pass time into src/domain." },
        { object: "process", property: "env", message: "Pass config into src/domain." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "Pass time into src/domain.",
        },
      ],
    },
  },
  globalIgnores([".next/**", "coverage/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "src/server/db/generated/**", "tests/integration/.stale-client/**"]),
]);
