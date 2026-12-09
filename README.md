# Mini HRIS + Payroll

Portfolio project: a Thai HRIS (leave → approval → monthly payroll → payslip). All data is fictional.

## เริ่มต้นใช้งาน

ต้องมี Node 24 (`.nvmrc`; รัน `nvm use`), pnpm และ Docker ฐานข้อมูลใช้ port 5434 ของเครื่อง

```
cp .env.example .env      # แล้วตั้ง AUTH_SECRET: openssl rand -base64 32
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed              # บริษัทสมมติ 15 คน
pnpm dev
```

ถ้ามี `.env` อยู่แล้ว ให้เทียบกับ `.env.example` ว่ามีตัวแปรใหม่ที่ยังไม่ได้เพิ่มหรือไม่

### DEMO_MODE และ DEMO_TODAY

| ตัวแปร | ความหมาย |
| --- | --- |
| `DEMO_MODE` | ค่า `"true"` เท่านั้นที่เปิดโหมดสาธิต: หน้า `/login` มีปุ่มเข้าใช้เป็นพนักงาน หัวหน้า และ HR ค่าอื่นปิดทั้งปุ่มและฝั่ง server |
| `DEMO_TODAY` | "วันนี้" ของกฎทางธุรกิจในโหมดสาธิต (SPEC A7) รูปแบบ `YYYY-MM-DD` ปี ค.ศ. เช่น `"2026-12-15"` ส่วน audit log, session และ `createdAt`/`updatedAt` ใช้เวลาจริง |

เมื่อ `DEMO_MODE="true"` ต้องมี `DEMO_TODAY` เสมอ ไม่เช่นนั้น `pnpm dev`, `build` และ `start` จะหยุดพร้อมข้อความบอกสิ่งที่ต้องแก้

ผู้ใช้จาก seed เข้าสู่ระบบด้วยอีเมล `@example.com` และ `SEED_USER_PASSWORD` ได้ด้วย

### ล้างข้อมูลสาธิต

**เมื่อ seed เปลี่ยน (`prisma/seed.ts`) ให้ใช้ `pnpm db:reset-demo` แทน `pnpm db:seed`** เพราะ `db:seed`
แค่เพิ่มหรืออัปเดตแถว ไม่ลบแถวเก่าที่ seed ไม่มีแล้ว หรือข้อมูลที่เพิ่มภายหลัง (เช่น ใบลาหรือการปรับเงินเดือน)
ใช้ `db:seed` เฉพาะตอนฐานข้อมูลยังว่าง

```
pnpm db:reset-demo        # ลบข้อมูลทุกตารางใน DATABASE_URL แล้ว seed ใหม่
```

คำสั่งนี้ทำงานเมื่อ `DEMO_MODE="true"` เท่านั้น และพิมพ์ชื่อ host กับฐานข้อมูลก่อนลบ
ถ้า host ไม่ใช่ `localhost` หรือ `127.0.0.1` จะปฏิเสธ เว้นแต่ส่ง `ALLOW_REMOTE_RESET=yes` มาด้วย
สำหรับ reset เดโมบนเซิร์ฟเวอร์ (อย่าใส่ตัวแปรนี้ใน `.env` ของเครื่องพัฒนา) ต้องมี `SEED_USER_PASSWORD` ด้วย:

```
ALLOW_REMOTE_RESET=yes pnpm db:reset-demo
```

## Deploy

Staging: Vercel (functions ที่ `sin1`) + Neon Postgres (Singapore) ตั้งค่า build และ region อยู่ใน `vercel.json`

- Production build รัน `next build` แล้วตามด้วย `prisma migrate deploy` (`scripts/vercel-build.ts`)
- Preview build ไม่รัน migration เพราะใช้ฐานข้อมูลเดียวกับ production ข้อมูลที่แก้ใน preview จึงเห็นใน production ด้วย
  และ PR ที่เปลี่ยน schema อาจใช้ใน preview ไม่ได้จนกว่าจะ merge

### Environment variables บน Vercel (Production และ Preview)

| ตัวแปร | ค่า |
| --- | --- |
| `DATABASE_URL` | connection string แบบ **pooled** ของ Neon แอปใช้ตัวนี้ |
| `DATABASE_URL_UNPOOLED` | แบบ **direct** ใช้เฉพาะ migration ถ้าไม่ตั้งจะใช้ `DATABASE_URL` |
| `AUTH_SECRET` | key เซ็น session: `openssl rand -base64 32` |
| `DEMO_MODE` | `true` เปิดปุ่มเข้าใช้แบบสาธิต ใครก็เข้าเป็น HR ได้ ใช้กับข้อมูลสมมติเท่านั้น |
| `DEMO_TODAY` | `2026-12-15` ต้องมีเมื่อ `DEMO_MODE=true` ไม่เช่นนั้น build จะไม่ผ่าน |
| `SEED_USER_PASSWORD` | รหัสของผู้ใช้จาก seed (แอปไม่อ่านตอนรัน ค่าที่ใช้จริงคือค่าที่ส่งให้ reset-demo) |

`VERCEL_ENV` Vercel ตั้งให้เอง

### GitHub Actions secrets

| Secret | ค่า |
| --- | --- |
| `DATABASE_URL` | connection string แบบ **direct** ของฐานข้อมูลเดียวกัน |
| `SEED_USER_PASSWORD` | รหัสของผู้ใช้จาก seed บน staging |

### reset-demo

**ลบข้อมูลทุกตาราง** แล้ว seed ใหม่ รันอัตโนมัติทุกคืนเวลา 03:00 น. (เวลาไทย; cron `0 20 * * *` UTC)
และกดรันเองได้จาก branch `main`: GitHub → Actions → **reset-demo** → **Run workflow** (หรือ `gh workflow run reset-demo.yml`)

workflow รัน `pnpm db:deploy` แล้ว `pnpm db:reset-demo` (`DEMO_MODE=true`, `ALLOW_REMOTE_RESET=yes`)
ขั้นแรกตรวจว่ามี secret `DATABASE_URL` และ `SEED_USER_PASSWORD` ถ้าขาดจะล้มทันทีก่อน checkout และไม่แตะฐานข้อมูล
รันได้ทีละครั้ง (concurrency) และหมดเวลาใน 15 นาที
GitHub อาจเริ่มรอบตามเวลาช้ากว่ากำหนดเล็กน้อย และจะปิด schedule เองถ้า repo ไม่มีความเคลื่อนไหว 60 วัน

## Tests

`pnpm test` runs unit and integration tests; integration tests need the database up and use
`TEST_DATABASE_URL` (a separate `*_test` database, truncated between tests).

E2E (Playwright + axe) runs against a production build and its own `*_e2e` database, wiped on every run:

```
pnpm exec playwright install chromium   # once
pnpm build && pnpm test:e2e
```

Scope and rules: [docs/SPEC.md](docs/SPEC.md) · tests: [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
