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
สำหรับ cron ที่ reset เดโมบนเซิร์ฟเวอร์ (อย่าใส่ตัวแปรนี้ใน `.env` ของเครื่องพัฒนา):

```
ALLOW_REMOTE_RESET=yes pnpm db:reset-demo
```

## Tests

`pnpm test` runs unit and integration tests; integration tests need the database up and use
`TEST_DATABASE_URL` (a separate `*_test` database, truncated between tests).

E2E (Playwright + axe) runs against a production build and its own `*_e2e` database, wiped on every run:

```
pnpm exec playwright install chromium   # once
pnpm build && pnpm test:e2e
```

Scope and rules: [docs/SPEC.md](docs/SPEC.md) · tests: [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
