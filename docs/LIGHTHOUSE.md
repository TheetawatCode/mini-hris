# Lighthouse

สร้างโดย `pnpm lighthouse` (ห้ามแก้มือ) วัดบน production build ด้วยค่าเริ่มต้นของ Lighthouse; เป้า ≥ 90 ทุกหมวด ตัวหนา = ต่ำกว่าเป้า

## ก่อน → หลัง

| หน้า | อุปกรณ์ | Performance | Accessibility | Best Practices | SEO |
| --- | --- | ---: | ---: | ---: | ---: |
| /login | mobile | 100 | 100 | 100 | 91 → 100 |
| /login | desktop | 100 | 100 | 100 | 91 → 100 |
| แดชบอร์ด / | mobile | 100 | 100 | 100 | 100 |
| แดชบอร์ด / | desktop | 100 | 100 | 100 | 100 |
| /leave/new | mobile | 100 | 100 | 100 | 100 |
| /leave/new | desktop | 100 | 100 | 100 | 100 |
| สลิป /payslips/[id] | mobile | 100 | 100 | 100 | 100 |
| สลิป /payslips/[id] | desktop | 100 | 100 | 100 | 100 |
| /hr/payroll | mobile | 100 | 100 | 100 | 100 |
| /hr/payroll | desktop | 100 | 100 | 100 | 100 |

## ข้อจำกัดของการวัด

- วัดบน `localhost` กับ Postgres ในเครื่อง ไม่มี latency ของเครือข่ายหรือ Neon/Vercel จริง คะแนน Performance บนเว็บจริงอาจต่ำกว่านี้
- วัดรอบเดียวต่อหน้า/อุปกรณ์ ด้วยค่าเริ่มต้นของ Lighthouse (mobile = จำลอง 4G ช้า + CPU ช้าลง 4 เท่า) ไม่ได้ปรับค่าใด ๆ
- หน้าหลังเข้าสู่ระบบวัดในฐานะ HR ของโหมดสาธิต (`DEMO_TODAY=2026-12-15`) และสคริปต์จะล้มถ้าหน้าถูกเปลี่ยนเส้นทางไปที่อื่น
