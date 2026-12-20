// ตัวเรียกโมเดลผ่าน NGINX /v1/chat/completions ตาม DESIGN §5 — ใช้โดย Dispatcher เท่านั้น
// interface เดียวกับ BloodCount (predict → PredictResult) จึงต่อกับ Dispatcher เดิมได้โดยไม่เปลี่ยน G4 · G5:
//   ส่ง 1 ครั้งต่อการเรียก ไม่ลองซ้ำเอง · ok=false เมื่อ HTTP ≠ 200 · timeout · เชื่อมต่อไม่ได้ · JSON แปลงไม่ได้
// ไม่มีค่า key ในไฟล์นี้: อ่าน AI_BASE_URL · AI_API_KEY · AI_MODEL · IMAGE_SIZE · AI_PROMPT_FILE จาก env ตอนเรียก
import { readFileSync } from "node:fs";
import type { Answer } from "./rules.ts";
import { cleanText, parseMoneyCents } from "./money.ts";

export const AI_TIMEOUT_MS = 60_000;
export const MAX_TOKENS = 256;
/** ด้านยาวของภาพที่ส่งให้โมเดล ต้องเท่ากับ image_size ใน train-config.json (B07 = 1280) */
export const DEFAULT_IMAGE_SIZE = 1280;
/** ช่องคำตอบหลักของแทร็ก B */
export const PRIMARY_FIELD = "gross";

export const DEFAULT_SYSTEM_PROMPT =
  // same text as ai/train/prompt.md (train · eval · serving must use one prompt)
  "You read one scanned invoice image. Reply with exactly one JSON object and nothing else, with the keys in this order: invoice_no, invoice_date, seller, client, net, vat, gross. Copy each value exactly as printed on the invoice. net, vat and gross are the total net worth, total VAT and total gross worth from the summary table; keep the amount text as printed (for example \"$ 8 825,67\"). Use null for any field you cannot read.";

/** answer ที่เก็บในฐานข้อมูล: 7 ช่อง (ยอดเป็นเซนต์) + conf_pct */
export interface AiAnswer extends Answer {
  conf_pct: number;
}

export interface TokenLogprob { token: string; logprob: number }

/** raw ของแทร็ก B: ข้อความเต็ม · logprobs ของ token ที่ประกอบเป็นค่า gross · completion_tokens */
export interface AiRaw {
  text: string;
  logprobs: TokenLogprob[];
  completion_tokens: number | null;
}

export type ResizeFn = (img: Uint8Array, longSide: number) => Promise<{ bytes: Uint8Array; mime: string } | null>;

export interface PredictInput {
  filename: string;
  /** ไบต์ของภาพ · โหมดข้อความใช้ข้อความ UTF-8 แทน */
  body: Uint8Array | string;
  attempt: number;
  timeoutMs?: number;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  imageSize?: number;
  systemPrompt?: string;
  /** ตัวย่อภาพ (ใช้ใน test) · ไม่ระบุ = sharp ถ้ามี ไม่มีก็ส่งภาพเดิม */
  resize?: ResizeFn;
}

export interface PredictResult {
  /** HTTP 200 และแปลงคำตอบได้ */
  ok: boolean;
  /** null เมื่อเชื่อมต่อไม่ได้หรือ timeout */
  httpStatus: number | null;
  /** ค่า header ตามที่ได้รับ ไม่สร้างเอง · null เมื่อไม่มี */
  requestId: string | null;
  upstream: string | null;
  raw: unknown;
  answer: AiAnswer | null;
  error: string | null;
  ms: number;
}

/**
 * แยก X-Upstream ที่มีหลายที่อยู่ (NGINX ย้าย upstream) เช่น "10.0.0.2:8101, 10.0.0.3:8201"
 * หรือ "a:1 : b:2" (internal redirect) · ตัวสุดท้ายคือตัวที่ตอบ ตัวก่อนหน้าถือว่าล้มเหลว (DESIGN §5)
 */
export function splitUpstreams(v: string | null | undefined): { responded: string | null; failed: string[] } {
  const parts = (v ?? "")
    .split(/\s*,\s*|\s+:\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return { responded: null, failed: [] };
  return { responded: parts[parts.length - 1], failed: parts.slice(0, -1) };
}

// ───────────────────────── ตำแหน่งค่าใน JSON ─────────────────────────

export interface ValueSpan {
  /** ช่วงตัวอักษรของค่าทั้งก้อน (รวมเครื่องหมายคำพูด) [start, end) */
  start: number;
  end: number;
  isString: boolean;
}

const WS = new Set([" ", "\t", "\n", "\r"]);

function skipWs(s: string, i: number): number {
  while (i < s.length && WS.has(s[i])) i++;
  return i;
}

/** s[i] = '"' → ตำแหน่งหลังเครื่องหมายคำพูดปิด */
function skipString(s: string, i: number): number {
  i++;
  while (i < s.length) {
    const c = s[i];
    if (c === "\\") i += 2;
    else if (c === '"') return i + 1;
    else i++;
  }
  throw new Error("unterminated string");
}

function skipValue(s: string, i: number): number {
  const c = s[i];
  if (c === '"') return skipString(s, i);
  if (c === "{" || c === "[") {
    let depth = 0;
    while (i < s.length) {
      const d = s[i];
      if (d === '"') { i = skipString(s, i); continue; }
      if (d === "{" || d === "[") depth++;
      else if (d === "}" || d === "]") { depth--; if (depth === 0) return i + 1; }
      i++;
    }
    throw new Error("unterminated container");
  }
  while (i < s.length && !WS.has(s[i]) && s[i] !== "," && s[i] !== "}" && s[i] !== "]") i++;
  return i;
}

/**
 * ตำแหน่งค่าของแต่ละ key ระดับบนสุดของ object ที่เริ่มที่ s[from] = '{'
 * เรียกหลัง JSON.parse ผ่านแล้วเท่านั้น · key ซ้ำใช้ตัวหลัง (ตรงกับ JSON.parse)
 */
export function topLevelSpans(s: string, from = 0): Map<string, ValueSpan> {
  const out = new Map<string, ValueSpan>();
  let i = skipWs(s, from);
  if (s[i] !== "{") throw new Error("not an object");
  i++;
  for (;;) {
    i = skipWs(s, i);
    if (s[i] === "}") return out;
    const ks = i;
    i = skipString(s, i);
    const key = JSON.parse(s.slice(ks, i)) as string;
    i = skipWs(s, i);
    if (s[i] !== ":") throw new Error("expected ':'");
    i = skipWs(s, i + 1);
    const vs = i;
    i = skipValue(s, i);
    out.set(key, { start: vs, end: i, isString: s[vs] === '"' });
    i = skipWs(s, i);
    if (s[i] === ",") { i++; continue; }
    if (s[i] === "}") return out;
    throw new Error("expected ',' or '}'");
  }
}

/**
 * ช่วงตัวอักษรที่ "ประกอบเป็นค่า": ข้อความไม่ว่างใช้ตัวอักษรภายในเครื่องหมายคำพูด
 * ข้อความว่าง · null · ตัวเลข ใช้ทั้ง literal (เช่น `null` · `""` · `10700`)
 */
export function valueCharRange(span: ValueSpan): [number, number] {
  if (span.isString && span.end - span.start > 2) return [span.start + 1, span.end - 1];
  return [span.start, span.end];
}

// ───────────────────────── conf_pct ─────────────────────────

interface RawToken { token?: unknown; logprob?: unknown; bytes?: unknown }

function overlapping<T>(items: { t: T; s: number; e: number }[], s: number, e: number): T[] {
  // token ที่มีตัวอักษรอยู่ในช่วงค่าแม้บางส่วน (token คร่อมขอบ) นับรวมทั้ง token
  return items.filter((x) => x.e > x.s && x.s < e && x.e > s).map((x) => x.t);
}

/**
 * เลือก token ที่ประกอบเป็นค่าของช่องหลักในข้อความ `text` (ค่าอยู่ที่ช่วง [s, e) ของ text)
 * 1) ต่อข้อความของ token แล้วตรงกับ text → ใช้ตำแหน่งตัวอักษร
 * 2) ต่อ `bytes` ของ token แล้วตรงกับ UTF-8 ของ text → ใช้ตำแหน่งไบต์ (token ที่ตัดกลางตัวอักษรหลายไบต์)
 * 3) ไม่ตรง (เช่น mock ส่งมาเฉพาะ token ของค่า) → หาข้อความของค่าในข้อความที่ต่อแล้ว
 */
export function selectValueTokens(text: string, s: number, e: number, tokens: RawToken[]): TokenLogprob[] {
  const toks = tokens.filter((t) => t && typeof t.token === "string") as { token: string; logprob?: unknown; bytes?: unknown }[];
  const asOut = (t: { token: string; logprob?: unknown }): TokenLogprob => ({ token: t.token, logprob: t.logprob as number });
  let pos = 0;
  const chars = toks.map((t) => { const x = { t, s: pos, e: pos + t.token.length }; pos = x.e; return x; });
  const joined = toks.map((t) => t.token).join("");
  if (joined === text) return overlapping(chars, s, e).map(asOut);

  if (toks.length > 0 && toks.every((t) => Array.isArray(t.bytes))) {
    let bp = 0;
    const byteItems = toks.map((t) => { const n = (t.bytes as unknown[]).length; const x = { t, s: bp, e: bp + n }; bp += n; return x; });
    const all = Uint8Array.from(toks.flatMap((t) => t.bytes as number[]));
    const want = Buffer.from(text, "utf8");
    if (all.length === want.length && Buffer.compare(Buffer.from(all), want) === 0) {
      const bs = Buffer.byteLength(text.slice(0, s), "utf8");
      const be = Buffer.byteLength(text.slice(0, e), "utf8");
      return overlapping(byteItems, bs, be).map(asOut);
    }
  }

  const needle = text.slice(s, e);
  if (needle.length === 0) return [];
  const at = joined.lastIndexOf(needle);
  if (at < 0) return [];
  return overlapping(chars, at, at + needle.length).map(asOut);
}

/** conf_pct = ⌊exp(Σ logprob) × 100⌋ จำนวนเต็ม 0–100 · ไม่มี token หรือ logprob ไม่ใช่ตัวเลข → 0 */
export function confPctFrom(tokens: TokenLogprob[]): number {
  if (tokens.length === 0) return 0;
  let sum = 0;
  for (const t of tokens) {
    if (typeof t.logprob !== "number" || Number.isNaN(t.logprob)) return 0;
    sum += t.logprob;
  }
  const pct = Math.floor(Math.exp(sum) * 100 + 1e-9); // กัน exp(ln 0.9)×100 = 89.999…
  return Math.min(100, Math.max(0, pct));
}

// ───────────────────────── แปลงคำตอบ ─────────────────────────

/** ตัดช่องว่างหัวท้าย และรั้ว ```json … ``` 1 ชั้น · คืนตำแหน่งเริ่มของ JSON ใน content */
function jsonRegion(content: string): { start: number; end: number } {
  let start = skipWs(content, 0);
  let end = content.length;
  while (end > start && WS.has(content[end - 1])) end--;
  const fence = /^```[a-zA-Z]*[ \t]*\r?\n/.exec(content.slice(start, end));
  if (fence && content.slice(start, end).endsWith("```")) {
    start = skipWs(content, start + fence[0].length);
    end -= 3;
    while (end > start && WS.has(content[end - 1])) end--;
  }
  return { start, end };
}

function centsOf(raw: Record<string, unknown>, k: "net" | "vat" | "gross"): number | null {
  if (k in raw) return parseMoneyCents(raw[k]);
  // รูปแบบ mock (B02): ยอดเป็นเซนต์อยู่แล้วในช่อง *_c
  const c = raw[`${k}_c`];
  return typeof c === "number" && Number.isSafeInteger(c) ? c : null;
}

export interface ParsedCompletion { answer: AiAnswer; raw: AiRaw }

/**
 * แปลง body ของ /v1/chat/completions (HTTP 200) → answer 7 ช่อง + conf_pct และ raw
 * โยน Error เมื่อรูปแบบผิดหรือ JSON ใน content แปลงไม่ได้ (Dispatcher นับไม่สำเร็จ 1 ครั้งตาม G5)
 */
export function parseCompletion(body: unknown): ParsedCompletion {
  const choice = (body as { choices?: unknown[] } | null)?.choices?.[0] as
    | { message?: { content?: unknown }; logprobs?: { content?: unknown } | null }
    | undefined;
  if (!choice) throw new Error("no choices[0]");
  const content = choice.message?.content;
  if (typeof content !== "string") throw new Error("message.content is not a string");
  const usage = (body as { usage?: { completion_tokens?: unknown } }).usage;
  const ct = usage?.completion_tokens;
  const completion_tokens = typeof ct === "number" ? ct : null;

  const { start, end } = jsonRegion(content);
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.slice(start, end));
  } catch (e) {
    throw new Error(`content is not JSON: ${(e as Error).message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("content JSON is not an object");
  const obj = parsed as Record<string, unknown>;

  const spans = topLevelSpans(content, start);
  const span = spans.get(PRIMARY_FIELD) ?? spans.get(`${PRIMARY_FIELD}_c`);
  const lpContent = choice.logprobs?.content;
  const rawTokens = Array.isArray(lpContent) ? (lpContent as RawToken[]) : [];
  const valueTokens = span ? selectValueTokens(content, ...valueCharRange(span), rawTokens) : [];

  const answer: AiAnswer = {
    invoice_no: cleanText(obj.invoice_no),
    invoice_date: cleanText(obj.invoice_date),
    seller: cleanText(obj.seller),
    client: cleanText(obj.client),
    net_c: centsOf(obj, "net"),
    vat_c: centsOf(obj, "vat"),
    gross_c: centsOf(obj, "gross"),
    conf_pct: confPctFrom(valueTokens),
  };
  return { answer, raw: { text: content, logprobs: valueTokens, completion_tokens } };
}

// ───────────────────────── ย่อภาพ ─────────────────────────

let sharpLoader: Promise<any> | null = null;
function loadSharp(): Promise<any> {
  if (!sharpLoader) {
    const name = "sharp"; // ตัวแปร กัน bundler บังคับให้มี dependency
    sharpLoader = import(/* webpackIgnore: true */ name).then((m) => m.default ?? m, () => null);
  }
  return sharpLoader;
}

/** ย่อด้านยาวเหลือ longSide (ไม่ขยาย) แล้วเข้ารหัสเป็น JPEG · ไม่มี sharp หรือถอดรหัสไม่ได้ → null */
export const sharpResize: ResizeFn = async (img, longSide) => {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const bytes: Buffer = await sharp(img)
      .rotate()
      .resize({ width: longSide, height: longSide, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();
    return { bytes: new Uint8Array(bytes), mime: "image/jpeg" };
  } catch {
    return null; // ไฟล์เสีย: ส่งภาพเดิม ให้ตัวประมวลผลล้มเหลวตาม BR-G5
  }
};

function originalMime(filename: string): string {
  return /\.png$/i.test(filename) ? "image/png" : "image/jpeg";
}

export function imageSizeFromEnv(): number {
  const n = Number.parseInt(process.env.IMAGE_SIZE ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_IMAGE_SIZE;
}

let cachedPrompt: string | null = null;
/** system prompt ชุดเดียวกับตอนเทรน: ไฟล์ AI_PROMPT_FILE (results/train/prompt.md) · ไม่มีใช้ค่าตั้งต้น */
export function systemPrompt(): string {
  if (cachedPrompt !== null) return cachedPrompt;
  const file = process.env.AI_PROMPT_FILE;
  let p = DEFAULT_SYSTEM_PROMPT;
  if (file) {
    try { const t = readFileSync(file, "utf8").trim(); if (t) p = t; } catch { /* ใช้ค่าตั้งต้น */ }
  }
  cachedPrompt = p;
  return p;
}

/** สร้าง body ของคำขอตาม DESIGN §5 */
export async function buildRequestBody(inp: PredictInput): Promise<Record<string, unknown>> {
  let userContent: unknown[];
  if (typeof inp.body === "string") {
    userContent = [{ type: "text", text: inp.body }];
  } else {
    const size = inp.imageSize ?? imageSizeFromEnv();
    const r = await (inp.resize ?? sharpResize)(inp.body, size);
    const bytes = r ? r.bytes : inp.body;
    const mime = r ? r.mime : originalMime(inp.filename);
    const url = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
    userContent = [{ type: "image_url", image_url: { url } }];
  }
  return {
    model: inp.model ?? process.env.AI_MODEL ?? "trained",
    temperature: 0,
    max_tokens: MAX_TOKENS,
    logprobs: true,
    top_logprobs: 1,
    stream: false,
    messages: [
      { role: "system", content: inp.systemPrompt ?? systemPrompt() },
      { role: "user", content: userContent },
    ],
  };
}

// ───────────────────────── ส่งคำขอ ─────────────────────────

/** ส่ง 1 ครั้ง · ไม่ลองซ้ำเอง (การลองซ้ำเป็นหน้าที่ของ Dispatcher ตาม G5) */
export async function predict(inp: PredictInput): Promise<PredictResult> {
  const t0 = Date.now();
  const baseUrl = (inp.baseUrl ?? process.env.AI_BASE_URL ?? "http://nginx:8080").replace(/\/+$/, "");
  const apiKey = inp.apiKey ?? process.env.AI_API_KEY ?? "";
  const res: PredictResult = {
    ok: false, httpStatus: null, requestId: null, upstream: null,
    raw: null, answer: null, error: null, ms: 0,
  };
  let payload: string;
  try {
    payload = JSON.stringify(await buildRequestBody(inp));
  } catch (e) {
    res.error = `build request: ${(e as Error).message}`;
    res.ms = Date.now() - t0;
    return res;
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), inp.timeoutMs ?? AI_TIMEOUT_MS);
  try {
    const r = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Item-Name": encodeURIComponent(inp.filename),
        "X-Attempt": String(inp.attempt),
      },
      body: payload,
      signal: ctl.signal,
    });
    res.httpStatus = r.status;
    res.requestId = r.headers.get("x-request-id");
    res.upstream = r.headers.get("x-upstream");
    const text = await r.text(); // อยู่ใต้ timeout เดียวกัน
    if (r.status !== 200) {
      res.error = `HTTP ${r.status}`;
      try { res.raw = JSON.parse(text); } catch { res.raw = text.slice(0, 500); }
      return res;
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      res.raw = text.slice(0, 500);
      res.error = "bad body: response is not JSON";
      return res;
    }
    try {
      const p = parseCompletion(body);
      res.raw = p.raw;
      res.answer = p.answer;
      res.ok = true;
    } catch (e) {
      const content = (body as any)?.choices?.[0]?.message?.content;
      res.raw = { text: typeof content === "string" ? content : null, logprobs: [], completion_tokens: (body as any)?.usage?.completion_tokens ?? null };
      res.error = `bad body: ${(e as Error).message}`;
    }
    return res;
  } catch (e) {
    res.error = ctl.signal.aborted ? "timeout" : `connect: ${(e as Error).message}`;
    return res;
  } finally {
    clearTimeout(timer);
    res.ms = Date.now() - t0;
  }
}
