# Mini HRIS + Payroll

Portfolio project: a Thai HRIS (leave → approval → monthly payroll → payslip). All data is fictional.

## Local setup

```
cp .env.example .env
pnpm install
pnpm db:up
pnpm dev
```

Scope and rules: [docs/SPEC.md](docs/SPEC.md) · tests: [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
