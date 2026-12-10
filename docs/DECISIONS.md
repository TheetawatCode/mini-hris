# Decisions

## Lighthouse เป็นสคริปต์รันเอง ไม่ใช่ Lighthouse CI (M7c)

TEST_PLAN §1 เขียนว่า "Lighthouse CI" ตัดสินใจใช้ `pnpm lighthouse` (แพ็กเกจ `lighthouse` เป็น devDependency) แทน:
ต้องมี production build + ฐานข้อมูล + ล็อกอินก่อนวัด ซึ่งสคริปต์ทำเองได้ (`scripts/lighthouse.ts` ใช้เซิร์ฟเวอร์เหมือน e2e)
และคะแนน Performance แกว่งตามเครื่อง จึงไม่เหมาะเป็นเกณฑ์ที่ทำให้ PR แดง ผลล่าสุดอยู่ที่ `docs/LIGHTHOUSE.md`
ค่าที่ใช้คือค่าเริ่มต้นของ Lighthouse; สคริปต์ล้มถ้าหน้าถูกเปลี่ยนเส้นทาง (กันวัดหน้า login แทนหน้าจริง)

`app/robots.ts` อนุญาตทุกเส้นทาง: `Disallow: /` ทำให้ audit `is-crawlable` ตกทุกหน้า (SEO 63) คนที่ยังไม่ล็อกอินถูก proxy ส่งไป `/login` อยู่แล้ว

## calculateRun เขียนสลิปแบบ batch, transaction 20 วินาที, maxDuration 60 วินาที (M7b)

**ปัญหา:** `calculateRun` upsert สลิปทีละคน (1 + N คำสั่ง) ใน interactive transaction เดียว ทุกคำสั่งรอ
หนึ่ง round trip; reset-demo #3 จาก GitHub runner ไป Neon (`aws-ap-southeast-1`) ล้มด้วย P2028 (timeout 5 วินาทีของ Prisma)
PR #12 แก้ชั่วคราวด้วย timeout 60 วินาที

**ตัดสินใจ:** อ่านข้อมูลทั้งรอบครั้งเดียว (พนักงาน+เงินเดือน, ใบลา, วันหยุดของเดือน, YTD) แล้วเขียนสลิปด้วย 3 คำสั่ง
ไม่ว่ากี่คน: `deleteMany` คนที่หลุดรอบ → `UPDATE … FROM unnest(...) RETURNING` แถวที่มีอยู่ (id สลิปคงเดิม)
→ `createMany` คนใหม่ ยังอยู่ใน transaction เดียว, lock รอบด้วย `SELECT * … FOR UPDATE` คำสั่งเดียว
ผลเงินไม่เปลี่ยน: golden, property test และ golden-seed ผ่านโดยไม่แก้ค่าคาดหวัง

**วัดผล** (`pnpm bench:payroll`: ฐานข้อมูล docker ผ่าน proxy ที่หน่วง round trip; seed 15 คน; คำนวณ ธ.ค. 3 ครั้ง):

| round trip | จำลอง | คำสั่งต่อ calculate | calculate ก่อน → หลัง | seed ทั้งหมด ก่อน → หลัง |
|---|---|---|---|---|
| 0 ms | เครื่อง local | 26 → 12 | ~115 → ~70 ms | 3.4 → 2.9 s |
| 4 ms | Vercel `sin1` → Neon Singapore | 26 → 12 | ~190 → ~80 ms | 5.5 → 4.1 s |
| 230 ms | GitHub runner (US) → Neon Singapore | 26 → 12 | ~6.4 → ~3.1 s | 184 → 142 s |

ยังไม่ได้วัดกับ Neon จริง (ไม่ส่ง connection string ผ่านแชต) วัดซ้ำได้ด้วย `BENCH_DATABASE_URL` ของ Neon branch ที่ชื่อลงท้าย `_bench`

- `PAYROLL_TRANSACTION`: timeout 60 → 20 วินาที (มากกว่า 6 เท่าของกรณีช้าสุดที่วัด, เผื่อ Neon compute ตื่นจาก suspend), maxWait 15 → 10 วินาที
- `maxDuration = 60` ที่ `/hr/payroll` และ `/hr/payroll/[runId]` (Server Action ใช้ค่าของหน้า) Vercel Hobby กับ Fluid compute
  (เปิดเป็นค่าเริ่มต้น) มี default และเพดาน 300 วินาที (vercel.com/docs/functions/configuring-functions/duration, ธ.ค. 2569);
  60 > timeout + maxWait (30) และคำขอที่ค้างล้มในหนึ่งนาทีแทนห้านาที

**ผลที่ตามมา:** มี raw SQL หนึ่งคำสั่งใน `writePayslips`; ถ้าเพิ่มคอลัมน์ใน `Payslip` ต้องแก้ทั้ง `columns()` และ SQL นี้
(integration test เทียบผลกับ engine จะจับได้ถ้าลืม)

## reset-demo ทุกคืนช่วงดึก (M7b)

GitHub Actions `schedule` เป็น UTC เสมอ: `17 19 * * *` = 02:17 น. เวลาไทยของวันถัดไป (ไทยไม่มี daylight saving)
ไม่ใช้นาทีที่ 0 เพราะ GitHub มักเลื่อนงานช่วงต้นชั่วโมง (รอบแรกที่ตั้ง `0 20 * * *` รันจริง 15:40 น. ช้าไปราว 12 ชม.)
ขั้นแรกของ job ตรวจ secret ก่อน checkout; concurrency group เดียวกับการกดรันเอง (`cancel-in-progress: false`) จึงไม่รันซ้อน
`timeout-minutes: 15` (seed ที่ round trip 230 ms ใช้ ~2.5 นาที)

## สลิปเป็น PDF ผ่านการพิมพ์ของเบราว์เซอร์ ไม่ใช้ react-pdf

**ปัญหา:** ทดลองก่อน M5 พบว่า `@react-pdf/renderer` 4.9.2 (`@react-pdf/render` 4.7.2) จัดตำแหน่งวรรณยุกต์และสระบน/ล่างของไทยผิด:
เยื้องขวา จน `ปี่` ทับหางตัว ป สาเหตุคือ `renderGlyphs` ไม่ scale ค่า `xOffset`/`yOffset`

**ตัดสินใจ:** สลิปใช้หน้าเว็บ + CSS `@media print` และ `window.print()` ให้เบราว์เซอร์จัดตัวอักษรไทยและบันทึกเป็น PDF
ไม่ใช้ `pnpm patch` เพราะต้องดูแล patch ของ dependency เองทุกครั้งที่อัปเกรด

**ผลที่ตามมา:** ไม่มีไฟล์ PDF จาก server; หน้าตาไฟล์ขึ้นกับเบราว์เซอร์ของผู้ใช้
