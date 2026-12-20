// แปลงยอดเงินเป็นจำนวนเต็มหน่วยเซนต์ (ไม่ใช้ float) · DESIGN §5 ขั้นตอนที่ 2

/** ข้อความ → null เมื่อว่าง (หลังตัดช่องว่างหัวท้าย) */
export function cleanText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

/**
 * ตัด `$` และช่องว่างทุกตัว → `,` เป็นจุด → คูณ 100 ปัดเป็นจำนวนเต็ม (half up) ด้วยเลขทศนิยมแบบสตริง
 * แปลงไม่ได้ → null
 */
export function parseMoneyCents(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\$/g, "").replace(/\s/g, "").replace(/,/g, ".");
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const frac = (m[3] ?? "").padEnd(3, "0");
  let cents = BigInt(m[2]) * 100n + BigInt(frac.slice(0, 2));
  if (frac.charCodeAt(2) >= 53) cents += 1n; // หลักที่ 3 ≥ 5 → ปัดขึ้น
  const n = Number(m[1] === "-" ? -cents : cents);
  return Number.isSafeInteger(n) ? n : null;
}
