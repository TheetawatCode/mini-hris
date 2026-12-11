# Mini HRIS + Payroll

**สรุปสำหรับ HR:** ระบบจำลองงานบุคคลของบริษัทไทย ตั้งแต่ยื่นใบลา → หัวหน้าอนุมัติ → คำนวณเงินเดือนรายเดือน
(ประกันสังคม ภาษีหัก ณ ที่จ่ายแบบสะสม) → สลิปเงินเดือนที่พิมพ์เป็น PDF ได้ ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
ลองใช้ได้ที่ **<https://mini-hris-th.vercel.app>** กดปุ่มเข้าใช้เป็น "พนักงาน", "หัวหน้า" หรือ "HR" ได้เลย ไม่ต้องใช้รหัสผ่าน
ข้อมูลรีเซ็ตทุกคืนช่วงดึก (ประมาณตี 2-3 เวลาไทย) จึงกดเล่นได้เต็มที่ ระบบนี้ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย

---

A Thai HRIS in one small app: **leave request → manager approval → monthly payroll → payslip.**
Every person, salary and company in it is fictional. It is a portfolio project, built to show payroll
logic that is checked against an independent reference rather than trusted.

**Live demo: <https://mini-hris-th.vercel.app>**

## The problem

Small Thai companies often run leave in chat and payroll in a spreadsheet. The two drift apart: an approved
unpaid leave never reaches the payslip, a locked month gets edited, tax is recomputed by hand each December.
This app keeps one chain of record — leave days feed payroll, payroll is approved by a second person, and an
approved month cannot change.

## Try it

1. Open <https://mini-hris-th.vercel.app>.
2. Press one of three buttons. No password.

| Button | Signs in as | Good for |
| --- | --- | --- |
| เข้าใช้เป็นพนักงาน (Employee) | Pimchanok W. | file a leave request, see the balance, open a payslip |
| เข้าใช้เป็นหัวหน้า (Manager) | Thanaphon R. | approve or reject the request from the Employee |
| เข้าใช้เป็น HR | Sunisa P. | employees, payroll runs, settings, audit log |

The demo clock is frozen at **15 Dec 2569 (BE)**, so the seeded year (Jan–Nov locked, December open) always
looks the same. Data is wiped and re-seeded **every night (around 2–3 a.m. Thai time)**, so click anything you like.
It is shared by every visitor, so you may see someone else's leftovers until the next reset.

## Screenshots

| | |
| --- | --- |
| ![HR dashboard](docs/screenshots/dashboard-hr-desktop.png) | ![Leave form](docs/screenshots/leave-form-desktop.png) |
| HR dashboard: summary strip, approval queue, latest payslip | Leave form: live working-day count and balance |
| ![Leave approvals](docs/screenshots/leave-approvals-desktop.png) | ![Payroll runs](docs/screenshots/payroll-runs-desktop.png) |
| Manager's approval queue | Payroll runs, Jan–Nov locked |
| ![Payslip](docs/screenshots/payslip-desktop.png) | ![Payslip on mobile](docs/screenshots/payslip-mobile.png) |
| Payslip, printable as PDF | The same payslip at 390 px |

More in [docs/screenshots](docs/screenshots): login, team calendar, settings, audit log. Regenerate with `pnpm screenshots`.

## Features by role

**Employee**
- File a leave request: full day, morning or afternoon half; the form shows working days (weekends and holidays excluded) and balance as you type
- Draft, submit, cancel before the leave starts; attach a medical certificate (PDF/JPG/PNG, ≤ 5 MB, checked by file content)
- Team calendar for the department; own payslips, printable

**Manager** (everything an Employee does, plus)
- Approve or reject direct reports' requests, with a note. Nobody approves their own request

**HR**
- Employees: add, edit, end employment (never deleted), salary history, roles
- Payroll runs: `DRAFT → CALCULATED → APPROVED → LOCKED`, with warnings before approval (tax cap, pending unpaid leave, mid-month joiners)
- Leave types and holidays; audit log of every sensitive write
- All of the above in Thai, Buddhist Era dates, `฿ 32,450.00`

## Why the payroll numbers can be trusted

- **Money is integer satang.** No floats. Intermediate maths is in `decimal.js`, rounded half-up to the satang at the end of each line; social security rounds to whole baht.
- **Cumulative withholding tax.** Each month's tax is the year-to-date tax on projected annual income minus what was already withheld, not a flat monthly guess.
- **Golden cases + an independent Python model.** `docs/payroll_reference.py` is a separate implementation that generates `docs/payroll-golden.json` (9 payroll cases, 10 social-security edge cases). The engine must match to the satang, and CI regenerates the file and fails on any diff, so the golden file cannot be edited to make a test pass.
- **Property tests** (fast-check, 8 properties) on the engine: net = gross − social security − withholding, withholding never negative or above take-home, net never negative, monthly withholding adds up to the annual tax, higher pay never lowers tax, whole satang only, deterministic.
- **Four-eyes approval.** The person who approves a run cannot be the one who calculated it.
- **Locked in the database.** A `LOCKED` run and its payslips are immutable by service check *and* a database trigger; leave in a locked month cannot change either.
- **Authorization is server-side** in every action (`requireRole()`), and every sensitive write writes an audit row in the same transaction.

## Tech stack

Next.js 16 (App Router) · TypeScript strict · Tailwind v4 · Prisma 7 + PostgreSQL (Neon) · Auth.js (Credentials, JWT) ·
Zod · decimal.js · Vitest · Playwright + axe-core · GitHub Actions · pnpm · Vercel

Layers: `app/` (UI) → `src/server/services/` (use cases, auth, transactions, audit) → `src/domain/` (pure logic, no I/O) → `src/server/db/`.
Why the payslip PDF is browser print, why `calculateRun` writes in batch, and other choices: [docs/DECISIONS.md](docs/DECISIONS.md).

### Tests

Counts from the last full run on this branch (`pnpm test`, `pnpm test:e2e`):

| Layer | Result |
| --- | --- |
| Unit (domain, helpers) | 741 tests in 36 files |
| Integration (real Postgres) | 313 tests in 12 files |
| End-to-end (Playwright, Chromium) + axe | 46 tests; no serious or critical accessibility violations |

`src/domain/leave` and `src/domain/payroll` are held at 100% branch coverage by CI.
Lighthouse on the production build (mobile and desktop, five pages): [docs/LIGHTHOUSE.md](docs/LIGHTHOUSE.md), re-run with `pnpm lighthouse`.

## Limits and assumptions

**This is a demonstration. It is not tax or legal advice.** Rates and rules below were checked against public
sources when written and must be re-checked before any real use. Full list: [docs/SPEC.md §4.4](docs/SPEC.md).

| # | Assumption |
| --- | --- |
| A1 | Social security (s.33): employee 5%, wage ceiling ฿ 17,500 (max ฿ 875), 2569–2571 |
| A2 | Minimum insurable wage ฿ 1,650; contribution rounded to whole baht (50 satang rounds up); no contribution in a month with no pay |
| A3 | Unpaid-leave deduction = salary ÷ 30 × days (configurable: ÷ 30 or ÷ actual working days) |
| A4 | Only basic allowances: 50% expense deduction capped at ฿ 100,000, personal ฿ 60,000, social security as paid |
| A5 | Statutory leave floors: sick pay ≤ 30 working days/year, personal ≥ 3, annual leave ≥ 6 after one year |
| A6 | Tax year = calendar year; everyone works the full year. Mid-month joiners and leavers get a full month (flagged on the run page) |
| A7 | The demo clock is frozen at 15 Dec 2569 through one server-side clock; audit time and sessions use real time |
| A8 | Withholding never exceeds take-home pay; any shortfall carries to next month. v1 does not refund over-withholding |

Not built (v1): overtime and shifts, provident fund, bonus, real PND.1 / SSO filings, bank transfers, per-person tax allowances, multi-company, English UI, dark theme.
The demo account buttons sign in with no password because the database is fictional and wiped nightly; never enable `DEMO_MODE` on real data.

## Run it locally

Needs Node 24 (`nvm use`), pnpm and Docker (Postgres on port 5434).

```
cp .env.example .env      # then set AUTH_SECRET: openssl rand -base64 32
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed              # a fictional 15-person company
pnpm dev
```

| Command | Does |
| --- | --- |
| `pnpm lint && pnpm typecheck` | static checks |
| `pnpm test` | unit + integration (integration needs the database up) |
| `pnpm build && pnpm test:e2e` | Playwright + axe on a production build (`pnpm exec playwright install chromium` once) |
| `pnpm build && pnpm lighthouse` | Lighthouse on five pages; writes [docs/LIGHTHOUSE.md](docs/LIGHTHOUSE.md) |
| `pnpm build && pnpm screenshots` | regenerates `docs/screenshots/` from seed data |

`lighthouse` and `screenshots` use the e2e database (wiped each run) and a frozen demo date, like CI.
Demo mode, nightly reset and deployment (Vercel + Neon): [docs/OPERATIONS.md](docs/OPERATIONS.md).
Scope: [docs/SPEC.md](docs/SPEC.md) · test plan: [docs/TEST_PLAN.md](docs/TEST_PLAN.md).
