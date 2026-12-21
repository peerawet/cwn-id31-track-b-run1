// รัน: node --test tests/ai-client.test.ts (Node 22)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import type { AddressInfo } from "node:net";
import {
  parseCompletion, predict, confPctFrom, selectValueTokens, topLevelSpans, valueCharRange,
  buildRequestBody, splitUpstreams, MAX_TOKENS,
} from "../lib/ai-client.ts";
import { decide, limits } from "../lib/rules.ts";

const LN = Math.log;
type Tok = { token: string; logprob: number; bytes?: number[] };
const completion = (content: string, toks: Tok[] | null, ct = 40) => ({
  choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop",
    logprobs: toks ? { content: toks } : null }],
  usage: { completion_tokens: ct },
});
/** แบ่ง content ตามจุดตัดที่กำหนด แล้วใส่ logprob ตามฟังก์ชัน */
function tokenize(content: string, cuts: number[], lp: (t: string, i: number) => number): Tok[] {
  const pts = [0, ...cuts, content.length];
  return pts.slice(0, -1).map((s, i) => { const t = content.slice(s, pts[i + 1]); return { token: t, logprob: lp(t, i) }; });
}

const DESIGN_EXAMPLE =
  '{"invoice_no": "40378170", "invoice_date": "10/15/2012", "seller": "Patel, Thompson and Montgomery", ' +
  '"client": "Jackson, Odonnell and Jackson", "net": "$ 8 250,00", "vat": "$ 575,67", "gross": "$ 8 825,67"}';

test("แปลง JSON ครบ 7 ช่องตามตัวอย่าง DESIGN §5", () => {
  const toks = tokenize(DESIGN_EXAMPLE, [], () => 0);
  const { answer, raw } = parseCompletion(completion(DESIGN_EXAMPLE, toks));
  assert.deepEqual(answer, {
    invoice_no: "40378170", invoice_date: "10/15/2012", seller: "Patel, Thompson and Montgomery",
    client: "Jackson, Odonnell and Jackson", net_c: 825000, vat_c: 57567, gross_c: 882567, conf_pct: 100,
  });
  assert.equal(raw.text, DESIGN_EXAMPLE);
  assert.equal(raw.completion_tokens, 40);
});

test("ยอดที่มีช่องว่างคั่นหลักพัน (ช่องว่างปกติ · NBSP · thin space · หลายหลัก)", () => {
  const c = JSON.stringify({ invoice_no: " 1 ", invoice_date: "", seller: "  ", client: null,
    net: "$ 1 234 567,89", vat: "$\u00a08\u00a0250,00", gross: "$ 1\u202f243\u202f817,89" });
  const { answer } = parseCompletion(completion(c, [{ token: c, logprob: 0 }]));
  assert.equal(answer.net_c, 123456789);
  assert.equal(answer.vat_c, 825000);
  assert.equal(answer.gross_c, 124381789);
  assert.equal(answer.invoice_no, "1");
  assert.equal(answer.invoice_date, null);
  assert.equal(answer.seller, null);
  assert.equal(answer.client, null);
});

test("ช่องที่ขาด หรือยอดที่แปลงไม่ได้ → null", () => {
  const c = '{"invoice_no": "7", "net": "abc", "gross": "$ 10,005"}';
  const { answer } = parseCompletion(completion(c, null));
  assert.equal(answer.invoice_date, null);
  assert.equal(answer.seller, null);
  assert.equal(answer.net_c, null);
  assert.equal(answer.vat_c, null);
  assert.equal(answer.gross_c, 1001); // 10.005 → ปัดครึ่งขึ้น 1001
});

test("conf_pct คิดจาก token ในค่า gross เท่านั้น (token อื่น logprob ต่ำไม่มีผล)", () => {
  const c = '{"invoice_no": "1", "net": "$ 1,00", "vat": "$ 0,00", "gross": "$ 1,00"}';
  const gs = c.indexOf('"$ 1,00"}');
  // ตัดให้ค่า gross เป็น token แยกพอดี: `"` | `$ 1` | `,00` | `"}`
  const toks = tokenize(c, [gs, gs + 1, gs + 4, gs + 7], (t, i) => (i === 2 || i === 3 ? LN(0.9) : LN(0.01)));
  const { answer, raw } = parseCompletion(completion(c, toks));
  assert.deepEqual(raw.logprobs.map((t) => t.token), ["$ 1", ",00"]);
  assert.equal(answer.conf_pct, 81); // ⌊0.9 × 0.9 × 100⌋
});

test("token คร่อมขอบค่า gross ทั้งต้นและท้าย นับรวมทั้ง token · token ข้างนอกไม่นับ", () => {
  const c = '{"net": "$ 8 250,00", "vat": "$ 575,67", "gross": "$ 8 825,67"}';
  const q = c.indexOf('"$ 8 825,67"');
  // `…"gross": ` | `"$` (คร่อมขอบต้น) | ` 8` | ` 825` | `,67"}` (คร่อมขอบท้าย)
  const cuts = [q, q + 2, q + 4, q + 8];
  const lps = [LN(0.001), LN(0.8), LN(1), LN(1), LN(0.5)];
  const toks = tokenize(c, cuts, (_t, i) => lps[i]);
  const { answer, raw } = parseCompletion(completion(c, toks));
  assert.deepEqual(raw.logprobs.map((t) => t.token), ['"$', " 8", " 825", ',67"}']);
  assert.equal(answer.conf_pct, 40); // ⌊0.8 × 0.5 × 100⌋
  assert.equal(answer.gross_c, 882567);
  // token ที่จบพอดีที่เครื่องหมายคำพูดเปิด หรือเริ่มที่คำพูดปิด → ไม่นับ
  const toks2 = tokenize(c, [q + 1, c.length - 2], (_t, i) => [LN(0.01), LN(0.7), LN(0.01)][i]);
  assert.deepEqual(parseCompletion(completion(c, toks2)).raw.logprobs.map((t) => t.token), ["$ 8 825,67"]);
  assert.equal(parseCompletion(completion(c, toks2)).answer.conf_pct, 70);
});

test("ค่า gross เป็น null → gross_c null · conf จาก token ของ null · R4 = INVALID", () => {
  const c = '{"invoice_no": "61356291", "invoice_date": null, "seller": "Chapman, Kim and Green", ' +
    '"client": null, "net": "$ 192,81", "vat": "$ 19,28", "gross": null}';
  const at = c.lastIndexOf("null");
  const toks = tokenize(c, [at, at + 2], (_t, i) => [LN(0.5), LN(0.4), LN(0.3)][i]);
  const { answer, raw } = parseCompletion(completion(c, toks));
  assert.equal(answer.gross_c, null);
  assert.equal(answer.net_c, 19281);
  assert.equal(answer.vat_c, 1928);
  assert.deepEqual(raw.logprobs.map((t) => t.token), ["nu", "ll}"]);
  assert.equal(answer.conf_pct, 12); // ⌊0.4 × 0.3 × 100⌋ = 12 ตรงตัวอย่างโจทย์
  assert.equal(decide(answer, limits("0")), "INVALID");
});

test("gross เป็นข้อความว่าง → null และใช้ token ของ \"\" (ไม่ได้ 100 ฟรี)", () => {
  const c = '{"gross": ""}';
  const toks = tokenize(c, [10, 12], (_t, i) => [LN(0.1), LN(0.6), LN(0.1)][i]);
  const { answer } = parseCompletion(completion(c, toks));
  assert.equal(answer.gross_c, null);
  assert.equal(answer.conf_pct, 60);
});

test("token ตัดกลางตัวอักษรหลายไบต์: ใช้ตำแหน่งจาก bytes", () => {
  const c = '{"seller": "ก", "gross": "$ 5,00"}';
  const b = [...Buffer.from(c, "utf8")];
  const sb = b.indexOf(0xe0); // "ก" = e0 b8 81
  const gq = Buffer.byteLength(c.slice(0, c.indexOf('"$ 5,00"')));
  const parts = [[0, sb + 1], [sb + 1, gq + 1], [gq + 1, gq + 7], [gq + 7, b.length]];
  const toks = parts.map(([s, e], i) => ({
    token: i === 0 ? "bytes:\\xe0" : Buffer.from(b.slice(s, e)).toString("utf8"),
    logprob: [LN(0.1), LN(0.1), LN(0.75), LN(0.1)][i], bytes: b.slice(s, e),
  }));
  const { answer } = parseCompletion(completion(c, toks));
  assert.equal(answer.gross_c, 500);
  assert.equal(answer.conf_pct, 75);
});

test("รูปแบบ mock (B02): ยอดเป็น *_c และส่ง logprob มาเฉพาะ token ของค่า → conf_pct 90", () => {
  const c = '{"invoice_no":"40378170","invoice_date":"10/15/2012","seller":"MOCK","client":"MOCK",' +
    '"net_c":10000,"vat_c":700,"gross_c":10700,"conf_pct":12}';
  const { answer } = parseCompletion(completion(c, [{ token: "10700", logprob: LN(0.9) }]));
  assert.equal(answer.gross_c, 10700);
  assert.equal(answer.net_c, 10000);
  assert.equal(answer.conf_pct, 90); // ไม่ใช้ตัวเลขที่โมเดลพิมพ์เอง (12)
  const n = '{"net_c":10000,"vat_c":700,"gross_c":null,"conf_pct":90}';
  const a2 = parseCompletion(completion(n, [{ token: "null", logprob: LN(0.9) }])).answer;
  assert.equal(a2.gross_c, null);
  assert.equal(a2.conf_pct, 90);
});

test("JSON เข้มงวด: ช่องว่างหัวท้ายแปลงได้ · ตำแหน่ง token ยังตรง · รั้ว ```json ไม่ใช่ JSON (ตัดสินใจในระยะ C)", () => {
  const c = '\n {"gross": "$ 1,50"}\n';
  const q = c.indexOf('"$ 1,50"');
  const toks = tokenize(c, [q + 1, q + 7], (_t, i) => [LN(0.2), LN(0.95), LN(0.2)][i]);
  const { answer } = parseCompletion(completion(c, toks));
  assert.equal(answer.gross_c, 150);
  assert.equal(answer.conf_pct, 95);
  const fenced = '```json\n{"gross": "$ 1,50"}\n```';
  assert.throws(() => parseCompletion(completion(fenced, null)), /not JSON|not an object/);
});

test("JSON เสีย หรือไม่ใช่ object → โยน Error (นับเป็นไม่สำเร็จตาม G5)", () => {
  for (const bad of ['{"gross": "$ 1,00"', "gross: 1", "[1,2]", "null", "", '{"gross": "$ 1,00"} extra']) {
    assert.throws(() => parseCompletion(completion(bad, null)), new RegExp("not JSON|not an object"), bad);
  }
  assert.throws(() => parseCompletion({ choices: [] }));
  assert.throws(() => parseCompletion({ choices: [{ message: { content: null } }] }));
});

test("ไม่มี logprobs → conf_pct 0 · ผลรวม logprob ปัดลงแบบไม่หลุดจากความคลาดเคลื่อน", () => {
  const { answer } = parseCompletion(completion('{"gross": "$ 1,00"}', null));
  assert.equal(answer.conf_pct, 0);
  assert.equal(confPctFrom([{ token: "x", logprob: LN(0.9) }]), 90);
  assert.equal(confPctFrom([{ token: "x", logprob: LN(0.97) }]), 97);
  assert.equal(confPctFrom([{ token: "x", logprob: -Infinity }]), 0);
  assert.equal(confPctFrom([{ token: "x", logprob: 0 }]), 100);
  assert.equal(confPctFrom([{ token: "x", logprob: NaN }]), 0);
});

test("topLevelSpans ข้าม object/array ซ้อนและ escape", () => {
  const c = '{"a": {"gross": "x"}, "b": ["}", "\\""], "gross": "$ 2,00"}';
  const sp = topLevelSpans(c).get("gross")!;
  assert.equal(c.slice(...valueCharRange(sp)), "$ 2,00");
  assert.equal(selectValueTokens(c, ...valueCharRange(sp), [{ token: c, logprob: -1 }]).length, 1);
});

test("splitUpstreams ตัวสุดท้ายคือตัวที่ตอบ", () => {
  assert.deepEqual(splitUpstreams("10.0.0.2:8101, 10.0.0.3:8201"), { responded: "10.0.0.3:8201", failed: ["10.0.0.2:8101"] });
  assert.deepEqual(splitUpstreams(null), { responded: null, failed: [] });
});

test("buildRequestBody ตาม DESIGN §5 · ย่อภาพด้วย image_size", async () => {
  let gotSize = 0;
  const b = await buildRequestBody({
    filename: "a.png", body: new Uint8Array([1, 2, 3]), attempt: 1, model: "trained", imageSize: 1280,
    systemPrompt: "SP", resize: async (_img, n) => { gotSize = n; return { bytes: new Uint8Array([9]), mime: "image/jpeg" }; },
  });
  assert.equal(gotSize, 1280);
  assert.equal(b.model, "trained");
  assert.equal(b.temperature, 0);
  assert.equal(b.max_tokens, MAX_TOKENS);
  assert.equal(b.logprobs, true);
  assert.equal(b.top_logprobs, 1);
  assert.equal(b.stream, false);
  const msgs = b.messages as any[];
  assert.deepEqual(msgs[0], { role: "system", content: "SP" });
  assert.equal(msgs[1].content[0].image_url.url, "data:image/jpeg;base64,CQ==");
  // ย่อไม่ได้ (ไม่มี sharp หรือไฟล์เสีย) → ส่งภาพเดิมตามชนิดไฟล์
  const b2 = await buildRequestBody({ filename: "a.png", body: new Uint8Array([1]), attempt: 1, systemPrompt: "SP", resize: async () => null });
  assert.equal((b2.messages as any[])[1].content[0].image_url.url, "data:image/png;base64,AQ==");
});

// ───────── predict กับเซิร์ฟเวอร์ทดสอบในเครื่อง ─────────
let srv: http.Server;
let base = "";
const seen: { headers: http.IncomingHttpHeaders; body: any }[] = [];
before(async () => {
  srv = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      const body = JSON.parse(data);
      seen.push({ headers: req.headers, body });
      const name = decodeURIComponent(String(req.headers["x-item-name"]));
      if (name.startsWith("slow")) return; // ไม่ตอบ → timeout
      const h = { "Content-Type": "application/json", "X-Request-Id": "ab".repeat(16), "X-Upstream": "u1:1, u2:2" };
      if (name.startsWith("e500")) { res.writeHead(500, h); return res.end('{"error":"x"}'); }
      const content = name.startsWith("badjson") ? '{"gross": "$ 1,0' : DESIGN_EXAMPLE;
      res.writeHead(200, h);
      res.end(JSON.stringify(completion(content, tokenize(content, [], () => LN(0.5)))));
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
});
after(() => { srv.closeAllConnections(); srv.close(); });

const call = (filename: string, extra: object = {}) =>
  predict({ filename, body: new Uint8Array([1, 2]), attempt: 2, baseUrl: base, apiKey: "test-only", systemPrompt: "SP", resize: async () => null, ...extra });

test("predict 200 → ok · header ตามที่ได้รับ · raw.logprobs เฉพาะค่า gross", async () => {
  const r = await call("ใบ 1.jpg");
  assert.equal(r.ok, true);
  assert.equal(r.httpStatus, 200);
  assert.equal(r.requestId, "ab".repeat(16));
  assert.equal(r.upstream, "u1:1, u2:2");
  assert.equal(r.answer!.gross_c, 882567);
  assert.equal(r.answer!.conf_pct, 50); // token เดียวคลุมทั้งข้อความ logprob ln 0.5
  assert.equal((r.raw as any).logprobs.length, 1);
  const s = seen.at(-1)!;
  assert.equal(s.headers["x-item-name"], encodeURIComponent("ใบ 1.jpg"));
  assert.equal(s.headers["x-attempt"], "2");
  assert.equal(s.headers.authorization, "Bearer test-only");
});

test("predict: HTTP 500 · JSON เสีย · timeout · เชื่อมต่อไม่ได้ → ok=false (Dispatcher นับ G5)", async () => {
  const r500 = await call("e500.jpg");
  assert.deepEqual([r500.ok, r500.httpStatus, r500.answer, r500.error], [false, 500, null, "HTTP 500"]);
  const rb = await call("badjson.jpg");
  assert.equal(rb.ok, false);
  assert.equal(rb.httpStatus, 200);
  assert.equal(rb.answer, null);
  assert.match(rb.error!, /not JSON/);
  assert.equal((rb.raw as any).text, '{"gross": "$ 1,0');
  const rt = await call("slow.jpg", { timeoutMs: 150 });
  assert.deepEqual([rt.ok, rt.httpStatus, rt.error], [false, null, "timeout"]);
  const rc = await predict({ filename: "a.jpg", body: "x", attempt: 1, baseUrl: "http://127.0.0.1:1", systemPrompt: "SP" });
  assert.equal(rc.ok, false);
  assert.match(rc.error!, /^connect:/);
});

// ───────── ต่อกับ mock-ai จริงของ B02 (ข้ามถ้าไม่มี python3) ─────────
const hasPy = spawnSync("python3", ["--version"]).status === 0;
test("ต่อกับ mock-ai/server.py: ผลจากชื่อไฟล์ · fail2 · poison", { skip: !hasPy && "ไม่มี python3" }, async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const py: ChildProcess = spawn("python3", ["-I", path.resolve(import.meta.dirname, "../../mock-ai/server.py")], {
    env: { ...process.env, PORT: String(port), MOCK_DELAY_MS: "0", MOCK_UPSTREAM_NAME: "mock-ai-0" }, stdio: "ignore",
  });
  try {
    const mb = `http://127.0.0.1:${port}`;
    const p = (filename: string, attempt = 1) =>
      predict({ filename, body: new Uint8Array([0xff, 0xd8]), attempt, baseUrl: mb, systemPrompt: "SP", resize: async () => null, timeoutMs: 5000 });
    let r = await p("n10000_v700_g10700_m1_a.jpg");
    for (let i = 0; i < 50 && r.httpStatus === null; i++) { await new Promise((z) => setTimeout(z, 100)); r = await p("n10000_v700_g10700_m1_a.jpg"); }
    assert.equal(r.ok, true, r.error ?? "");
    assert.equal(r.upstream, "mock-ai-0");
    assert.match(r.requestId!, /^[0-9a-f]{32}$/);
    assert.equal(r.answer!.gross_c, 10700);
    assert.equal(r.answer!.net_c, 10000);
    assert.equal(r.answer!.vat_c, 700);
    assert.equal(r.answer!.invoice_no, null);
    assert.equal(r.answer!.conf_pct, 90);
    const g0 = await p("n10000_v700_g0_m0.jpg");
    assert.equal(g0.answer!.gross_c, null);
    assert.equal(g0.answer!.conf_pct, 90);
    assert.equal(decide(g0.answer!, limits("0")), "INVALID");
    assert.deepEqual([(await p("x_fail2.jpg", 1)).httpStatus, (await p("x_fail2.jpg", 2)).httpStatus, (await p("x_fail2.jpg", 3)).ok], [500, 500, true]);
    assert.equal((await p("poison.jpg", 3)).httpStatus, 500);
  } finally {
    py.kill();
  }
});
