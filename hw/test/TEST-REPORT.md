# TEST-REPORT · InvoiceFlow (D4 · `hw-31b-e0ucnl`)

- **รันจริง:** 2026-12-21T04:49:47.995Z – 2026-12-21T04:52:55.413Z (UTC) · เว็บโหมดจำลอง `BUG_MODE=0` · build-stamp `hw-31b-e0ucnl · mock · 788b7db` · Playwright 1.49 chromium headless
- **คำสั่ง:** `NODE_PATH=<playwright> COMMIT=788b7db node test/e2e/run.cjs` · ผลดิบ `test/e2e/out/results.json` · GIF ใน `evidence/gif/TC-*.gif` (10 fps · กว้าง 960 · ≤ 20 วินาที)
- **ผลรวม: ผ่าน 52/52** · GIF 52/52 ไฟล์ รวม 31.4 MB (เพดาน 90 MB) ไม่มีไฟล์ใดเกิน 3 MB

## 1. Exit Criteria (จาก TEST-PLAN หัวข้อ 5)

| # | เงื่อนไข | ผลที่วัดได้ | ผ่าน |
|---|---|---|---|
| X1 | Test Case ขั้นต่ำของโจทย์ผ่าน 100% | 16/16 | ✅ |
| X2 | Test Case ทั้งหมดผ่าน ≥ 95% | 52/52 = 100.0% | ✅ |
| X3 | ไม่ผ่านแบบ "เว็บผิด" ความสำคัญสูง = 0 | 0 | ✅ |
| X4 | ทุก Test Case มี GIF ≤ 3 MB | 52/52 | ✅ |
| X5 | BUG_MODE=1 ไม่ผ่าน ≥ 3 กติกา (V17) | 3 กติกา (R1 · R2 · G5) · 5 Test Case (TC-R1-3 · TC-R1-4 · TC-R2-2 · TC-G5-1 · TC-G5-2) · จับบั๊กได้ 3/3 | ✅ |

**สรุป: ผ่าน Exit Criteria ครบทุกข้อ**

## 2. ผลรายข้อ (รอบสุดท้าย)

| Test Case | ทดสอบ | ผล | สิ่งที่วัดได้จริง | GIF |
|---|---|---|---|---|
| `TC-R1-1` | R1 (D=0): n10000_v700_g10700_m0.jpg -> OK | ผ่าน | data-status=OK | [`TC-R1-1.gif`](../evidence/gif/TC-R1-1.gif) 0.72 MB |
| `TC-R1-2` | R1 (D=1 ด้านเกิน): n10000_v700_g10701_m0.jpg -> OK | ผ่าน | data-status=OK | [`TC-R1-2.gif`](../evidence/gif/TC-R1-2.gif) 0.69 MB |
| `TC-R1-3` | R1 (D=2): n10000_v700_g10702_m0.jpg -> ALERT | ผ่าน | data-status=ALERT | [`TC-R1-3.gif`](../evidence/gif/TC-R1-3.gif) 0.76 MB |
| `TC-R1-4` | R1 (D=2 ด้านขาด): n10000_v700_g10698_m0.jpg -> ALERT | ผ่าน | data-status=ALERT | [`TC-R1-4.gif`](../evidence/gif/TC-R1-4.gif) 0.72 MB |
| `TC-R2-1` | R2 (gross 999,999): n934579_v65420_g999999_m0.jpg -> OK | ผ่าน | data-status=OK | [`TC-R2-1.gif`](../evidence/gif/TC-R2-1.gif) 0.78 MB |
| `TC-R2-2` | R2 (gross 1,000,000): n934579_v65421_g1000000_m0.jpg -> WARN | ผ่าน | data-status=WARN | [`TC-R2-2.gif`](../evidence/gif/TC-R2-2.gif) 0.71 MB |
| `TC-R2-3` | R2 (gross 1,000,001): n934579_v65422_g1000001_m0.jpg -> WARN | ผ่าน | data-status=WARN | [`TC-R2-3.gif`](../evidence/gif/TC-R2-3.gif) 0.74 MB |
| `TC-R3-1` | R3 (M=0): n10000_v700_g10700_m0.jpg -> OK | ผ่าน | data-status=OK | [`TC-R3-1.gif`](../evidence/gif/TC-R3-1.gif) 0.73 MB |
| `TC-R3-2` | R3 (M=1): n10000_v700_g10700_m1.jpg -> WARN | ผ่าน | data-status=WARN | [`TC-R3-2.gif`](../evidence/gif/TC-R3-2.gif) 0.74 MB |
| `TC-R3-3` | R3 (M=2): n10000_v700_g10700_m2.jpg -> ALERT | ผ่าน | data-status=ALERT | [`TC-R3-3.gif`](../evidence/gif/TC-R3-3.gif) 0.76 MB |
| `TC-R4-1` | R4 (gross null): n0_v0_g0_m0.jpg -> INVALID | ผ่าน | data-status=INVALID | [`TC-R4-1.gif`](../evidence/gif/TC-R4-1.gif) 0.75 MB |
| `TC-R4-2` | R4 (gross 1): n1_v0_g1_m0.jpg -> OK | ผ่าน | data-status=OK | [`TC-R4-2.gif`](../evidence/gif/TC-R4-2.gif) 0.75 MB |
| `TC-R4-3` | R4 (gross 2): n2_v0_g2_m0.jpg -> OK | ผ่าน | data-status=OK | [`TC-R4-3.gif`](../evidence/gif/TC-R4-3.gif) 0.75 MB |
| `TC-PRI-1` | G7 (R2+R3): n934579_v65421_g1000000_m2.jpg -> ALERT | ผ่าน | data-status=ALERT | [`TC-PRI-1.gif`](../evidence/gif/TC-PRI-1.gif) 0.76 MB |
| `TC-PRI-2` | G7 (R4+R3): n10000_v700_g0_m2.jpg -> INVALID | ผ่าน | data-status=INVALID | [`TC-PRI-2.gif`](../evidence/gif/TC-PRI-2.gif) 0.79 MB |
| `TC-MOCK-1` | mock default: scan.jpg -> OK | ผ่าน | data-status=OK | [`TC-MOCK-1.gif`](../evidence/gif/TC-MOCK-1.gif) 0.72 MB |
| `TC-AUTH-1` | ล็อกอินครบ 4 บัญชี แต่ละบทบาทไปหน้าแรกของตัวเอง | ผ่าน | staff1->/submit · staff2->/submit · reviewer1->/results · admin1->/telemetry | [`TC-AUTH-1.gif`](../evidence/gif/TC-AUTH-1.gif) 0.91 MB |
| `TC-AUTH-2` | รหัสผ่านผิด: แสดง login-error และอยู่หน้า /login | ผ่าน | login-error="ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" · /submit -> 307 | [`TC-AUTH-2.gif`](../evidence/gif/TC-AUTH-2.gif) 0.44 MB |
| `TC-G1-1` | G1: ชุดว่าง (0 รายการ) ถูกปฏิเสธ ไม่มีแถวใหม่ | ผ่าน | 400 · rows 0 | [`TC-G1-1.gif`](../evidence/gif/TC-G1-1.gif) 0.50 MB |
| `TC-G1-2` | G1 · NFR-09: ชุด 30 รายการรับครบและได้สถานะสุดท้ายครบภายใน 60 วินาที | ผ่าน | 201 · 30 rows final in 2.2s | [`TC-G1-2.gif`](../evidence/gif/TC-G1-2.gif) 0.92 MB |
| `TC-G1-3` | G1: ชุด 31 รายการ ถูกปฏิเสธทั้งชุด | ผ่าน | 400 · rows 0 | [`TC-G1-3.gif`](../evidence/gif/TC-G1-3.gif) 0.53 MB |
| `TC-G1-4` | G1: ชุด 1 · 2 · 29 รายการรับ | ผ่าน | 1 -> 201 · 2 -> 201 · 29 -> 201 · rows 32 | [`TC-G1-4.gif`](../evidence/gif/TC-G1-4.gif) 0.77 MB |
| `TC-G2-1` | G2: 5,242,879 และ 5,242,880 ไบต์รับ · 5,242,881 ไบต์ปฏิเสธ | ผ่าน | 5242879 B 201 · 5242880 B 201 · 5242881 B 400 · rows 2 | [`TC-G2-1.gif`](../evidence/gif/TC-G2-1.gif) 0.71 MB |
| `TC-G2-2` | G2: ชุดที่มีไฟล์ .txt ปนถูกปฏิเสธทั้งชุด ไม่บันทึกรายการดี | ผ่าน | 400 · rows 0 | [`TC-G2-2.gif`](../evidence/gif/TC-G2-2.gif) 0.64 MB |
| `TC-G2-3` | G2: ภาพจริงที่เป็นนามสกุล .gif ถูกปฏิเสธทั้งชุด | ผ่าน | 400 · rows 0 | [`TC-G2-3.gif`](../evidence/gif/TC-G2-3.gif) 0.72 MB |
| `TC-G3-1` | G3: ชุดด่วน 4 และ 5 รายการรับ (data-urgent=true) · 6 รายการปฏิเสธ | ผ่าน | 4 -> 201 · 5 -> 201 · 6 -> 400 · urgent rows 9 | [`TC-G3-1.gif`](../evidence/gif/TC-G3-1.gif) 0.75 MB |
| `TC-G4-1` | G4: หยุด Dispatcher ส่งปกติ 10 + ด่วน 5 + 5 แล้วเปิด · ลำดับ data-seq ตาม 4 : 1 | ผ่าน | seq UUUUNUUUUNUUNNNNNNNN · FIFO true | [`TC-G4-1.gif`](../evidence/gif/TC-G4-1.gif) 0.86 MB |
| `TC-G5-1` | G5: fail2 ลองซ้ำแล้วได้ผลปกติ data-attempts=3 | ผ่าน | fail2 OK attempts 3 · อีกรายการ OK attempts 1 | [`TC-G5-1.gif`](../evidence/gif/TC-G5-1.gif) 0.82 MB |
| `TC-G5-2` | G5: poison ได้ ERROR data-attempts=3 · กดส่งใหม่ได้รายการใหม่ | ผ่าน | ERROR attempts 3 · resubmit -> 2 rows | [`TC-G5-2.gif`](../evidence/gif/TC-G5-2.gif) 0.92 MB |
| `TC-G6-1` | G6: ค้าง 200 แล้วชุดปกติ 1 รายการได้ 429 + Retry-After 60 · ชุดด่วนยังรับ | ผ่าน | 429 Retry-After 60 · urgent 201 · pending 200 | [`TC-G6-1.gif`](../evidence/gif/TC-G6-1.gif) 0.45 MB |
| `TC-G6-2` | G6: ค้าง 200 · ชุดปกติ 8 → Retry-After 60 · 9 → 120 · 17 → 180 และ submit-error บอกวินาที | ผ่าน | +8 429/60 · +9 429/120 · +17 429/180 · rows 200 | [`TC-G6-2.gif`](../evidence/gif/TC-G6-2.gif) 0.41 MB |
| `TC-G6-3` | G6: ค้าง 180 + ชุด 19 = 199 รับ · + 1 = 200 รับ · + 1 = 201 ปฏิเสธ | ผ่าน | 199 -> 201 · 200 -> 201 · 201 -> 429 · rows 200 | [`TC-G6-3.gif`](../evidence/gif/TC-G6-3.gif) 0.42 MB |
| `TC-G8-1` | G8: staff ไม่มีปุ่มแก้ผล · เหตุผล 9 และ 9+ช่องว่างหัวท้ายปฏิเสธ · 10 และ 11 code point รับ สถานะเดิมยังอยู่ | ผ่าน | 9 และ 9+ช่องว่าง ปฏิเสธ · 10 และ 11 รับ · OK/WARN 2 แถว | [`TC-G8-1.gif`](../evidence/gif/TC-G8-1.gif) 0.97 MB |
| `TC-G8-2` | G8: นับเหตุผลเป็น Unicode code point (อีโมจินอก BMP 9 ตัวปฏิเสธ · 10 ตัวรับ) | ผ่าน | 9 code point ปฏิเสธ · 10 รับ | [`TC-G8-2.gif`](../evidence/gif/TC-G8-2.gif) 0.52 MB |
| `TC-G9-1` | G9 · G10: 8 OK + 2 WARN + 5 INVALID = 80.0 ไม่แดง (เกณฑ์ < 80.0 · ไม่นับ INVALID) | ผ่าน | ok-rate 80.0 · none | [`TC-G9-1.gif`](../evidence/gif/TC-G9-1.gif) 0.16 MB |
| `TC-G10-1` | G10: 107 OK + 27 WARN = 79.9 แดง | ผ่าน | ok-rate 79.9 · red | [`TC-G10-1.gif`](../evidence/gif/TC-G10-1.gif) 0.32 MB |
| `TC-G9-2` | G9: อัตราปกติใช้สถานะหลังแก้ผล (1 OK + 1 WARN = 50.0 -> แก้ WARN เป็น OK = 100.0) | ผ่าน | 50.0 -> 100.0 | [`TC-G9-2.gif`](../evidence/gif/TC-G9-2.gif) 0.68 MB |
| `TC-G9-3` | G9: ปัดครึ่งขึ้น เศษต่ำกว่าครึ่ง 1/3 = 33.3 (U1) · สูงกว่าครึ่ง 2/3 = 66.7 (U2) ทั้งคู่แดง | ผ่าน | U1 33.3 red · U2 66.7 red | [`TC-G9-3.gif`](../evidence/gif/TC-G9-3.gif) 0.14 MB |
| `TC-G9-4` | G9: ครึ่งพอดี 1/16 = 6.3 (U1 แดง) · ตัวหาร 0 (U2 มีแต่ INVALID) = NA ไม่แดง | ผ่าน | U1 6.3 red · U2 NA none | [`TC-G9-4.gif`](../evidence/gif/TC-G9-4.gif) 0.15 MB |
| `TC-G10-2` | G10: 109 OK + 27 WARN = 80.1 ไม่แดง | ผ่าน | ok-rate 80.1 · none | [`TC-G10-2.gif`](../evidence/gif/TC-G10-2.gif) 0.36 MB |
| `TC-G9-5` | G9: วันของรายการตาม Asia/Bangkok (16:59:59Z -> วันเดิม · 17:00:00Z -> วันถัดไป) · unit test ของ lib/report.ts | ผ่าน | unit test ขอบวัน Asia/Bangkok ผ่าน | [`TC-G9-5.gif`](../evidence/gif/TC-G9-5.gif) 0.30 MB |
| `TC-G11-2` | G11 · FR-14: เลือกวันที่อื่นใน report-date แล้ว CSV เป็นของวันที่เลือก | ผ่าน | CSV วันที่ 2026-12-20 · total 0 ทุกหน่วย | [`TC-G11-2.gif`](../evidence/gif/TC-G11-2.gif) 0.24 MB |
| `TC-G11-1` | G11: CSV คอลัมน์ตามลำดับและตัวเลขตรงกับ report-row | ผ่าน | header ตรง · 2 แถวตรง report-row | [`TC-G11-1.gif`](../evidence/gif/TC-G11-1.gif) 0.16 MB |
| `TC-G12-1` | G12: staff2 เห็นเฉพาะ U2 และเปิดภาพของ U1 ไม่ได้ | ผ่าน | rows 1 (U2) · image U1 403 | [`TC-G12-1.gif`](../evidence/gif/TC-G12-1.gif) 0.18 MB |
| `TC-G12-2` | G12: สิทธิ์ตามบทบาท (staff /telemetry · admin /submit /results · admin แก้ผล · reviewer /submit) | ผ่าน | staff1 /telemetry -> /login · admin1 /submit -> /login · admin1 /results -> /login · reviewer1 /submit -> /login · admin1 POST override -> 403 | [`TC-G12-2.gif`](../evidence/gif/TC-G12-2.gif) 0.22 MB |
| `TC-TEL-1` | ส่ง 30 รายการ: /telemetry มี upstream 2 แถว data-count > 0 · nginx_access.log มี 2 upstream | ผ่าน | 172.19.0.3:8101 state=up count=15 · 172.19.0.4:8201 state=up count=15 · log 172.19.0.4:8201,172.19.0.3:8101 | [`TC-TEL-1.gif`](../evidence/gif/TC-TEL-1.gif) 0.67 MB |
| `TC-FO-1` | หยุด mock-ai-1 รอ 10 วินาที ส่ง 20 รายการ ได้สถานะสุดท้ายที่ไม่ใช่ ERROR ครบ 20 | ผ่าน | 20 final · ERROR 0 · 172.19.0.3:8101 up 20 | [`TC-FO-1.gif`](../evidence/gif/TC-FO-1.gif) 1.36 MB |
| `TC-STAMP-1` | build-stamp ท้ายทุกหน้า: STUDENT_TAG · mock · commit · เวลา UTC | ผ่าน | 5 หน้ามี build-stamp ครบ | [`TC-STAMP-1.gif`](../evidence/gif/TC-STAMP-1.gif) 0.93 MB |
| `TC-API-1` | /api/health 200 {"status":"ok"} · API ทดสอบต้องมี X-Test-Key | ผ่าน | health 200 · reset no key 403 · wrong 403 · ok 200 | [`TC-API-1.gif`](../evidence/gif/TC-API-1.gif) 0.17 MB |
| `TC-SEC-1` | NGINX: ไม่มี key / key ผิด ได้ 401 · key ถูกได้ 200 พร้อม X-Request-Id และ X-Upstream | ผ่าน | 401 · 401 · 200 rid ba50322910195417cc1d5abd3ed3cfc9 | [`TC-SEC-1.gif`](../evidence/gif/TC-SEC-1.gif) 0.16 MB |
| `TC-RES-1` | /results แสดง 300 รายการในหน้าเดียว รายการใหม่อยู่บน | ผ่าน | 300 rows · top n10000_v700_g10700_m0_p9030.jpg | [`TC-RES-1.gif`](../evidence/gif/TC-RES-1.gif) 0.55 MB |
| `TC-HIST-1` | เก็บผลดิบ สถานะเดิม และประวัติการแก้ (หน้ารายละเอียดของรายการ) | ผ่าน | raw · original WARN · history · image 200 | [`TC-HIST-1.gif`](../evidence/gif/TC-HIST-1.gif) 0.60 MB |

## 3. ข้อที่ไม่ผ่านและการจัดสาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด)

รอบสุดท้ายผ่านทุกข้อ · ข้อที่เคยไม่ผ่านระหว่างพัฒนาชุดทดสอบ:

| รอบ | Test Case | อาการ | สาเหตุ | การแก้ | ผลหลังแก้ |
|---|---|---|---|---|---|
| 1 (49 TC · 04:36Z) | `TC-G9-1 · TC-G10-2` | อัตรา 70.0 ได้ `data-alert=red` และ 70.1 ได้ `red` ขณะที่แผนคาด `none` | **แผนผิด** | แผนใช้เกณฑ์สีแดง < 70.0 ของข้อ BloodCount โดยผิด · เกณฑ์ G10 ของข้อนี้คือ < 80.0 (`03_invoiceflow.md` หัวข้อ 5) เว็บทำงานถูก · ย้ายค่าขอบไปตั้งใน `track.json` แล้วใช้ 80.0 (ไม่แดง) · 79.9 (แดง) · 80.1 (ไม่แดง) | ผ่านทั้ง 3 ข้อ (`TC-G9-1` · `TC-G10-1` · `TC-G10-2`) |
| 1 (49 TC) | `TC-G6-* · TC-G8-* · TC-G1-2 · TC-G1-4 · TC-G2-3` | ผ่าน แต่ผู้ตรวจไขว้ (Codex · `cyolo1`) ชี้ช่องว่าง สูง 4 · กลาง 3 · ต่ำ 1 | **แผนผิด** | เพิ่ม/แก้ Test Case ตาม `PLAN-REVIEW.md` (49 → 52 ข้อ) | ผ่าน 52/52 ในรอบสุดท้าย |
| unit test (05:10Z) | ``tests/ai-client.test.ts` ข้อ 10` | คาดว่าคำตอบที่ห่อด้วย ```json fence แปลงได้ แต่เว็บ (788b7db) ปฏิเสธ | **แผนผิด** | unit test เขียนไว้ก่อนตัดสินใจอ่าน JSON แบบเข้มงวดในระยะ C (`results/train/COMPARE.md`) · แก้ให้คาดว่าช่องว่างหัวท้ายแปลงได้ แต่ fence ต้องเป็น "not JSON" | `ai-client.test.ts` 18/18 · `rules.test.ts` 29/29 (รวมข้อขอบวันที่เพิ่มสำหรับ `TC-G9-5`) |

## 4. ความเสี่ยงที่เหลือและข้อเสนอ

| # | เรื่อง | ระดับ | ข้อเสนอ |
|---|---|---|---|
| 1 | ไฟล์ข้อความที่ตั้งนามสกุล `.jpg` ผ่าน G2 (EXPLORATION E-1) · ในโหมด GPU น่าจะเป็น `ERROR` หลังลอง 3 ครั้ง | ต่ำ | ตรวจ magic bytes (`FF D8 FF` / `89 50 4E 47`) ตอนรับชุด |
| 2 | `data-item` ซ้ำได้เมื่อชื่อไฟล์ซ้ำในชุดเดียว (E-2) | ข้อมูล | แสดงลำดับในชุดคู่กับชื่อไฟล์ |
| 3 | ขอบวัน Asia/Bangkok ตรวจด้วย unit test ของฟังก์ชันจริง (เพิ่มใน `tests/rules.test.ts`) ไม่ได้ตรวจผ่านหน้าเว็บ (`TC-G9-5`) | ต่ำ | เพิ่ม API ทดสอบที่ตั้งเวลาส่งของรายการได้ |
| 4 | เว็บอ่านคำตอบของโมเดลแบบ JSON เข้มงวด (ไม่ตัด ```json fence) ตามการตัดสินใจในระยะ C · โหมดจำลองตอบ JSON เปล่าจึงผ่าน แต่โมเดลตั้งต้นที่ห่อ fence จะได้ `ERROR` | ข้อมูล | อธิบายใน `results/train/COMPARE.md` · โมเดลที่เทรนตอบ JSON เปล่าทุกใบ |
| 5 | ไม่มีสิทธิ์ถูกพากลับ `/login` ไม่ใช่ 403 (E-4) | ต่ำ | แสดงข้อความ "ไม่มีสิทธิ์เข้าหน้านี้" |
| 6 | NFR-01 ถึง NFR-05 ไม่ได้ทดสอบในโหมดจำลอง | — | วัดแล้วบน GPU จริง: `results/serving/SERVING.md` · `results/train/COMPARE.md` |
