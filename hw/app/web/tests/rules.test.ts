import { test } from "node:test";
import assert from "node:assert/strict";
import { toAnswer, decide, limits, normalizeAnswer, urgentBatchAllowed, reasonValid } from "../lib/rules.ts";
import { parseMoneyCents, cleanText } from "../lib/money.ts";

const st = (f: string, bug = "0") => decide(toAnswer(f), limits(bug));

const CASES: [string, string][] = [
  ["n10000_v700_g10700_m0","OK"],["n10000_v700_g10701_m0","OK"],["n10000_v700_g10702_m0","ALERT"],
  ["n10000_v700_g10699_m0","OK"],["n10000_v700_g10698_m0","ALERT"],
  ["n934579_v65420_g999999_m0","OK"],["n934579_v65421_g1000000_m0","WARN"],["n934579_v65422_g1000001_m0","WARN"],
  ["n10000_v700_g10700_m1","WARN"],["n10000_v700_g10700_m2","ALERT"],["n10000_v700_g10700_m3","ALERT"],
  ["n0_v0_g0_m0","INVALID"],["n1_v0_g1_m0","OK"],["n2_v0_g2_m0","OK"],
  ["n934579_v65421_g1000000_m2","ALERT"],["n10000_v700_g0_m2","INVALID"],
  ["n934579_v65421_g1000002_m0","ALERT"],["n10000_v700_g10702_m1","ALERT"],
  ["scan","OK"],["n10000_v700_g10700_m0_a","OK"],["n10000_v700_g10700_m1_a","WARN"],
];
for (const [n, s] of CASES) test(`${n}.jpg → ${s}`, () => assert.equal(st(n + ".jpg"), s));

test("gross_c = -1 → INVALID", () => {
  const a = { ...toAnswer("n1_v0_g1_m0.jpg"), gross_c: -1 };
  assert.equal(decide(a, limits("0")), "INVALID");
});
test("null ยอดใด ๆ ข้าม R1", () => {
  const a = { ...toAnswer("n1_v0_g5_m0.jpg"), net_c: null };
  assert.equal(decide(a, limits("0")), "OK");
});
test("limits ค่าตั้งต้น", () => {
  assert.deepEqual(limits(undefined), limits("0"));
  assert.equal(limits("0").maxAttempts, 3);
});
test("G3 ด่วน 4·5·6", () => {
  assert.deepEqual([4,5,6].map(n => urgentBatchAllowed(n, limits("0"))), [true,true,false]);
});
test("G8", () => {
  assert.deepEqual(["ตรวจซ้ำแล","ตรวจซ้ำแล้","ตรวจซ้ำแล้ว","  ตรวจซ้ำแล  "].map(reasonValid), [false,true,true,false]);
});

test("แปลงยอดเงินตามโจทย์", () => {
  assert.equal(parseMoneyCents("$ 8 250,00"), 825000);
  assert.equal(parseMoneyCents("$ 575,67"), 57567);
  assert.equal(parseMoneyCents("$ 8 825,67"), 882567);
  assert.equal(parseMoneyCents("$8250.5"), 825050);
  assert.equal(parseMoneyCents("0,005"), 1);
  assert.equal(parseMoneyCents("0,004"), 0);
  assert.equal(parseMoneyCents("1.005"), 101);
  assert.equal(parseMoneyCents("10"), 1000);
  assert.equal(parseMoneyCents(""), null);
  assert.equal(parseMoneyCents("abc"), null);
  assert.equal(parseMoneyCents("1.234,56"), null);
  assert.equal(parseMoneyCents(null), null);
});
test("normalizeAnswer ตามตัวอย่าง DESIGN", () => {
  const a = normalizeAnswer({ invoice_no: " 40378170 ", invoice_date: "10/15/2012", seller: "A", client: "  ",
    net: "$ 8 250,00", vat: "$ 575,67", gross: "$ 8 825,67" });
  assert.equal(a.invoice_no, "40378170");
  assert.equal(a.client, null);
  assert.deepEqual([a.net_c, a.vat_c, a.gross_c], [825000, 57567, 882567]);
  assert.equal(decide(a, limits("0")), "WARN");
  assert.equal(cleanText("  "), null);
});

// G9 · วันของรายการตาม Asia/Bangkok (เพิ่มในระยะ D: TC-G9-5)
import { bangkokDay, bangkokDayRange } from "../lib/report.ts";
test("G9 ขอบวัน Asia/Bangkok", () => {
  assert.equal(bangkokDay("2026-12-20T16:59:59Z"), "2026-12-20");
  assert.equal(bangkokDay("2026-12-20T17:00:00Z"), "2026-12-21");
  const r = bangkokDayRange("2026-12-21");
  assert.equal(r.start.toISOString(), "2026-12-20T17:00:00.000Z");
});
