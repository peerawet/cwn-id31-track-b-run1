# REPORT · invoiceflow

**run:** `invoiceflow-20261221-034121` · `/workspace/.agent-team/invoiceflow-20261221-034121` · โจทย์: สร้างระบบ InvoiceFlow (แทร็ก B ข้อ 3 · ป้ายเครื่อง hw-31b-e0ucnl) โดยต่อยอดแกนเว็บของ BloodCount: เว็บพอร์ต 3430 พร้อมโหมดจำลอง และชุด AI สำหรับเทรน Qwen3-VL-2B LoRA เปิดบริการ vLLM บน 2 GPU วัดผล และเก็บหลักฐาน

## ตารางบล็อก (แผน vs จริง)

| บล็อก | สกิล | บัญชีแผน | บัญชีจริง | นาทีแผน | นาทีจริง | tokens (ไม่รวม cache read) | ครั้ง | สถานะ | ไฟล์ผล |
|---|---|---|---|---|---|---|---|---|---|
| **B01** | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 0.80 | 0.27 | 20,514 | 1 | ok | ✅ docker-compose.yml |
| B02 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 0.83 | 1.02 | 30,577 | 1 | ok | ✅ mock-ai/server.py |
| **B03** | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 2.01 | 0.65 | 39,049 | 1 | ok | ✅ web/lib/rules.ts |
| B04 | 🔍 review | yolo2(ทำ), cyolo1(ตรวจ) | yolo2(ทำ), cyolo1(ตรวจ) | 4.34 | 4.70 | 140,991 | 2 | ok | ✅ web/lib/ai-client.ts |
| **B05** | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 0.80 | 0.67 | 37,899 | 1 | ok | ✅ web/app/api/results/route.ts |
| **B06** | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 2.01 | 0.80 | 48,058 | 1 | ok | ✅ web/app/results/page.tsx |
| B07 | ⚖️ debate | yolo2(ตอบ), cyolo1(ตอบ), yolo1(ตัดสิน) | cyolo1(ตอบ), yolo1(ตอบ), yolo2(ตัดสิน) | 1.25 | 1.58 | 117,431 | 3 | ok | ✅ ai/train/DECISION.md |
| B08 | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 2.01 | 5.58 | 140,398 | 1 | ok | ✅ ai/train/train.py |
| B09 | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 2.01 | 1.02 | 51,184 | 1 | ok | ✅ ai/serve/cluster.sh |
| B10 | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 0.80 | 1.80 | 79,330 | 1 | ok | ✅ ai/eval/run_eval.py |
| B11 | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 2.01 | 1.45 | 56,699 | 1 | ok | ✅ ai/loadgen/loadgen.py |
| B12 | 🧠 yolo | yolo1(ทำ) | yolo2(ทำ) | 0.80 | 0.98 | 64,564 | 1 | ok | ✅ dashboard/server.py |
| **B13** | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 2.01 | 12.73 | 199,739 | 1 | ok | ✅ SMOKE.md |

- tokens รวมของบล็อก **1,026,433** = ผลรวมจาก ledger ของ run (16 การเรียก) **1,026,433** ✅ ตรงกัน
- การเรียกที่ไม่ใช่บล็อก (ตรวจความพร้อม ฯลฯ): 0 ครั้ง · 0 tokens (ไม่นับในตาราง)
- เวลารวม: แผน 9.2 นาที · จริง 20.9 นาที
- บล็อกเสร็จ 13/13

## ภาพ

![Gantt จริง](gantt-actual.png)

![แผน vs จริง](compare.png)

## ความต่างระหว่างแผนกับของจริง

- B11: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- B12: แผน yolo1(ทำ) → จริง yolo2(ทำ)
- (export ส่งเป็นฝั่ง yolo/cyolo ไม่ผูกบัญชี เพื่อให้ failover ของ agent-team ทำงาน → agent-team เลือกบัญชีในฝั่งเองตามโหลด/โควตา ดู references/run.md)
- event worker_stop:  → โควตา 85% ≥ เกณฑ์ 80%
- event worker_switch: B12 yolo1→yolo2 บัญชี yolo1 หยุดรับงาน: โควตา 85% ≥ เกณฑ์ 80%
- event worker_switch: B13 yolo1→yolo2 บัญชี yolo1 หยุดรับงาน: โควตา 85% ≥ เกณฑ์ 80%

## ตัวปรับเวลา k (calib.json)

`/workspace/plans/calib.json`: {"yolo": 0.2732, "cyolo": 0.1356, "review": 0.2593, "debate": 0.1759}

k = นาทีจริง ÷ นาทีแผน (ก่อนคูณ k) แยกตามสกิล · `plan` ครั้งถัดไปคูณเวลาแต่ละบล็อกด้วย k ของสกิลนั้น

## อธิบายบล็อกที่คลาดจากแผนมากที่สุด

**B13 (รวมระบบและ smoke test) แผน 2.01 นาที · จริง 12.73 นาที · ช้ากว่าแผน 10.7 นาที (6.3 เท่า)** และใช้ token มากที่สุด (199,739)
- B13 ไม่ได้รันทดสอบอย่างเดียว ต้องประกอบระบบด้วย: B01–B12 ส่งมาเฉพาะไฟล์หลัก B13 จึงคัดลอกและปรับไฟล์จาก BloodCount (หน้าเว็บ API ส่วน auth/db/queue/report, Dockerfile, NGINX template, `smoke.py`) ให้เข้ากับ InvoiceFlow ตามรายการใน `app/SMOKE.md` หัวข้อ 1
- ต้องรัน `docker compose up -d --build` จากโฟลเดอร์ใหม่ (build image Next.js ใหม่ทั้งหมด) แล้วรัน V1–V16 ครบ และตรวจเพิ่มอีกหลายข้อ
- เวลาแผนคูณ k ของ yolo = 0.1608 ที่ได้จาก BloodCount ซึ่งบล็อก yolo ส่วนใหญ่ของ BloodCount เป็นงานเขียนไฟล์เดียว ค่า k นี้จึงต่ำเกินไปสำหรับบล็อกรวมระบบ · ครั้งต่อไปควรแยกขนาดของบล็อกรวมระบบเป็น L หรือแยก k ของบล็อกที่ต้อง build

**B08 (สคริปต์เทรน LoRA · opus/high) แผน 2.01 · จริง 5.58 นาที** เป็นบล็อกที่ช้ากว่าแผนอันดับ 2 ด้วยเหตุผลเดียวกัน: งานใหญ่กว่าบล็อก yolo ทั่วไปของ BloodCount แต่ใช้ k ตัวเดียวกัน

**ภาพรวม แผน 9.2 นาที · จริง 20.9 นาที** แผนรอบนี้วางซ้ำด้วยค่า k จาก BloodCount (ดูหมายเหตุใน `PLAN.md`) · ส่วนต่างเกือบทั้งหมดมาจาก B13 และ B08 · ค่า k ใหม่หลังรอบนี้: yolo 0.2732 · cyolo 0.1356 · review 0.2593 · debate 0.1759

**บัญชีที่ต่างจากแผน (B11 B12 B13)** บัญชี yolo1 ใช้โควตาถึง 85% ซึ่งเกินเกณฑ์ 80% ของ agent-team ระหว่างรัน · agent-team จึงหยุดส่งงานให้ yolo1 และย้าย B12 B13 ไป yolo2 เอง (event `worker_switch` ข้างบน) · ไม่มีบล็อกที่ล้มเหลว
