// GET /api/results                      รายการตามสิทธิ์ (G12) · answer ครบ 7 ช่อง
// GET /api/results?view=report&date=YYYY-MM-DD[&format=csv]   รายงานรายวัน (ผู้ตรวจทานเท่านั้น · G9 G10 G11)
// CSV columns: date,unit,total,ok,warn,alert,invalid,error,ok_rate
import { errorResponse, requireRole } from "../../../lib/auth";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";

const CSV_COLUMNS = ["date", "unit", "total", "ok", "warn", "alert", "invalid", "error", "ok_rate"] as const;
const UNITS = ["U1", "U2"];
const RED_BELOW_TENTHS = 800; // G10: อัตราปกติหลังปัด < 80.0 → แดง

interface Counts { ok: number; warn: number; alert: number }
function okRateTenths(c: Counts): number | null {
  const den = c.ok + c.warn + c.alert;
  return den === 0 ? null : Math.floor((2000 * c.ok + den) / (2 * den));
}
const okRateText = (c: Counts) => { const t = okRateTenths(c); return t === null ? "NA" : (t / 10).toFixed(1); };
const alertAttr = (c: Counts): "red" | "none" => { const t = okRateTenths(c); return t !== null && t < RED_BELOW_TENTHS ? "red" : "none"; };

function bangkokDay(d: Date): string { return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10); }
function validDay(d: string): boolean {
  const t = Date.parse(d + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}
const money = (c: number | null | undefined) => (c === null || c === undefined ? null : (c / 100).toFixed(2));

/** answer ภายในเก็บยอดเป็นสตางค์ (net_c ฯลฯ) · ส่งออกเป็น 7 ช่องตาม DESIGN */
function sevenFields(a: any) {
  if (!a) return null;
  return {
    invoice_no: a.invoice_no ?? null, invoice_date: a.invoice_date ?? null,
    seller: a.seller ?? null, client: a.client ?? null,
    net: money(a.net_c), vat: money(a.vat_c), gross: money(a.gross_c),
  };
}

async function report(date: string) {
  const start = new Date(Date.parse(date + "T00:00:00Z") - 7 * 3600 * 1000);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  const r = await query<{ unit: string; st: string; n: string }>(
    `SELECT b.unit, CASE WHEN i.state = 'ERROR' THEN 'ERROR' ELSE i.final_status END AS st, count(*) AS n
       FROM items i JOIN batches b ON b.id = i.batch_id
      WHERE b.created_at >= $1 AND b.created_at < $2
        AND (i.state = 'ERROR' OR (i.state = 'DONE' AND i.final_status IS NOT NULL))
      GROUP BY 1, 2`, [start, end]);
  const units = [...new Set([...UNITS, ...r.rows.map((x) => x.unit)])].sort();
  return units.map((unit) => {
    const c = { ok: 0, warn: 0, alert: 0, invalid: 0, error: 0 };
    for (const x of r.rows) if (x.unit === unit) c[x.st.toLowerCase() as keyof typeof c] += Number(x.n);
    return { date, unit, total: c.ok + c.warn + c.alert + c.invalid + c.error, ...c, ok_rate: okRateText(c), alert_attr: alertAttr(c) };
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("view") === "report" || url.searchParams.get("format") === "csv") {
      await requireRole("reviewer");
      const date = url.searchParams.get("date") || bangkokDay(new Date());
      if (!validDay(date)) return Response.json({ error: "bad date" }, { status: 400 });
      const rows = await report(date);
      if (url.searchParams.get("format") === "csv") {
        const lines = [CSV_COLUMNS.join(","), ...rows.map((r) => CSV_COLUMNS.map((k) => r[k]).join(","))];
        return new Response(lines.join("\n") + "\n", {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="report-${date}.csv"`,
            "Cache-Control": "no-store",
          },
        });
      }
      return Response.json({ date, rows }, { headers: { "Cache-Control": "no-store" } });
    }

    const user = await requireRole("staff", "reviewer");
    const params: unknown[] = [];
    let where = "";
    if (user.role !== "reviewer") { params.push(user.unit); where = "WHERE b.unit = $1"; }
    const r = await query<any>(
      `SELECT i.id, i.filename, b.unit, b.urgent, i.state, i.original_status, i.final_status, i.seq,
              i.attempts, i.answer, i.upstream, i.request_id, b.created_at
         FROM items i JOIN batches b ON b.id = i.batch_id ${where}
        ORDER BY i.id DESC`, params);
    const items = r.rows.map((x: any) => ({
      id: x.id, item: x.filename, unit: x.unit, urgent: x.urgent, state: x.state,
      status: x.state === "DONE" ? x.final_status : x.state === "ERROR" ? "ERROR" : null,
      original_status: x.original_status, seq: x.seq, attempts: x.attempts,
      upstream: x.upstream, request_id: x.request_id, created_at: x.created_at,
      answer: sevenFields(x.answer),
    }));
    return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
