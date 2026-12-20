# SMOKE · InvoiceFlow (B13 · รวมระบบและ smoke test)

ป้ายเครื่อง `hw-31b-e0ucnl` · รันจริงเมื่อ 2026-12-20 20:52–21:01 UTC (2026-12-21 03:52–04:01 เวลาไทย) · โหมดจำลอง `AI_MODE=mock` · `BUG_MODE=0` ตลอดการทดสอบ

**สรุป:** เปิดระบบด้วย `docker compose up -d --build` จากโฟลเดอร์ใหม่ได้ `/api/health` ตอบ `200 {"status":"ok"}` · **V1–V16 ผ่านครบ 16 ข้อ** (รันจากโฟลเดอร์ใหม่) · ไม่ได้รัน V17 เพราะต้องเปิด `BUG_MODE=1` ซึ่งงานนี้ห้ามทำ

## 1. งานรวมระบบที่ทำในบล็อกนี้

เมื่อเริ่มงาน โฟลเดอร์ `app/` มีเพียงผลของ B01–B12 (`rules.ts`, `money.ts`, `ai-client.ts`, `results/page.tsx`, `api/results/route.ts`, `mock-ai/server.py`, `docker-compose.yml` และไฟล์ใน `ai/` กับ `dashboard/`) ยังไม่มีส่วนที่ทำให้เว็บ build และรันได้ จึงยกส่วนที่ขาดมาจาก BloodCount (`/workspace/plans/bloodcount/app` อ่านอย่างเดียว) แล้วปรับให้เข้ากับ InvoiceFlow โดยไม่เขียนทับไฟล์ของบล็อกอื่น

| ไฟล์ | ที่มา · การปรับ |
|---|---|
| `web/package.json` · `package-lock.json` | จาก BloodCount · ชื่อ `invoiceflow-web` · เพิ่ม `sharp` ตามที่ B04 ขอ · lock สร้างใหม่ |
| `web/tsconfig.json` | เพิ่ม `allowImportingTsExtensions` (B03 และ B04 import แบบมีนามสกุล `.ts`) |
| `web/Dockerfile` | จาก BloodCount · เพิ่มการคัดลอก `sharp` และ dependency ของ sharp เข้า image ที่ใช้รัน เพราะ `ai-client.ts` โหลด sharp แบบ dynamic import ทำให้ standalone ของ Next ไม่ trace ให้ (ถ้าไม่ทำ โหมด GPU จะส่งภาพโดยไม่ย่อ) · ตอน build ตรวจด้วย `require('sharp')` |
| `web/lib/{auth,db,items,queue,report,report-data,telemetry,test-api,password}.ts` · `web/db/*` · `web/instrumentation.ts` | จาก BloodCount · `report.ts` เปลี่ยนเกณฑ์แดงเป็น `< 800` (80.0) ตาม BR-G10 · cookie `if_session` |
| `web/lib/dispatcher.ts` | จาก BloodCount · จำนวนครั้งสูงสุดตาม G5 อ่านจาก `limits().maxAttempts` (B03) แทนค่าคงที่ ทำให้ BUG_MODE ยังถูกอ่านใน `rules.ts` จุดเดียว |
| หน้า `login` · `submit` · `report` · `telemetry` · `results/[id]` · `ui.tsx` · `layout.tsx` และ API `auth` · `submit` · `items/[id]/{image,override,resubmit}` · `report` · `telemetry` · `test/{reset,dispatcher}` · `health` | จาก BloodCount · เปลี่ยนชื่อเป็น InvoiceFlow · หน้ารายละเอียดแสดง 7 ช่อง (ยอดเงินแปลงจากเซนต์) และ `conf_pct` · `/report` แสดงข้อความ "ต่ำกว่า 80.0" |
| `nginx/default.conf.template` | จาก BloodCount · ใช้ `location = /v1/chat/completions` (DESIGN §5) · ป้าย `hw-31b-e0ucnl` · เพิ่ม `proxy_buffering off` |
| `.env.example` · `.gitignore` · `mock-ai/Dockerfile` · `logs/.gitkeep` | ใหม่หรือจาก BloodCount · `.env.example` ไม่มีค่า key จริง (`AI_API_KEY=mock-api-key`) · เพิ่ม `AI_MODEL` · `IMAGE_SIZE=1280` · `AI_PROMPT_FILE` |
| `docker-compose.yml` (B01) | ส่ง `AI_MODEL` · `IMAGE_SIZE` · `AI_PROMPT_FILE` ให้ service `web` |
| `mock-ai/server.py` (B02) | ช่องหัวใบที่ไม่เป็น null ตอบเป็น `MOCK` ตามโจทย์ (เดิมตอบ `40378170` และ `10/15/2012`) |
| `dashboard/timelapse.mjs` | คัดลอกจาก BloodCount ตามที่ B12 ระบุว่ายังขาด (ไม่มีค่าที่ผูกกับโปรเจกต์) |
| `smoke/smoke.py` | ปรับจาก smoke ของ BloodCount: ใช้ชื่อไฟล์จาก `TEST-DATA.md` · ค่าขอบ R1–R4 · G7 · เกณฑ์ 79.9/80.0/80.1 · ตรวจล็อกที่ `/v1/chat/completions` |

ก่อนเริ่มได้หยุดระบบ BloodCount แล้ว (`docker compose stop` ในโฟลเดอร์ BloodCount เพราะใช้พอร์ต 3430 และ 8080 ซ้ำกัน)

## 2. การเปิดระบบจากโฟลเดอร์ใหม่ (NFR-10)

คัดลอก `app/` ไปที่ `smoke/_fresh/app` โดยไม่เอา `.env` · `logs/*.log` · `smoke/out` · ลบ volume ของ project `invoiceflow` ก่อน แล้วรัน

```bash
cd smoke/_fresh/app
cp .env.example .env
docker compose up -d --build
```

| การวัด | ผล |
|---|---|
| `docker compose build --no-cache` (ไม่ใช้ cache · กรณีช้าสุด) | rc=0 · 65 s · log `smoke/out/fresh_build_nocache.log` |
| `docker compose up -d --build` (ตามโจทย์) | rc=0 · 5.3 s · log `smoke/out/fresh_up.log` |
| `GET /api/health` | **200 `{"status":"ok"}`** ที่ 5.9 s หลังเริ่มคำสั่ง · รวมกรณีไม่ใช้ cache ≈ 71 s (เกณฑ์ ≤ 600 s) |
| service | `web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1` (ชื่อตาม §9.1) |

## 3. ผล V1–V16 (DESIGN §9.5) · รันจริงจากโฟลเดอร์ใหม่

คำสั่ง `python3 smoke/smoke.py` · ผลดิบ `smoke/out/results.json` และ `smoke/out/fresh_smoke.txt` · ล็อก NGINX `smoke/out/fresh_nginx_access.log` (561 บรรทัด)
ตรวจจาก `data-*` ใน HTML ของหน้าเว็บจริง ร่วมกับ API ทดสอบ (`X-Test-Key: hw-test-key`) และเรียก `POST /api/test/reset` ก่อนทุกกรณี

| รหัส | ผล | สิ่งที่เห็นจริง |
|---|---|---|
| V1 | ✅ PASS | health 200 · login 4 บัญชีได้ 200 · รหัสผิดได้ 401 และเข้า `/submit` ไม่ได้ · `n10000_v700_g10700_m0` → `OK` · answer = MOCK×4, net 100.00, vat 7.00, gross 107.00 · `conf_pct` 90% · NGINX ไม่มี key/key ผิด → 401/401 |
| V2 (R1) | ✅ PASS | `g10700`→OK · `g10701`→OK · `g10702`→ALERT · `g10699`→OK · `g10698`→ALERT |
| V3 (R2) | ✅ PASS | `g999999`→OK · `g1000000`→WARN · `g1000001`→WARN |
| V4 (R3) | ✅ PASS | `m0`→OK · `m1`→WARN · `m2`→ALERT · `m3`→ALERT |
| V5 (R4) | ✅ PASS | `n0_v0_g0_m0`→INVALID · `n1_v0_g1_m0`→OK · `n2_v0_g2_m0`→OK |
| V6 (G7) | ✅ PASS | `n934579_v65421_g1000000_m2`→ALERT · `n10000_v700_g0_m2`→INVALID · `n934579_v65421_g1000002_m0`→ALERT · `n10000_v700_g10702_m1`→ALERT · `scan.jpg`→OK |
| V7 (G1 G2) | ✅ PASS | 0→400 · 1, 2, 29, 30→201 · 31→400 (ไม่เพิ่มแถว) · 5,242,879 B→201 · 5,242,880 B→201 · 5,242,881 B→400 · ไฟล์ดี 2 + `note.txt`→400 ไม่เพิ่มแถว |
| V8 (G3) | ✅ PASS | ด่วน 4→201 · 5→201 · 6→400 (ไม่เพิ่มแถว) · `data-urgent` true/false ถูก |
| V9 (G4) | ✅ PASS | ลำดับตาม `data-seq` = `UUUUNUUUUNUUNNNNNNNN` (ด่วนติดกันไม่เกิน 4 ขณะมีปกติรอ · ด่วนครบ 10 ก่อนปกติรายการที่ 3) · ด่วนล้วน 10 → seq 1–10 |
| V10 (G5) | ✅ PASS | `fail2` → OK `data-attempts`=3 · `poison` → ERROR `data-attempts`=3 (รอ 2 s แล้วไม่มีครั้งที่ 4) · อีก 2 รายการ OK · ส่ง poison ใหม่ได้รายการใหม่ 201 · กดซ้ำได้ 409 |
| V11 (G6) | ✅ PASS | ค้าง 180+19→201 · 199+1→201 · 200+1→429 `Retry-After: 60` · 200+8→60 · 200+9→120 · ไม่เพิ่มแถว · ข้อความบอกเวลารอ · ด่วน 5 ขณะคิวเต็ม→201 · `telemetry-pending`=200 · P=199 สองหน่วยส่งพร้อมกัน → [201, 429] |
| V12 (G8) | ✅ PASS | staff1/admin1 แก้ผล → 403 · เหตุผล 9→400 · 9 ตัวที่มีช่องว่างหัวท้าย→400 · 10→200 · 11→200 · `data-status` OK และ `data-original-status` WARN · หน้ารายละเอียดแสดงประวัติ 2 ครั้งพร้อมผู้แก้ |
| V13 (G9 G10 G11) | ✅ PASS (2/2 ส่วน) | 1/2→33.3 red · 1/15→6.3 red · 2/1→66.7 red · 107/27→**79.9 red** · 4/1→**80.0 none** · 109/27→**80.1 none** · 4/1 + INVALID 5→80.0 (ไม่นับ INVALID) · INVALID อย่างเดียว→NA none · แก้ WARN→OK: 50.0→100.0 · CSV หัวคอลัมน์ `date,unit,total,ok,warn,alert,invalid,error,ok_rate` และตัวเลขตรงกับ `report-row` (U1 total 5 ครบ 5 สถานะ) · staff1 ขอ CSV → 403 |
| V14 (G12) | ✅ PASS | staff2 เห็นเฉพาะ U2 · staff2 เปิดภาพของ U1 → 403 และหน้ารายละเอียด → 404 · admin1 ส่งงาน 403 · แก้ผล 403 · staff1 `/telemetry`, admin1 `/submit` `/results` `/report`, reviewer1 `/submit` `/telemetry`, staff1 `/report` → 307 ไป `/login` · staff1 `/api/telemetry` → 403 |
| V15 | ✅ PASS | 30 รายการได้สถานะสุดท้ายใน 1.4 s (เกณฑ์ ≤ 60 s) · `upstream-row` 2 แถว `172.20.0.3:8101`=15 up, `172.20.0.4:8201`=15 up · `data-upstream` ตรงกับ upstream-row · `data-request-id` เป็น hex 32 ตัว · `nginx_access.log` มี upstream 2 ที่อยู่ ป้าย `hw-31b-e0ucnl` |
| V16 | ✅ PASS | `docker compose stop mock-ai-1` → รอ 10 s → 20 รายการ OK ครบใน 1.1 s (attempts = 1 ทุกรายการ) · telemetry `172.20.0.3:8101`=20 up · ส่งทันทีหลัง stop โดยไม่รอก็ OK ครบ 20 · start mock-ai-1 แล้วงานกลับไปใช้ 2 upstream |
| V17 | ⏭ ไม่ได้รัน | ต้องเปิดเว็บด้วย `BUG_MODE=1` ซึ่งงานนี้ห้ามทำ · จากการอ่านโค้ด `limits()` ใน `rules.ts` ตอน `BUG_MODE=1` เปลี่ยน R1 (`mismatchMax` 2) · R2 (ไม่นับ = 1,000,000) · G5 (`maxAttempts` 2) ซึ่ง Dispatcher ใช้ค่านี้แล้ว · **ยังไม่ได้ยืนยันด้วยการรัน** |

หลังย้ายระบบกลับไปรันจากโฟลเดอร์ `app/` หลัก ได้รัน V1 และ V15 ซ้ำ ผ่านทั้งคู่ (ค่า V1/V15 ใน `results.json` เป็นของรอบนี้ ข้ออื่นเป็นของโฟลเดอร์ใหม่)

## 4. ตรวจเพิ่ม (รันจริง)

| เรื่อง | ผล |
|---|---|
| unit test `node --test tests/rules.test.ts tests/ai-client.test.ts` | 46/46 ผ่าน |
| NFR-06 งานไม่หาย | หยุด Dispatcher → ส่ง 5 → `docker compose restart web` → หลัง restart ยังมี 5 แถว → เปิด Dispatcher → OK ครบใน 0.7 s |
| NFR-11 ไม่แบ่งหน้า | ส่ง 10 ชุด × 30 (staff1/staff2 สลับกัน) → `/results` ของ reviewer1 มี 300 แถวในหน้าเดียว สถานะ OK ทั้งหมด · รายการใหม่อยู่บน |
| `/api/results?view=report` ของ B05 | reviewer1 → 200 ตัวเลขตรงกับ `/report` · CSV หัวคอลัมน์ถูก · staff1 → 403 |
| data-testid ตาม §9.4 | `/login` `/submit` `/results` (กล่องแก้ผล) `/report` `/telemetry` มีครบ · `submit-files` เป็น `type=file multiple` · `report-date` เป็น `type=date` |
| `build-stamp` | ทุกหน้า: `hw-31b-e0ucnl · mock · dev · <UTC>` |
| สแกนความลับ | ไม่พบรูปแบบ key หรือ token ในไฟล์ · `.env` อยู่ใน `.gitignore` |
| `sharp` ใน container | `import('sharp')` ได้ (0.33.5 · vips 8.15.3) |
| สคริปต์ AI ของ B08–B12 | `py_compile` ผ่านทุกไฟล์ · `bash -n ai/serve/cluster.sh` ผ่าน · ยังไม่ได้รันกับ GPU (นอกขอบเขต smoke โหมดจำลอง) |

## 5. ข้อจำกัดและสิ่งที่ยังค้าง

- `build-stamp` แสดงรหัส commit เป็น `dev` เพราะโฟลเดอร์นี้ยังไม่เป็น git repository · ตอนส่งงานให้ตั้ง `GIT_COMMIT=$(git rev-parse --short HEAD)` ใน `.env` แล้ว build ใหม่
- หน้า `/submit` มีเฉพาะ `submit-files` (โจทย์ให้เลือก `submit-files` **หรือ** `submit-text`) ไม่มีโหมดข้อความ
- V17 (`BUG_MODE=1`) ไม่ได้รันตามข้อห้ามของงาน
- โหมด GPU (vLLM จริง · `AI_PROMPT_FILE` · `IMAGE_SIZE`) ยังไม่ได้ทดสอบกับเว็บ ทดสอบเฉพาะว่า sharp โหลดได้
- ตอนจบงาน ระบบ InvoiceFlow รันอยู่จากโฟลเดอร์ `app/` (พอร์ต 3430 และ 8080) · ระบบ BloodCount ถูกหยุดไว้ (ยังไม่ได้ลบ)

## 6. วิธีรันซ้ำ

```bash
cd /workspace/plans/invoiceflow/app
cp .env.example .env && docker compose up -d --build
python3 smoke/smoke.py            # ทุกข้อ · หรือ python3 smoke/smoke.py V9 V16
```
