// กติกา R1–R4 · G3 · G7 · G8 — ฟังก์ชันล้วน ไม่อ่านฐานข้อมูลหรือเวลา
import { cleanText, parseMoneyCents } from "./money.ts";

export type Status = "OK" | "WARN" | "ALERT" | "INVALID" | "ERROR";
export interface Answer {
  invoice_no: string | null; invoice_date: string | null;
  seller: string | null; client: string | null;
  net_c: number | null; vat_c: number | null; gross_c: number | null;
}
export interface Limits {
  mismatchMax: number;      // R1: D > ค่านี้ → ALERT
  highGrossMin: number;     // R2: gross_c ≥ ค่านี้ → WARN
  highGrossInclusive: boolean;
  missingWarn: number;      // R3: M = ค่านี้ → WARN · M > ค่านี้ → ALERT
  maxAttempts: number;      // G5
  urgentMaxFiles: number;   // G3
}

export const DEFAULT_LIMITS: Limits = {
  mismatchMax: 1, highGrossMin: 1_000_000, highGrossInclusive: true,
  missingWarn: 1, maxAttempts: 3, urgentMaxFiles: 5,
};

/** จุดเดียวที่อ่าน BUG_MODE */
export function limits(bugMode: string | undefined = process.env.BUG_MODE): Limits {
  if (bugMode === "1") {
    return { ...DEFAULT_LIMITS, mismatchMax: 2, highGrossInclusive: false, maxAttempts: 2 };
  }
  return { ...DEFAULT_LIMITS };
}

const FIELDS = ["invoice_no", "invoice_date", "seller", "client"] as const;

/** โหมดจำลอง: n<net>_v<vat>_g<gross>_m<M>[ข้อความต่อท้าย] · g0 = null · ไม่ตรงรูปแบบใช้ n10000_v700_g10700_m0 */
export function toAnswer(name: string): Answer {
  const base = name.split(/[\\/]/).pop() ?? name;
  const m = /^n(\d+)_v(\d+)_g(\d+)_m(\d+)(?!\d)/i.exec(base);
  const [n, v, g, k] = m ? [+m[1], +m[2], +m[3], +m[4]] : [10000, 700, 10700, 0];
  const a: Answer = {
    invoice_no: "MOCK", invoice_date: "MOCK", seller: "MOCK", client: "MOCK",
    net_c: n, vat_c: v, gross_c: g === 0 ? null : g,
  };
  FIELDS.forEach((f, i) => { if (i < k) a[f] = null; });
  return a;
}

/** คำตอบดิบของโมเดล (JSON) → Answer */
export function normalizeAnswer(raw: Record<string, unknown>): Answer {
  return {
    invoice_no: cleanText(raw.invoice_no), invoice_date: cleanText(raw.invoice_date),
    seller: cleanText(raw.seller), client: cleanText(raw.client),
    net_c: parseMoneyCents(raw.net), vat_c: parseMoneyCents(raw.vat), gross_c: parseMoneyCents(raw.gross),
  };
}

export function missingCount(a: Answer): number {
  return FIELDS.filter((f) => a[f] === null).length;
}

/** ตรวจตามลำดับ INVALID → ALERT → WARN → OK */
export function decide(a: Answer, l: Limits = limits()): Status {
  if (a.gross_c === null || a.gross_c <= 0) return "INVALID"; // R4
  const mCount = missingCount(a);
  if (a.net_c !== null && a.vat_c !== null &&
      Math.abs(a.net_c + a.vat_c - a.gross_c) > l.mismatchMax) return "ALERT"; // R1
  if (mCount > l.missingWarn) return "ALERT"; // R3
  if (a.gross_c > l.highGrossMin || (l.highGrossInclusive && a.gross_c === l.highGrossMin)) return "WARN"; // R2
  if (mCount === l.missingWarn) return "WARN"; // R3
  return "OK";
}

/** G3: ชุดด่วนเกินเพดาน → ปฏิเสธทั้งชุด */
export function urgentBatchAllowed(n: number, l: Limits = limits()): boolean {
  return n <= l.urgentMaxFiles;
}

/** G8: เหตุผล ≥ 10 code point หลังตัดช่องว่างหัวท้าย */
export function reasonValid(reason: string): boolean {
  return Array.from((reason ?? "").trim()).length >= 10;
}
