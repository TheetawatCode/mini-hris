# CLAUDE.md — Mini HRIS + Payroll

Portfolio project: a Thai HRIS (leave → approval → monthly payroll → payslip). All data is fictional.
Read before working: `docs/SPEC.md` (scope and rules), `docs/TEST_PLAN.md` (what must be tested), `docs/BACKLOG.md` (work deferred into each milestone).
If the spec and this file disagree, stop and ask.

## Stack
Next.js (App Router) · TypeScript strict · Tailwind v4 · Prisma + PostgreSQL · Auth.js (Credentials, JWT) · Zod · decimal.js · Vitest · Playwright + @axe-core/playwright · GitHub Actions · pnpm

Payslip PDF: browser print (@media print), see docs/DECISIONS.md

For Next.js 16 APIs, follow AGENTS.md and the version-matched docs it points to, not memory.

## Commands
```
pnpm dev                 # local app
pnpm db:up               # docker compose postgres
pnpm db:migrate          # prisma migrate dev
pnpm db:seed             # fictional demo data
pnpm lint && pnpm typecheck
pnpm test                # vitest unit + integration
pnpm test:e2e            # playwright (needs db + build)
pnpm build
```
Before saying a task is done, run lint, typecheck and test. Run e2e when UI flows changed.

## Layout
```
app/                     routes and UI only; no business rules
src/domain/              pure logic: leave/ (working days, balances), payroll/ (engine, config/2569.ts)
src/server/services/     use cases: auth checks, transactions, audit log
src/server/db/           prisma client
src/components/          UI built from the Design System
docs/                    SPEC, TEST_PLAN, payroll_reference.py, payroll-golden.json
```
`src/domain` must not import Prisma, Next, `Date.now()` or env. Pass time and config in.

## Non-negotiable rules
1. **Money is integer satang.** Never float. Intermediate math in decimal.js, round half-up to satang at the end of each line. SSO rounds to whole baht (spec A2).
2. **Payroll output must match `docs/payroll-golden.json` exactly.** Never edit the golden file to make a test pass. If you believe it is wrong, stop and explain.
3. **Authorization is server-side**, through `requireRole()` / `requireSelfOrRole()` in every Server Action and Route Handler. Hiding UI is not authorization. Approver ≠ requester; payroll approver ≠ calculator.
4. **LOCKED payroll runs and their payslips are immutable** (service check + DB trigger). Leave in a locked month cannot change.
5. **Every sensitive write goes through a service** that writes an `AuditLog` row in the same transaction.
6. Dates are `@db.Date` in Asia/Bangkok, stored ISO, shown in Buddhist Era via `Intl.DateTimeFormat('th-TH-u-ca-buddhist')`.
7. Tax-year constants live only in `src/domain/payroll/config/<year>.ts`. No magic numbers elsewhere.
8. No real people, ID numbers or bank accounts in seed or fixtures. No secrets in code; `.env.example` only.

## UI rules (Design System "Mini HRIS" v2)
- Shell: navy Sidebar (248px, collapses to 72px below 1024px, drawer below 768px), white TopBar 64px, content ≤ 1200px.
- Use tokens only; never raw hex in components. Tokens live in `app/globals.css`: plain variables in `:root` (`--navy`, `--canvas`) mapped by `@theme` to Tailwind's `--color-*` (`--color-navy`, SPEC §6). In components use Tailwind v4 classes (`bg-canvas`, `text-ink`, `border-hairline`; `max-w-(--content-max)` for layout tokens); `var(--navy)` only in CSS. No dark theme in v1, but keep components theme-ready.
- Glass only on the login panel and the dashboard SummaryStrip. Tables, forms, payslips are opaque.
- Font: IBM Plex Sans Thai (Noto Sans Thai fallback), figures in IBM Plex Mono, right-aligned. Line height: body ≥ 1.7; body-sm 13/22px as in the Design System. Nothing below 12px.
- Status always icon + word: ฉบับร่าง / รออนุมัติ / อนุมัติแล้ว / ไม่อนุมัติ (and ยกเลิกแล้ว). Colour is never the only signal.
- Thai UI copy, polite and neutral, "คุณ"; buttons are short verbs without ค่ะ/ครับ. Money `฿ 32,450.00`, leave `8.5 วัน`.
- Every data view has loading, empty and error states. Focus ring 2px cobalt (focus-on-navy on navy). Hit targets ≥ 40px.

## Workflow
- One milestone per branch `feat/m<N>-<slug>`; open a PR into `main`; CI must be green before merge. Small commits with conventional messages (`feat:`, `fix:`, `test:`).
- Write the domain tests first for anything in `src/domain` (from TEST_PLAN), then the code.
- Add a Prisma migration for every schema change; never edit an applied migration.
- If a requirement is ambiguous or a legal/tax rule seems wrong, ask instead of guessing. Assumptions A1–A8 in the spec are the only accepted ones.
- Do not add dependencies outside the stack without saying why in the PR description.

## Model routing (for the human driving sessions)
Opus: schema, auth/RBAC, leave-day and payroll domain, payroll run state machine.
Sonnet: UI pages and components, CRUD, seeds, e2e tests, polish.
