# Mini HRIS + Payroll

Portfolio project: a Thai HRIS (leave → approval → monthly payroll → payslip). All data is fictional.

## Local setup

Requires Node 24 (`.nvmrc`; run `nvm use`), pnpm and Docker. The database runs on host port 5434.

```
cp .env.example .env      # then set AUTH_SECRET: openssl rand -base64 32
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed              # fictional 15-person company
pnpm dev
```

With `DEMO_MODE="true"`, `/login` shows one-click buttons for the employee, manager and HR demo accounts.
Seed users can also sign in with their `@example.com` email and `SEED_USER_PASSWORD`.

`pnpm test` runs unit and integration tests; integration tests need the database up and use
`TEST_DATABASE_URL` (a separate `*_test` database, truncated between tests).

E2E (Playwright + axe) runs against a production build and its own `*_e2e` database, wiped on every run:

```
pnpm exec playwright install chromium   # once
pnpm build && pnpm test:e2e
```

Scope and rules: [docs/SPEC.md](docs/SPEC.md) · tests: [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
