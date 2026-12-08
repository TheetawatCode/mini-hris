# Mini HRIS + Payroll — Product & Technical Spec

> สถานะ: v1 · 3 ธ.ค. 2569 · เจ้าของ: ธีตวัฒน์
> เอกสารนี้คือแหล่งความจริงของขอบเขตงาน Claude Code อ่านคู่กับ `CLAUDE.md` และ `docs/TEST_PLAN.md`
> ข้อมูลทั้งหมดในระบบเป็นข้อมูลสมมติ

## 1. เป้าหมาย

ระบบ HR ขนาดเล็กสำหรับบริษัทไทย 10–50 คน ครอบคลุม **ลา → อนุมัติ → คำนวณเงินเดือน → สลิป** ครบทั้งวงจร เพื่อใช้เป็นงานโชว์ใน Portfolio ที่ HR ไทยเปิดดูแล้วเชื่อว่า "ทำระบบจริงได้"

ตัวชี้วัดความสำเร็จ
1. ผู้ชมกด Demo login แล้วเดินครบวงจรได้ภายใน 3 นาที โดยไม่ต้องอ่านคู่มือ
2. ตัวเลขในสลิปตรงกับไฟล์ golden (`docs/payroll-golden.json`) ทุกสตางค์
3. CI เขียวทุก PR; Lighthouse ≥ 90 ทั้ง Performance, Accessibility, Best Practices บนหน้า dashboard, leave และ payslip

### Bullet สำหรับ Resume (ร่าง ใช้ได้เมื่อของจริงทำเสร็จ)
- Built a Thai HRIS + payroll web app (Next.js, TypeScript, Prisma/PostgreSQL) covering leave requests, approvals and monthly payroll with Social Security and cumulative PIT withholding, verified to the satang against hand-computed golden cases.
- Designed role-based access (employee / manager / HR) enforced server-side, an audit log on every payroll and approval action, and a locked, immutable payroll run.
- Shipped with CI on GitHub Actions: Vitest unit and integration tests, Playwright E2E with axe accessibility checks, and Lighthouse budgets ≥ 90.

## 2. ผู้ใช้และสิทธิ์

| Role | ทำอะไรได้ |
|---|---|
| `EMPLOYEE` | ดูแดชบอร์ดตัวเอง, ยื่น/ยกเลิกใบลาของตัวเอง, ดูปฏิทินทีม, ดู/พิมพ์สลิปของตัวเอง |
| `MANAGER` | ทุกอย่างของ EMPLOYEE + อนุมัติ/ไม่อนุมัติใบลาของลูกทีมโดยตรง |
| `HR` | ทุกอย่าง + จัดการพนักงาน, ประเภทลา, วันหยุด, รอบเงินเดือน, ดูสลิปทุกคน, audit log |

กฎ: ตรวจสิทธิ์ที่ฝั่ง server ทุกครั้ง (Server Action / Route Handler) ผ่าน helper ตัวเดียว `requireRole()` / `requireSelfOrRole()` การซ่อนปุ่มใน UI ไม่นับเป็นการตรวจสิทธิ์ ผู้อนุมัติต้องไม่ใช่คนเดียวกับผู้ยื่น

**Demo login:** หน้า login มีปุ่ม 3 ปุ่ม "เข้าใช้เป็นพนักงาน / หัวหน้า / HR" ล็อกอินบัญชี seed โดยไม่ต้องพิมพ์รหัส ปุ่มเหล่านี้ทำงานเฉพาะเมื่อ `DEMO_MODE=true` และฐานข้อมูล demo จะ reset ทุกคืน ขณะ `DEMO_MODE=true` ห้ามแก้อีเมล, role และห้ามบันทึกการพ้นสภาพของบัญชี demo ทั้ง 3 บัญชี (บังคับใน service และแสดงเหตุผลใน UI)

## 3. ขอบเขต v1

### 3.1 พนักงาน (HR)
- รายชื่อ (ค้นหา, กรองตามแผนก/สถานะ), เพิ่ม, แก้ไข, พ้นสภาพ (soft delete ด้วย `endDate` ห้ามลบจริง)
- ฟิลด์: รหัสพนักงาน, ชื่อ-นามสกุล (ไทย), อีเมล, แผนก, ตำแหน่ง, หัวหน้า, วันเริ่มงาน, เงินเดือนฐาน, เข้าประกันสังคมหรือไม่ (ม.33), role (`EMPLOYEE`/`MANAGER`/`HR`)
- การเพิ่มพนักงานสร้าง `User` ตาม role ที่เลือกโดยยังไม่มีรหัสผ่าน จึงยังเข้าสู่ระบบไม่ได้ และแสดงป้าย "ยังไม่เปิดใช้บัญชี"
- การเปลี่ยน role บันทึก audit log; HR เปลี่ยน role ของตัวเองหรือบันทึกการพ้นสภาพของตัวเองไม่ได้
- ประวัติเงินเดือน (`SalaryChange` มีวันที่มีผล) เพื่อรองรับการขึ้นเงินเดือนกลางปี เพิ่มรายการใหม่เท่านั้น ไม่แก้รายการเดิม
- เงินเดือนฐานต้องไม่ต่ำกว่าฐานค่าจ้างขั้นต่ำของประกันสังคม (1,650 บาท ปี 2569, A2) ตรวจทั้งใน service และฟอร์ม ข้อความ: "เงินเดือนฐานต้องไม่ต่ำกว่า ฿ 1,650.00"
- วันที่มีผลของ `SalaryChange`, วันเริ่มงาน (ของพนักงานใหม่ หรือเมื่อแก้เป็นค่าใหม่) และวันสุดท้ายของการทำงาน (พ้นสภาพ) ต้องอยู่หลังวันสุดท้ายของเดือนของ `PayrollRun` ล่าสุดที่ `APPROVED` หรือ `LOCKED` รวมถึงเดือนก่อนหน้าที่ไม่เคยมีรอบ ข้อความ: "เดือนนี้ปิดรอบเงินเดือนแล้ว เลือกวันที่มีผลหลังรอบล่าสุด"

### 3.2 การลา
- ประเภทลา (HR ตั้งค่าได้): ลาพักร้อน, ลาป่วย, ลากิจ, ลาไม่รับค่าจ้าง แต่ละประเภทกำหนด `daysPerYear`, `paid`, `requiresAttachment` (ลาป่วย ≥ 3 วัน)
- ยื่นใบลา: เต็มวัน / ครึ่งเช้า / ครึ่งบ่าย; ระบบนับเฉพาะ **วันทำงาน** (ไม่นับ ส–อา และวันหยุดในตาราง `Holiday`)
  - ลาวันเดียว: เต็มวัน, ครึ่งเช้า หรือครึ่งบ่าย; ลาหลายวัน: วันแรกเต็มวันหรือครึ่งบ่าย, วันสุดท้ายเต็มวันหรือครึ่งเช้า
  - ใบลาคร่อมปีแยกจำนวนวันตามปีของวันที่ลาจริง และตัดยอดของแต่ละปี
- สถานะเดียวกับ Design System: `DRAFT` ฉบับร่าง → `PENDING` รออนุมัติ → `APPROVED` อนุมัติแล้ว / `REJECTED` ไม่อนุมัติ; และ `CANCELLED` (ผู้ยื่นยกเลิกได้ก่อนวันลาเริ่ม)
- ฉบับร่าง: บันทึกร่าง → แก้ → ยื่น; แก้ไขได้เฉพาะ `DRAFT` (ใบที่ยื่นแล้วต้องยกเลิกแล้วยื่นใหม่); ร่างไม่กันยอด ระบบตรวจยอด ช่วงซ้อน สิทธิ์ตามอายุงาน และไฟล์แนบตอนยื่น; ผู้ยื่นยกเลิกร่างได้ทุกเมื่อ
- ยอดคงเหลือ = สิทธิ์ทั้งปี − อนุมัติแล้ว − รออนุมัติ (กันยอดไว้ตั้งแต่ยื่น) ห้ามยื่นเกินยอด ยกเว้นลาไม่รับค่าจ้าง
- ห้ามยื่นช่วงที่ซ้อนกับใบลาที่ `PENDING`/`APPROVED` ของตัวเอง เทียบทีละครึ่งวัน (ครึ่งเช้าของใบเดิม + ครึ่งบ่ายของใบใหม่ในวันเดียวกันไม่ถือว่าซ้อน)
- สิทธิ์ตามอายุงาน: `LeaveType.minServiceMonths` (พักร้อน 12, ประเภทอื่น 0) วันเริ่มมีสิทธิ์ = วันเริ่มงาน + จำนวนเดือน ถ้าเดือนนั้นไม่มีวันที่ตรงกันใช้วันสุดท้ายของเดือน (เริ่มงาน 29 ก.พ. → 28 ก.พ.) วันลาทุกวันต้องตกตั้งแต่วันนั้น ใบที่คร่อมวันเริ่มมีสิทธิ์ยื่นไม่ได้ทั้งใบ ข้อความ: "มีสิทธิ์ลาพักร้อนตั้งแต่ [วันที่ พ.ศ.]" เมื่อมีสิทธิ์แล้วได้ `daysPerYear` เต็ม ไม่คิดตามสัดส่วน หน้า `/leave` แสดงวันที่เริ่มมีสิทธิ์แทนยอดคงเหลือสำหรับคนที่ยังไม่ครบ
- ไฟล์แนบ (เช่น ใบรับรองแพทย์เมื่อลาป่วยตั้งแต่ 3 วันทำงาน): ใบลาละ 1 ไฟล์ เก็บใน `LeaveAttachment` (bytea) รับ PDF/JPG/PNG ไม่เกิน 5 MB ตรวจชนิดจากเนื้อไฟล์ (magic bytes) ไม่เชื่อนามสกุลหรือ MIME ที่ browser ส่งมา ดาวน์โหลดได้เฉพาะผู้ยื่น หัวหน้าโดยตรง และ HR ผ่าน Route Handler ที่ส่ง `Content-Disposition: attachment` และ `X-Content-Type-Options: nosniff` (ห้ามเปิด inline)
- ใบลาที่มีวันใดตกในช่วงที่รอบเงินเดือน `APPROVED` หรือ `LOCKED` แล้ว (ถึงวันสุดท้ายของเดือนของรอบ `APPROVED`/`LOCKED` ล่าสุด รวมเดือนก่อนหน้าที่ไม่เคยมีรอบ) สร้าง แก้ไข ยกเลิก อนุมัติ หรือไม่อนุมัติไม่ได้
- ปฏิทินทีม: มุมมองเดือน แสดงใครลาวันไหน (ประเภทลาแสดงเฉพาะ HR/หัวหน้า; พนักงานเห็นแค่ "ลา")

### 3.3 เงินเดือน (HR)
วงจรรอบเงินเดือน (เดือนละ 1 รอบ):

```
DRAFT ──calculate──▶ CALCULATED ──approve──▶ APPROVED ──lock──▶ LOCKED
   ▲                     │
   └──── recalculate ────┘   (คำนวณซ้ำได้จนกว่าจะ approve)
```

- รอบรันเรียงเดือนภายในปี ห้ามข้ามเดือน: สร้างรอบเดือน m ได้เมื่อ m = 1 หรือรอบเดือน m − 1 `LOCKED` แล้ว, ไม่มีรอบอื่นที่ยังไม่ `LOCKED` และ "วันนี้" (clock, A7) ถึงวันที่ 1 ของเดือนนั้นแล้ว (รอบแรกของปีต้องเป็น ม.ค.; ถ้ามีรอบของปีก่อน ธ.ค. ของปีก่อนต้อง `LOCKED`)
- `calculate` สร้าง `Payslip` ให้พนักงานที่ active วันใดวันหนึ่งในเดือนนั้นทุกคน (คำนวณซ้ำได้ ผลเหมือนเดิมถ้าข้อมูลไม่เปลี่ยน และไม่สร้างสลิปซ้ำ) จาก
  - เงินเดือนฐาน = `SalaryChange` ล่าสุดที่มีผลภายในวันสุดท้ายของเดือน ไม่คิดตามสัดส่วน
  - วันลาไม่รับค่าจ้าง = ครึ่งวันทำงานของใบลาไม่รับค่าจ้างที่ `APPROVED` ซึ่งตกในเดือนนั้น (ใบที่คร่อมเดือนแยกนับตามเดือน)
  - ยอดสะสม (YTD) = ผลรวมสลิปเดือน 1 … m − 1 ของปีเดียวกันที่ `LOCKED` เท่านั้น
  - คำนวณด้วย payroll engine (§4) เท่านั้น; ถ้า net ของใครติดลบ calculate ล้มทั้งรอบ พร้อมรหัสพนักงาน (ไม่ควรเกิด เพราะเงินเดือนฐาน ≥ 1,650 และวันลาไม่รับค่าจ้าง ≤ วันทำงานของเดือน)
- หน้ารอบแสดงคำเตือนก่อน approve (ไม่บล็อก): สลิปที่ภาษีหัก ณ ที่จ่ายถูกจำกัดตาม A8 (`whtShortfall > 0`), ใบลาไม่รับค่าจ้างในเดือนนั้นที่ยัง `PENDING`, และ "เข้างาน/พ้นสภาพกลางเดือน ระบบยังไม่คิดตามสัดส่วน" พร้อมรายชื่อ (A6)
- ตั้งแต่ `APPROVED` ใบลาและเงินเดือนในเดือนนั้นแก้ไม่ได้ (เหมือน `LOCKED`) เพื่อให้สลิปที่ lock ตรงกับข้อมูลที่อนุมัติ
- ทุกการเปลี่ยนสถานะ (สร้าง, calculate, approve, lock) บันทึก `AuditLog` ใน transaction เดียวกัน
- `LOCKED` แล้วข้อมูลรอบนั้นและสลิปห้ามเปลี่ยน (บังคับทั้งใน service และ DB constraint/trigger)
- ผู้ approve ต้องเป็นคนละคนกับผู้ calculate (four-eyes) — ใน demo มีบัญชี HR สองคน
- สลิป: หน้าเว็บที่พิมพ์ได้ (ปุ่ม "พิมพ์ / บันทึกเป็น PDF"); แสดงวันที่ พ.ศ., จำนวนเงิน `฿ 32,450.00`, แถบหัวสีกรมท่าตาม Design System

### 3.4 แดชบอร์ด
- แถบสรุปกระจก (SummaryStrip): คำขอรออนุมัติ, ลาวันนี้, วันจ่ายเงินเดือนรอบถัดไป, (พนักงาน) วันลาพักร้อนคงเหลือ
- ใต้แถบ: รายการรออนุมัติ (หัวหน้า/HR), ใบลาล่าสุดของฉัน, สลิปล่าสุด
- ห้าม KPI สมมติ กราฟ หรือลูกศรเทรนด์ที่ไม่มีข้อมูลรองรับ

### 3.5 Audit log
บันทึกทุกการ: อนุมัติ/ไม่อนุมัติใบลา, calculate/approve/lock รอบเงินเดือน, แก้เงินเดือนฐาน, เพิ่ม/แก้ไข/พ้นสภาพพนักงาน, เปลี่ยน role — เก็บ `actorId`, `action`, `entity`, `entityId`, `before`, `after` (JSON), `at`

### Non-goals (v1)
OT และค่ากะ, กองทุนสำรองเลี้ยงชีพ, โบนัส, ยื่น ภ.ง.ด.1 / สปส.1-10 จริง, โอนเงินธนาคาร, ลดหย่อนภาษีรายคน (ใช้เฉพาะลดหย่อนพื้นฐาน), หลายบริษัท, UI ภาษาอังกฤษ, ธีมมืด, แอปมือถือ

เลื่อนไป v2: การเชิญผู้ใช้และตั้ง/รีเซ็ตรหัสผ่าน, การจ่ายเงินเดือนย้อนหลัง (backpay), คิดสิทธิ์ลาตามสัดส่วนอายุงาน (pro-rate)

## 4. กฎการคำนวณเงินเดือน

> ทั้งหมดอยู่ใน `src/domain/payroll/` เป็น **pure functions** ไม่แตะ DB/เวลา/ENV ค่าคงที่ตามปีภาษีอยู่ใน `src/domain/payroll/config/2569.ts`
> โมเดลอ้างอิง: `docs/payroll_reference.py` ผลลัพธ์อ้างอิง: `docs/payroll-golden.json`

### 4.1 หน่วยและการปัดเศษ
- เก็บเงินเป็น **สตางค์ (integer)** ทุกที่ (DB: `Int`, TS: `number` ที่เป็นจำนวนเต็ม หรือ branded type `Satang`) ห้ามใช้ float กับเงิน
- คำนวณระหว่างทางด้วย decimal library (`decimal.js`) แล้วปัด **half-up** เป็นสตางค์เมื่อจบแต่ละบรรทัด

### 4.2 สูตรต่อพนักงานต่อเดือน
1. `dailyRate = baseSalary / 30` (A3)
2. `unpaidDeduction = min(baseSalary, round2(baseSalary × unpaidLeaveDays / 30))` (ครึ่งวัน = 0.5; ปัดครั้งเดียว ไม่ปัดรายวัน)
3. `gross = baseSalary − unpaidDeduction` (v1 ไม่มีรายได้อื่น)
4. `sso = roundBaht(clamp(gross, 1,650, 17,500) × 5%)` ถ้าพนักงานเข้า ม.33 (A1, A2); ถ้า `gross = 0` แล้ว `sso = 0`
5. `wht` = ภาษีหัก ณ ที่จ่ายแบบสะสม (4.3) ไม่เกิน `max(0, gross − sso)` (A8)
6. `net = gross − sso − wht`

### 4.3 ภาษีหัก ณ ที่จ่ายแบบสะสม (cumulative)
ที่เดือน `m` (1–12) ให้ `r = 13 − m` (จำนวนเดือนที่เหลือรวมเดือนนี้)

```
projectedIncome = ytdGross + gross_m + baseSalary_m × (r − 1)
projectedSso    = ytdSso   + sso_m   + sso(baseSalary_m) × (r − 1)
expense         = min(projectedIncome × 50%, 100,000)
netIncome       = max(0, projectedIncome − expense − 60,000 − projectedSso)
annualTax       = progressive(netIncome)
due_m           = max(0, round2((annualTax − ytdWht) / r))
wht_m           = min(due_m, max(0, gross_m − sso_m))     // A8
whtShortfall_m  = due_m − wht_m
```

- เดือนอนาคตใช้ **เงินเดือนฐาน** ไม่ใช่ gross ของเดือนนี้ — การลาไม่รับค่าจ้างเดือนเดียวจะไม่ถูกฉายไปทั้งปี
- เดือนธันวาคม `r = 1` ทำให้ยอดหักทั้งปีเท่ากับภาษีทั้งปีพอดี เมื่อไม่มีลาไม่รับค่าจ้าง เงินเดือนฐานไม่ลดลงกลางปี และไม่มีเดือนที่ถูกจำกัดตาม A8 (คุณสมบัตินี้ต้องมีเทสต์) ถ้ามีลาไม่รับค่าจ้าง ยอดหักอาจเกินภาษีทั้งปีได้ (A8)
- ส่วนที่หักไม่ได้เพราะ A8 (`whtShortfall`) ไม่ได้หายไป เดือนถัดไปจะคำนวณ `annualTax − ytdWht` ใหม่และเก็บส่วนนั้นต่อ
- อัตราขั้นบันได (เงินได้สุทธิ): 0–150,000 ยกเว้น · 150,001–300,000 5% · 300,001–500,000 10% · 500,001–750,000 15% · 750,001–1,000,000 20% · 1,000,001–2,000,000 25% · 2,000,001–5,000,000 30% · เกิน 5,000,000 35%

### 4.4 สมมติฐานที่ต้องตรวจก่อนอ้างว่า "ตรงกฎหมาย"

| # | สมมติฐาน | ที่มา / สถานะ |
|---|---|---|
| A1 | ประกันสังคม ม.33 อัตราลูกจ้าง 5% เพดานค่าจ้าง 17,500 บาท (สมทบสูงสุด 875 บาท) ตั้งแต่ 1 ม.ค. 2569–2571 | ข่าวมติ ครม. และไทยรัฐ ธ.ค. 2568 — ตรวจกับประกาศ สปส. |
| A2 | ฐานค่าจ้างขั้นต่ำ 1,650 บาท; ปัดเศษเงินสมทบเป็นบาท ตั้งแต่ 50 สตางค์ปัดขึ้น; เดือนที่ไม่มีค่าจ้าง (gross = 0) ไม่ต้องสมทบ | แนวปฏิบัติทั่วไป — ตรวจกับ สปส. |
| A3 | หักลาไม่รับค่าจ้าง = เงินเดือน ÷ 30 × วัน | นโยบายบริษัท (ตั้งค่าได้: ÷30 หรือ ÷วันทำงานจริง) |
| A4 | ลดหย่อนพื้นฐานเท่านั้น: ค่าใช้จ่าย 50% ไม่เกิน 100,000, ส่วนตัว 60,000, ประกันสังคมตามจ่ายจริง | กรมสรรพากร — ตรวจทุกปีภาษี |
| A5 | ลาป่วยได้ค่าจ้างไม่เกิน 30 วันทำงาน/ปี; ลากิจได้ค่าจ้าง ≥ 3 วันทำงาน/ปี; พักร้อน ≥ 6 วันทำงานเมื่อทำงานครบ 1 ปี | พ.ร.บ.คุ้มครองแรงงาน — ตรวจฉบับปัจจุบัน |
| A6 | ปีภาษี = ปีปฏิทิน ม.ค.–ธ.ค. และพนักงานเข้างานทั้งปี (กรณีเข้ากลางปีเป็น v2) พนักงานที่เข้างานหรือพ้นสภาพกลางเดือนได้เงินเดือนเต็มเดือนนั้น (ไม่คิดตามสัดส่วน) และหน้ารอบเงินเดือนเตือนพร้อมรายชื่อ | ข้อจำกัด v1 |
| A7 | Demo ตรึงวันที่: เมื่อ `DEMO_MODE=true` "วันนี้" ของแอปมาจาก `DEMO_TODAY=2026-12-15` (ISO ค.ศ. ใน env; หน้าจอแสดงเป็น พ.ศ.) ผ่าน clock ฝั่ง server ตัวเดียว (service ห้ามเรียก `new Date()` ตรง ๆ) และ TopBar แสดง "ระบบสาธิต · วันที่จำลอง 15 ธ.ค. 2569"; ข้อมูล seed ทั้งหมดเป็นปี 2569, รอบ ม.ค.–พ.ย. 2569 `LOCKED` คำนวณด้วย payroll engine, ธ.ค. ยังไม่มีรอบ; e2e ใช้วันที่จำลองเดียวกัน; engine throw error ชัดเจนเมื่อไม่มี config ของปีที่ขอ ห้ามใช้ค่าของปีอื่นแทน; วันที่จำลองใช้กับ "วันนี้" ทางธุรกิจเท่านั้น ส่วน `AuditLog.at`, อายุ session และ `createdAt`/`updatedAt` ใช้เวลาจริง | ข้อกำหนดของ demo |
| A8 | ห้ามหักภาษี ณ ที่จ่ายเกินเงินที่เหลือจ่าย: `wht ≤ max(0, gross − sso)` ส่วนที่หักไม่ได้ยกไปเดือนถัดไป การหักภาษีเกินภาษีทั้งปีเกิดได้ทุกครั้งที่มีลาไม่รับค่าจ้าง ไม่ใช่เฉพาะเดือน ธ.ค. เพราะเดือนที่เหลือประมาณจากเงินเดือนฐาน (เช่น เงินเดือน 50,000 ลา 18 วันทุกเดือน หักรวม 4,453.33 แต่ภาษีทั้งปี 0) ระบบไม่คืนเงินใน payroll v1 พนักงานขอคืนผ่าน ภ.ง.ด.91 | นโยบายบริษัท / ข้อจำกัด v1 |

UI สลิปและหน้า About ต้องมีหมายเหตุสั้น ๆ ว่า "ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย"

## 5. โมเดลข้อมูล (Prisma — ร่าง)

```
User(id, email, name, role, passwordHash?, employeeId?)
Department(id, name)
Employee(id, code, firstNameTh, lastNameTh, email, departmentId, position, managerId?, startDate, endDate?, ssoEnrolled)
SalaryChange(id, employeeId, effectiveDate, baseSalarySatang)
LeaveType(id, code, nameTh, daysPerYear, paid, requiresAttachmentAfterDays?, minServiceMonths)
LeaveRequest(id, employeeId, leaveTypeId, startDate, endDate, startHalf?, endHalf?, workingDays(Decimal 4,1), reason, status, approverId?, decidedAt?, decisionNote?)
LeaveAttachment(id, leaveRequestId @unique, fileName, mimeType, sizeBytes, data Bytes)
Holiday(id, date, nameTh)
PayrollRun(id, year, month, status, calculatedById?, approvedById?, lockedAt?)   @@unique([year, month])
Payslip(id, runId, employeeId, baseSalarySatang, unpaidDays, unpaidDeductionSatang, grossSatang, ssoSatang, whtSatang, netSatang, ytdGrossSatang, ytdSsoSatang, ytdWhtSatang)   @@unique([runId, employeeId])
AuditLog(id, actorId, action, entity, entityId, before Json?, after Json?, at)
```

วันที่เก็บเป็น `@db.Date` (ไม่มีเวลา) ใน timezone Asia/Bangkok; แสดงผลด้วย `Intl.DateTimeFormat('th-TH-u-ca-buddhist')`

## 6. สถาปัตยกรรม

- **Next.js App Router** + Server Components; เขียนข้อมูลผ่าน Server Actions ที่เรียก service layer
- ชั้นโค้ด: `app/` (UI) → `src/server/services/` (use cases, ตรวจสิทธิ์, transaction, audit) → `src/domain/` (pure logic: leave days, payroll) → `src/server/db/` (Prisma)
- Validation: Zod ที่ขอบเขต (form + action input)
- Auth: Auth.js (Credentials + JWT session) ; รหัสผ่านแฮชด้วย bcrypt; demo login ผ่าน action ที่ตรวจ `DEMO_MODE`
- สลิป PDF: ไม่สร้างไฟล์ฝั่ง server; หน้าเว็บสลิปมี CSS `@media print` (A4, ซ่อน sidebar/topbar) และปุ่ม "พิมพ์ / บันทึกเป็น PDF" ที่เรียก `window.print()` (เหตุผลใน `docs/DECISIONS.md`)
- Styling: Tailwind v4 อ่าน token จาก Design System "Mini HRIS" v2 เป็น CSS variables (`--color-navy` ฯลฯ) ห้ามใช้สี hex ตรงใน component
- Deploy: Vercel + Postgres (Neon) ; seed + reset demo ด้วย cron

## 7. หน้าจอ

| Route | ผู้ใช้ | หมายเหตุ |
|---|---|---|
| `/login` | ทุกคน | กระจกบนพื้นกรมท่า, ปุ่ม Demo 3 role |
| `/` | ทุกคน | แดชบอร์ด + SummaryStrip |
| `/leave`, `/leave/new` | ทุกคน | รายการใบลาของฉัน, ฟอร์มยื่น (แสดงยอดคงเหลือและจำนวนวันทำงานแบบสด) |
| `/leave/approvals` | MANAGER, HR | คิวอนุมัติ |
| `/calendar` | ทุกคน | ปฏิทินทีมรายเดือน |
| `/payslips`, `/payslips/[id]` | ทุกคน (ของตัวเอง) / HR | สลิป + พิมพ์ / บันทึกเป็น PDF |
| `/hr/employees` | HR | CRUD พนักงาน |
| `/hr/payroll`, `/hr/payroll/[runId]` | HR | รอบเงินเดือนและตารางสรุป |
| `/hr/settings` | HR | ประเภทลา, วันหยุด |
| `/hr/audit` | HR | audit log |

ทุกหน้าที่มีข้อมูลต้องมีสถานะ loading, empty และ error ตาม Design System

## 8. แผนส่งงาน (1 milestone = 1 PR อย่างน้อย)

| M | งาน | โมเดลที่แนะนำ |
|---|---|---|
| M0 | Scaffold, Tailwind tokens, Prisma, CI (lint, typecheck, test, build) | Sonnet |
| M1 | Schema, seed ข้อมูลสมมติ, Auth + RBAC + Demo login | **Opus** |
| M2 | App shell (Sidebar, TopBar), จัดการพนักงาน | Sonnet |
| M3 | Domain: นับวันทำงาน/ยอดคงเหลือ + ฟลว์ใบลาและอนุมัติ | **Opus** (domain) → Sonnet (UI) |
| M4 | Domain: payroll engine + golden tests | **Opus** |
| M5 | รอบเงินเดือน (state machine, lock, four-eyes), สลิป + หน้าพิมพ์ | **Opus** (service) → Sonnet (UI) |
| M6 | แดชบอร์ด, ปฏิทินทีม, audit log UI | Sonnet |
| M7 | Polish: empty/loading/error, a11y, Lighthouse, demo reset, README + ภาพหน้าจอ | Sonnet |
