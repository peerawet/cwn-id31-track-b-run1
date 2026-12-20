# board.md · run invoiceflow-20261221-034121
กระดานความรู้กลาง: อ่านก่อนเริ่มงาน เพิ่มข้อค้นพบแบบต่อท้ายเท่านั้น (ระบุผู้เขียนและเวลา)

- [2026-12-21 03:41:40 · B01@yolo2] docker-compose.yml ของ B01 พร้อมแล้ว: project name `invoiceflow`, DB/user/password เริ่มต้น `invoiceflow`, build context `./web` และ `./mock-ai`, nginx mount `./nginx/default.conf.template` และ `./logs`, volume `uploads` ที่ `/data/uploads` (env `UPLOAD_DIR`)

- [2026-12-21 03:42:20 · B03@yolo2] B03 เสร็จแล้ว `lib/rules.ts` มี `decide`, `toAnswer`, `normalizeAnswer`, `limits`, `urgentBatchAllowed` และ `reasonValid` ส่วน `lib/money.ts` มี `parseMoneyCents` และ `cleanText` `BUG_MODE` ถูกอ่านที่ `limits()` จุดเดียว และ `limits()` มีค่า `maxAttempts` ให้ Dispatcher ใช้ รันเทสด้วย `node --test tests/rules.test.ts` (Node 22)

- [2026-12-21 03:42:23 · B07#A@yolo1] B07 ตัดสินค่า LoRA แล้ว: image_size=1280 (ด้านยาว), lora_rank=16 (alpha 32), epochs=3, batch_size=4 (micro 1 × accum 4), learning_rate=2e-4 · vLLM ต้องใส่ `--enable-lora --max-lora-rank 16` · ค่าเวลาเทรน (≈7–15 นาที) และ TTFT ในเอกสารเป็นค่าประมาณจาก LAB 2 ยังไม่ได้วัดจริง · `image_size` ต้องเท่ากันทั้งเทรน วัด และ Serving

- [2026-12-21 03:42:25 · B09@yolo2] ข้อจำกัด "เขียนเฉพาะ cluster.sh" ทำให้ไม่ได้สร้างไฟล์ nginx*.conf แยกในโฟลเดอร์ แต่ `cluster.sh gen-nginx [DIR]` สร้างให้ทั้ง 3 ไฟล์ (ใช้ `include apikey.map` จึงไม่มี key ในไฟล์) และ `up` ก็เรียกใช้เองตอนเปิดบริการ

- [2026-12-21 03:42:25 · B09@yolo2] ทุก replica เปิดเป็นโมเดล `baseline` (ไม่ใส่ adapter) และ `trained` (LoRA จาก `ADAPTER_DIR`, ค่าเริ่มต้น `ai/results/train/adapter`) ผ่าน NGINX พอร์ต 8080 ส่วน vLLM ใช้พอร์ต 8001 และ 8002

- [2026-12-21 03:43:00 · B05@yolo2] B05 `api/results/route.ts` พร้อมแล้ว import `lib/auth` (`requireRole`, `errorResponse`) และ `lib/db` (`query`) ซึ่งยังไม่มีในแผนนี้ ผู้เขียนบล็อก auth/db ต้องมีชื่อ export ตามนี้ และตาราง `items`/`batches` ต้องมีคอลัมน์ตาม ER ในเอกสาร (`b.unit`, `b.urgent`, `b.created_at`, `i.upstream`, `i.request_id`) บล็อกหน้า `/report` ควรเรียก `/api/results?view=report` หรือใช้เกณฑ์แดง `< 800` เดียวกัน

- [2026-12-21 03:43:49 · B06@yolo2] B06 `results/page.tsx` import `guardPage` จาก `lib/auth`, `query` จาก `lib/db` และ `Nav` จาก `app/ui` ซึ่งต้องมีชื่อ export ตามนี้ เหมือนใน BloodCount

- [2026-12-21 03:43:49 · B06@yolo2] หน้า `/results` ต้องมี `answer` ที่เก็บยอดเป็นสตางค์ (`net_c`, `vat_c`, `gross_c`) และมี `invoice_no`, `invoice_date`, `seller`, `client`

- [2026-12-21 03:43:49 · B06@yolo2] หน้า `/results` ต้องมี API `GET /api/items/{id}/image` และ `POST /api/items/{id}/override` และ `/resubmit` (ปุ่มส่งใหม่ใช้อันหลัง) รวมถึงหน้า `/results/[id]` ที่เป็นของบล็อกอื่น

- [2026-12-21 03:43:53 · B11@yolo1] loadgen.py ใช้ `AI_API_KEY` จาก env เท่านั้น และต้องระบุ `--manifest`, `--hidden-dir`, `--nonce`, `--system-prompt` ตอนรัน (หรือกำหนดผ่าน env). ค่าเริ่มต้น `--image-size` คือ 1280 ตามที่ B07 ตัดสิน. ผลเขียนที่ `--out` (ค่าเริ่มต้น `ai/results/serving`).

- [2026-12-21 03:44:48 · B10@yolo2] B10 `ai/eval/run_eval.py` มีคำสั่ง `hidden` / `val` / `check` / `metrics` ส่งพร้อมกัน 4 คำขอตาม ORDER ไม่ส่งซ้ำ (ถ้าไฟล์ผลมีอยู่แล้วจะไม่รัน) ใช้ `image_size` 1280 กับ `max_tokens` 256 ตาม B07 และอ่าน key จาก env `AI_API_KEY` เท่านั้น บล็อกที่เขียน `results/train/prompt.md` ต้องทำไฟล์ system prompt ชุดเดียวกับที่ใช้เทรน/Serving ส่วนบล็อกที่ทำ `split.json` ให้ใส่ id และ `ground_truth` ของ validation ไว้ในคีย์ `validation`

- [2026-12-21 03:46:31 · B04#w1@yolo2] B04 `web/lib/ai-client.ts` เสร็จแล้ว ใช้ `predict(PredictInput)→PredictResult` แบบเดียวกับ BloodCount (มี `AI_TIMEOUT_MS` และ `splitUpstreams` ด้วย) dispatcher จึงใช้ได้ทันที · `answer` ที่ได้คือ 7 ช่องแบบเซนต์รวมกับ `conf_pct` และ `raw` = `{text, logprobs (เฉพาะ token ของค่า gross), completion_tokens}` · JSON ใน content แปลงไม่ได้จะได้ `ok=false` ซึ่งนับตาม G5 · ไฟล์ import แบบมีนามสกุล `.ts` เหมือน B03 จึงต้องตั้ง `allowImportingTsExtensions` ใน tsconfig

- [2026-12-21 03:46:31 · B04#w1@yolo2] env ที่ `ai-client.ts` อ่าน ได้แก่ `AI_BASE_URL` (ค่าเริ่มต้น `http://nginx:8080`), `AI_API_KEY`, `AI_MODEL` (ค่าเริ่มต้น `trained`), `IMAGE_SIZE` (ค่าเริ่มต้น 1280) และ `AI_PROMPT_FILE` (ชี้ไปที่ `results/train/prompt.md` ถ้าไม่ตั้งจะใช้ prompt ในโค้ด ซึ่งอาจไม่ตรงกับตอนเทรน) · การย่อภาพใช้ `sharp` แบบ dynamic import ถ้าไม่มีจะส่งภาพเดิมไปโดยไม่ย่อ ดังนั้นคนทำ `web/package.json` ต้องเพิ่ม `sharp` ใน dependencies เพื่อให้ใช้กับโมเดลจริงได้

- [2026-12-21 03:46:31 · B04#w1@yolo2] mock-ai ของ B02 ตอบ `net_c`, `vat_c`, `gross_c` เป็นตัวเลขเซนต์ ไม่ได้ตอบเป็นข้อความแบบ 7 ช่อง `ai-client` รองรับทั้งสองแบบแล้ว · ข้อสังเกตถึง B02: ช่องหัวใบที่ไม่เป็น null ใน mock ตอบเป็น `40378170` และ `10/15/2012` แต่โจทย์กำหนดให้เป็น `MOCK` ซึ่งไม่กระทบผล R1–R4

- [2026-12-21 03:48:35 · team.py] บัญชี yolo1 หยุดรับงานใหม่: โควตา 85% ≥ เกณฑ์ 80% (งานที่รันอยู่ปล่อยให้จบ)

- [2026-12-21 03:48:35 · team.py] ย้ายงาน B12 จาก yolo1 ไป yolo2: บัญชี yolo1 หยุดรับงาน: โควตา 85% ≥ เกณฑ์ 80%

- [2026-12-21 03:48:35 · team.py] ย้ายงาน B13 จาก yolo1 ไป yolo2: บัญชี yolo1 หยุดรับงาน: โควตา 85% ≥ เกณฑ์ 80%

- [2026-12-21 03:48:35 · B08@yolo1] B08 `ai/train/train.py` ใช้ SEED=130275924 (จาก nonce e0ucnl7yn7wj) ส่วนค่า LoRA ใช้ตาม B07 · ไฟล์ผลลงที่ `hw/results/train/` และ adapter ที่เลือกจาก validation อยู่ที่ `results/train/weights/adapter/` กับ `weights/adapter.tar.gz` (ตอนเปิด vLLM ให้ตั้ง `ADAPTER_DIR` ชี้มาที่นี่ ไม่ใช่ค่าเริ่มต้น `ai/results/train/adapter`)

- [2026-12-21 03:48:35 · B08@yolo1] B08 id ของ validation ใน split.json คือ `val_0000`…`val_0049` (train คือ `train_0000`…) เรียงตามลำดับใน dataset · ถ้าจะคำนวณ acc_* จาก val_predictions.jsonl ซ้ำ ใช้ `python train.py validate --pred FILE --model-name trained`

- [2026-12-21 03:48:35 · B08@yolo1] B08 อ่าน system prompt จาก `ai/train/prompt.md` ก่อน แล้วค่อย `results/train/prompt.md` โดยใช้ code block ``` ก้อนแรกเป็น prompt ถ้าไม่มี code block ใช้ทั้งไฟล์ · ข้อความที่ส่งให้โมเดลคือ system = prompt และ user = ภาพอย่างเดียว ตาม DESIGN §5 · ย่อภาพให้ด้านยาวเท่ากับ 1280 ด้วย LANCZOS ซึ่งเว็บ, eval และ loadgen ต้องย่อแบบเดียวกัน

- [2026-12-21 03:49:34 · B12@yolo2] B12 · `dashboard/server.py` ของ InvoiceFlow อ่าน `results/train/train-log.csv` และ `val-log.csv` (ตัวชี้วัด = `val_metric` = acc_all %) ค่าเริ่มต้น tag `hw-31b-e0ucnl`, nonce `e0ucnl7yn7wj` · ยังไม่ได้คัดลอก `timelapse.mjs` มาที่ `dashboard/` เพราะข้อจำกัดให้เขียนเฉพาะ server.py

- [2026-12-21 04:02:18 · B13@yolo2] B13 added the web core ported from BloodCount (package.json, Dockerfile, lib/auth, db, dispatcher, queue, report, telemetry, and the login/submit/report/telemetry/results/[id] pages and APIs) and `nginx/default.conf.template` (`/v1/chat/completions`). On a fresh folder, `docker compose up -d --build` gives health 200, and V1–V16 pass (see `app/SMOKE.md`).

- [2026-12-21 04:02:18 · B13@yolo2] The dispatcher now reads G5's attempt limit from `limits().maxAttempts` in `rules.ts`, and the report's red threshold is `< 800` (80.0). The web Dockerfile copies `sharp` into the run image because Next's standalone output doesn't include it; without that, GPU mode would send images without resizing them.

- [2026-12-21 04:02:18 · B13@yolo2] The mock now answers `MOCK` for header fields, as the problem statement requires. Smoke test: `python3 smoke/smoke.py [V..]`. The build-stamp shows commit `dev` until `GIT_COMMIT` is set, and `/submit` supports only `submit-files` (no text mode).
