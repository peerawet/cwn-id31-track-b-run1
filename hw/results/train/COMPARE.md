# COMPARE · InvoiceFlow (M4 · `hw-31b-e0ucnl`)

- **โมเดล:** `Qwen/Qwen3-VL-2B-Instruct` + LoRA (`lora_rank 16` · `alpha 32` · dropout 0.05 · q/k/v/o + gate/up/down ของ language model) · `image_size 1280` · `temperature 0` · `max_tokens 256` · seed `130275924`
- **Checkpoint:** Baseline = โมเดลตั้งต้นไม่ใส่ adapter (system prompt ขนาดภาพ และ `max_tokens` ชุดเดียวกัน · เปิดด้วย vLLM ผ่าน NGINX เหมือนกัน) · Trained = adapter จบ epoch 3 (`best_epoch 3` ใน `model-card.json`)
- **การเทรน:** 3 epoch · 321 step (batch 4 = micro 1 × grad-accum 4) · 1,501.3 วินาที บน RTX 4090 1 ใบ (instance `67034046`) · train 425 ใบ · validation 50 ใบ · ไม่ได้ดาวน์โหลด split `test` (`DATA-CARD.md`)
- **system prompt:** `results/train/prompt.md` (sha256 `9a520a5a…f775d`) ข้อความเดียวกับที่ `train.py` `run_eval.py` และเว็บ (`lib/ai-client.ts`) ใช้

---

## 1. ตัวชี้วัดบน Validation (`val_predictions.jsonl`, M = 50) — M4a

คำนวณซ้ำจาก `results/train/val_predictions.jsonl` (100 บรรทัด: `baseline` 50 + `trained` 50) โดยแยกตาม `model` และใช้ช่อง `truth` ในไฟล์ · ข้อความเทียบตรงทุกตัวอักษรหลังตัดช่องว่างหัวท้าย · ยอดเงินเทียบหน่วยเซนต์ · `answer = null` นับผิดทุกช่อง · ปัดครึ่งขึ้นทศนิยม 1 ตำแหน่ง

| ตัวชี้วัด | Baseline | Trained | ส่วนต่าง |
|---|---:|---:|---:|
| `acc_invoice_no` | 0.0 | 96.0 | +96.0 |
| `acc_invoice_date` | 0.0 | 96.0 | +96.0 |
| `acc_gross` | 0.0 | 96.0 | +96.0 |
| **`acc_all`** (หลัก) | **0.0** (0/50) | **96.0** (48/50) | **+96.0** |
| บรรทัดที่ `answer = null` | 50 | 0 | |

หมายเหตุ: `run_eval.py metrics --pred results/train/val_predictions.jsonl` โดยไม่แยก model จะรวม 100 บรรทัดเป็นชุดเดียว (`acc_all 48.0` = (0 + 48) ÷ 100) ตัวเลขในตารางนี้คือค่าแยกตาม model

### ทำไม Baseline ได้ 0.0 — การอ่านคำตอบแบบ JSON เข้มงวด

โมเดลตั้งต้นตอบเนื้อหาถูกเกือบทุกใบ แต่**ห่อ JSON ด้วย** ```` ```json … ``` ```` ทุกใบ (50/50 ใบบน validation และ 26/26 ใบบนชุดวัดผลลับ) โจทย์ข้อ 4 กำหนดให้ `raw.text` เป็น JSON 1 ก้อน และ "JSON แปลงไม่ได้ = `answer` เป็น `null` และรายการเป็น `ERROR` ตาม G5" จึงตัดสินใจอ่านแบบเข้มงวด: `json.loads(text.strip())` เท่านั้น ไม่ตัด fence ออก ทั้งใน `run_eval.py` (`answer_from_raw`) และในเว็บ (`lib/ai-client.ts`) เพื่อให้ `answer` ใน predictions ตรงกับสถานะที่เว็บแสดง ผลคือบรรทัดของ Baseline ทุกบรรทัดมี `error = "unparsable model answer"` และ `answer = null`

ถ้าตัด fence ออกก่อนอ่าน Baseline จะได้คะแนนสูงกว่านี้มาก ตัวเลข 0.0 จึงวัด "ทำตามรูปแบบคำตอบที่ระบบต้องการได้หรือไม่" รวมกับความถูกของเนื้อหา สิ่งที่ LoRA สอนได้ชัดที่สุดคือให้ตอบ JSON เปล่าตามรูปแบบทุกครั้ง (Trained: `answer = null` 0 บรรทัด)

### 2 ใบที่ Trained "ผิด" บน validation คือเฉลยในไฟล์เป็น `null` ไม่ใช่โมเดลอ่านผิด

| `id` | `truth` ในไฟล์ | โมเดลตอบ | เฉลยจริงใน Dataset |
|---|---|---|---|
| `val_0001` | ทุกช่อง `null` | `16220332` · `05/15/2017` · gross `$69138,73` → 6913873 | `16220332` · `05/15/2017` · `$ 69138,73` |
| `val_0029` | ทุกช่อง `null` | `52060328` · `10/11/2019` · gross `$ 177,10` → 17710 | `52060328` · `10/11/2019` · `$ 177,10` |

ทั้ง 2 แถวใน split `validation` ของ `katanaml-org/invoices-donut-data-v1` มี `ground_truth` รูปแบบผิดปกติ: `val_0001` ไม่มีชั้น `header`/`summary` (ทุกช่องอยู่ใต้ `gt_parse` ตรง ๆ) และ `val_0029` ใช้ key `"None"` แทน `header` · ตัวอ่านเฉลยของเรา (`truth_from_ground_truth` / `target_from_gt`) อ่านเฉพาะ `gt_parse.header` และ `gt_parse.summary` จึงได้ `null` ทุกช่อง (ตรงกับ `DATA-CARD.md`: val มี `invoice_no` null 2 ใบ · `gross_c` null 2 ใบ) · ถ้าใช้เฉลยที่ถูกต้อง Trained จะได้ `acc_all` = **100.0** (50/50) ส่วน Baseline ยังเป็น 0.0

ผลข้างเคียงที่ต้องรายงาน: ปัญหาเดียวกันใน split `train` ทำให้มีราว 9–14 ใบ (`DATA-CARD.md`: `invoice_no` null 9 · `gross_c` null 14) ที่เป้าหมายตอนเทรนเป็น `null` ทั้งที่ในภาพมีค่า เราไม่ได้แก้ก่อนเทรน · บนชุดวัดผลลับ Trained ไม่ตอบ `null` ในช่องที่คิดคะแนนเลย (26/26 ใบมี `invoice_no` · `invoice_date` · `gross_c`) จึงไม่เห็นผลเสียจากเป้าหมายที่ผิดนี้

### การวัดผล 2 รอบ (`results/eval-round1-bug/`)

- **รอบ 1 (ส่งคำขอ 00:18:10–00:18:58 UTC)**: `raw.logprobs` ว่างทุกบรรทัด เพราะ vLLM ต่อ `<|im_end|>` ท้ายข้อความที่คืนพร้อม logprobs ฟังก์ชันหา token ของค่า `gross` จึงหาตำแหน่งไม่เจอ → `conf_pct = 0` ทุกใบ
- **แก้แล้ววัดใหม่ทั้งชุด รอบ 2 (ส่งคำขอ 00:20:19–00:21:06 UTC)**: เป็นไฟล์ใน `results/quality/` และ `results/train/val_predictions.jsonl` ที่ใช้รายงาน · logprobs ครบ 26/26 ใบ
- ไฟล์ของรอบ 1 เก็บไว้ใน `results/eval-round1-bug/` ไม่ได้ลบ (sha256 ของทุกไฟล์อยู่ใน heartbeat) · `raw.text` ของ Trained ตรงกันระหว่าง 2 รอบ 25/26 ใบ (vLLM batch ไม่ deterministic 100% แม้ `temperature 0`) ช่องที่คิดคะแนนเหมือนเดิม
- `answer` ของทั้ง 2 รอบคำนวณจาก `raw` ที่บันทึกไว้ด้วยฟังก์ชันเดียวกัน (`answer_from_raw` แบบเข้มงวด) บนเครื่องที่เช่า ก่อนลบเครื่อง · `run_eval.py check` ผ่านทุกไฟล์ของรอบ 2 · ไฟล์รอบ 1 ไม่ผ่าน check ในบรรทัดของ Trained ด้วยเหตุ `no logprobs` ตามที่อธิบายข้างบน

---

## 2. รายการของชุดวัดผลลับที่ดูด้วยตาแล้วโมเดลที่เทรนตอบผิด — M4b

**ดูด้วยตาครบทั้ง 26 ใบแล้ว ไม่พบใบที่ Trained ตอบผิดในช่องที่คิดคะแนน** จึงไม่ระบุ `id` ใด (ไม่ถึงขั้นต่ำ 3 `id` ของเกณฑ์ M4b ซึ่งยอมรับว่าไม่ได้คะแนนส่วนนี้ ดีกว่าระบุใบที่เห็นว่าถูกว่าเป็นใบที่ผิด)

วิธีตรวจ: วาดคำตอบของโมเดล (`invoice_no` · `invoice_date` · `gross`) ลงบนภาพแต่ละใบ แล้วอ่านเทียบกับ "Invoice no:" · "Date of issue:" · ช่อง Gross worth ของแถว Total ในตาราง SUMMARY · ใบที่ตาราง SUMMARY อยู่ต่ำ ตัดภาพส่วนล่างมาดูแยก · ทุกใบในคำตอบของโมเดลมี `net_c + vat_c = gross_c` พอดี (D = 0 ทั้ง 26 ใบ) และใบที่ตรวจด้วยการบวก Net worth รายการ + VAT 10% (เช่น `53d02110` 516,81 + 51,68 = 568,49) ได้ตรงกับยอด Total ในภาพ

ใบที่ความเสี่ยงสูงที่สุด (ไม่ได้อ้างว่าผิด): `conf_pct` ต่ำสุด 3 ใบคือ `95601ece` (45) · `475cb0f3` (55) · `4cff289c` (66) ทั้ง 3 ใบตรวจแล้วอ่านถูกทุกช่อง · `conf_pct` ต่ำบอกว่าโมเดลไม่มั่นใจในการเขียน token ของยอด gross (เช่นตำแหน่งช่องว่างและเครื่องหมาย `$`) ไม่ได้แปลว่าค่าที่อ่านผิด

ความเสี่ยงที่ตรวจด้วยตาไม่ได้: ถ้าเฉลยลับของบางใบมีรูปแบบผิดปกติแบบ `val_0001`/`val_0029` และถูกอ่านเป็น `null` คะแนนของใบนั้นจะผิดทั้งที่โมเดลอ่านถูก

---

## 3. Overfitting (อ้างอิง `train-log.csv` และ `val-log.csv`) — M4c

`train_loss` = ค่าเฉลี่ยของ step ใน epoch จาก `train-log.csv` (107 step ต่อ epoch · loss เฉพาะ token ของคำตอบ JSON) · `val_loss` และ `val_metric` (= `acc_all` บน validation ระหว่างเทรน) จาก `val-log.csv`

| Epoch | `train_loss` เฉลี่ย | `train_loss` 10 step สุดท้าย | `val_loss` | `val_metric` (`acc_all`) |
|---:|---:|---:|---:|---:|
| 1 | 0.0523 | 0.0250 | 0.023880 | 96.0 |
| 2 | 0.0247 | 0.0294 | 0.019090 | 96.0 |
| 3 | 0.0168 | 0.0132 | 0.019031 | 96.0 |

**ข้อสรุป: ยังไม่พบ Overfitting แต่ใกล้จุดอิ่มตัว** `val_loss` ลดลงทุก epoch (0.023880 → 0.019090 → 0.019031) ไม่มี epoch ใดที่ `val_loss` เพิ่มขึ้นขณะที่ `train_loss` ลดลง · แต่ช่วง epoch 2 → 3 `train_loss` เฉลี่ยลด 32.0% (0.0247 → 0.0168) ขณะที่ `val_loss` ลดเพียง 0.3% (0.019090 → 0.019031) และ `val_metric` คงที่ 96.0 ทั้ง 3 epoch (เพดานจริงเพราะ 2 ใบมีเฉลย `null` ตามข้อ 1) ถ้าเทรนต่ออีก epoch มีแนวโน้มที่ `val_loss` จะเริ่มขึ้น จึงหยุดที่ 3 epoch และเลือก adapter ของ epoch 3 ซึ่ง `val_loss` ต่ำสุด

### สิ่งที่ควรทำต่อ

1. แก้ตัวอ่านเฉลยให้รองรับ `gt_parse` แบบไม่มี `header`/`summary` และ key `"None"` แล้วเทรนใหม่ เพื่อไม่ให้ราว 9–14 ใบในชุดเทรนสอนให้ตอบ `null`
2. ถ้าต้องการเทียบ Baseline ในแง่ "อ่านเนื้อหาถูกไหม" แยกจาก "ตอบรูปแบบถูกไหม" ให้รายงานตัวชี้วัดเพิ่มที่ตัด fence ก่อนอ่าน (ไม่ใช้แทนตัวชี้วัดหลัก)
3. `val_metric` อิ่มตัวตั้งแต่ epoch 1 จึงลดเหลือ 2 epoch ได้โดยไม่เสียความแม่นยำ ประหยัดเวลาเทรนราว 8 นาที
