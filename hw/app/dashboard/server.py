#!/usr/bin/env python3
"""InvoiceFlow · B12 Live Training Dashboard — หน้าเดียว 1280x720 4 ช่อง ตามโจทย์ ขั้นที่ 4

ใช้ stdlib อย่างเดียว:  python3 dashboard/server.py [--port 3440]
env: DASH_RESULTS (ค่าเริ่มต้น ../results = hw/results · มี train/ อยู่ข้างใน) · DASH_PHASE_FILE (~/hw/PHASE)
     STUDENT_TAG (ค่าเริ่มต้น hw-31b-e0ucnl) · NONCE (ค่าเริ่มต้น e0ucnl7yn7wj ตามที่ train.py ใช้ seed)
     DASH_EVIDENCE (~/evidence) · DASH_NVSMI_CMD (เช่น "ssh -p PORT root@HOST nvidia-smi ...")
     DASH_VAST_IMG (ภาพ Vast.ai ล่าสุดที่ timelapse.mjs เขียน)
ตัวชี้วัดหลักของโจทย์ InvoiceFlow คือ acc_all (%) จาก val-log.csv คอลัมน์ val_metric
ไม่มีค่า key ในไฟล์นี้
"""
import argparse, csv, json, os, subprocess, threading, time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent            # hw/app/dashboard
APP = HERE.parent                                  # hw/app
TAG = os.environ.get("STUDENT_TAG", "hw-31b-e0ucnl")
NONCE = os.environ.get("NONCE", "e0ucnl7yn7wj")
RESULTS = Path(os.environ.get("DASH_RESULTS", APP.parent / "results")).expanduser()
PHASE_FILE = Path(os.environ.get("DASH_PHASE_FILE", "~/hw/PHASE")).expanduser()
EVIDENCE = Path(os.environ.get("DASH_EVIDENCE", "~/evidence")).expanduser()
VAST_IMG = Path(os.environ.get("DASH_VAST_IMG", HERE / "vast/latest.jpg"))
NVSMI = os.environ.get("DASH_NVSMI_CMD",
    "nvidia-smi --query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits")

_nv = {"t": 0.0, "data": {"gpus": [], "error": "ยังไม่ได้อ่าน"}}
_lock = threading.Lock()


def nvidia_smi():
    with _lock:
        if time.time() - _nv["t"] < 4:
            return _nv["data"]
        try:
            out = subprocess.run(NVSMI, shell=True, capture_output=True, text=True, timeout=4)
            gpus = []
            for line in out.stdout.strip().splitlines():
                p = [x.strip() for x in line.split(",")]
                if len(p) >= 6:
                    gpus.append({"index": p[0], "name": p[1], "util": float(p[2]), "mem_used": float(p[3]),
                                 "mem_total": float(p[4]), "temp": p[5]})
            data = {"gpus": gpus, "error": None if gpus else (out.stderr.strip()[:120] or "nvidia-smi ไม่มีข้อมูล")}
        except Exception as e:  # noqa
            data = {"gpus": [], "error": str(e)[:120]}
        _nv.update(t=time.time(), data=data)
        return data


def read_csv(name):
    p = RESULTS / name
    if not p.exists():
        p = RESULTS / "train" / name
    try:
        with open(p, newline="") as f:
            return list(csv.DictReader(f))
    except Exception:
        return []


def num(x):
    """คืนค่าเป็น float หรือ None (ช่องว่าง/ค่าเสีย เช่น val_metric ที่ --no-val-gen ทิ้งไว้ว่าง)"""
    try:
        v = float(x)
        return v if v == v else None  # กัน NaN
    except (TypeError, ValueError):
        return None


def read_jsonl(rel):
    p = RESULTS / rel
    rows = []
    try:
        with open(p) as f:
            for line in f:
                try:
                    rows.append(json.loads(line))
                except Exception:
                    pass
    except Exception:
        pass
    return rows


def eval_summary():
    res = {}
    total = 0
    for name in ("baseline", "trained"):
        fn = "quality/baseline_predictions.jsonl" if name == "baseline" else "quality/predictions.jsonl"
        rows = read_jsonl(fn)
        ups = {}
        err = 0
        for r in rows:
            ups[r.get("x_upstream") or "-"] = ups.get(r.get("x_upstream") or "-", 0) + 1
            if r.get("error") or r.get("status") != 200:
                err += 1
        res[name] = {"done": len(rows), "errors": err, "upstreams": ups}
    try:
        with open(RESULTS / "quality/manifest.csv") as f:
            total = max(0, sum(1 for _ in f) - 1)
    except Exception:
        total = int(os.environ.get("DASH_EVAL_TOTAL", "26"))
    res["total"] = total
    return res


def commit_sha():
    f = os.environ.get("DASH_SHA_FILE")   # local mirror: line 1 = phase, line 2 = sha of ~/evidence on the machine
    if f:
        try:
            lines = Path(f).read_text().split()
            return lines[1] if len(lines) > 1 else "-"
        except Exception:
            return "-"
    try:
        return subprocess.run(["git", "-C", str(EVIDENCE), "rev-parse", "--short", "HEAD"],
                              capture_output=True, text=True, timeout=2).stdout.strip() or "-"
    except Exception:
        return "-"


def state():
    tr = [r for r in read_csv("train-log.csv") if num(r.get("train_loss")) is not None and num(r.get("step")) is not None]
    va = [r for r in read_csv("val-log.csv") if num(r.get("step")) is not None]
    step = max(1, len(tr) // 600)  # ลดจุดกราฟ
    train = [[int(float(r["step"])), float(r["train_loss"])] for r in tr[::step]]
    if tr and (not train or train[-1][0] != int(float(tr[-1]["step"]))):
        train.append([int(float(tr[-1]["step"])), float(tr[-1]["train_loss"])])
    # [step, val_loss, acc_all (%), epoch] · ค่าที่ไม่มีเป็น null
    val = [[int(float(r["step"])), num(r.get("val_loss")), num(r.get("val_metric")),
            int(float(r["epoch"])) if num(r.get("epoch")) is not None else None] for r in va]
    try:
        phase = PHASE_FILE.read_text().strip() or "-"
    except Exception:
        phase = "-"
    last = None
    if tr:
        l = tr[-1]
        last = {"step": int(float(l["step"])), "epoch": l.get("epoch", "-"), "train_loss": float(l["train_loss"])}
    last_val = None
    vals_with_acc = [v for v in val if v[2] is not None]
    if vals_with_acc:
        v = vals_with_acc[-1]
        last_val = {"step": v[0], "epoch": v[3], "val_loss": v[1], "acc_all": v[2]}
    return {"tag": TAG, "nonce": NONCE, "phase": phase, "sha": commit_sha(),
            "utc": datetime.now(timezone.utc).strftime("%H:%M:%S"),
            "nvidia": nvidia_smi(), "train": train, "val": val,
            "last": last, "last_val": last_val, "eval": eval_summary(),
            "vast_age": (time.time() - VAST_IMG.stat().st_mtime) if VAST_IMG.exists() else None}


PAGE = r"""<!doctype html><html lang="th"><meta charset="utf-8"><title>Live Training Dashboard · InvoiceFlow</title>
<style>
*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;background:#0d1117;color:#e6edf3;font:14px/1.4 system-ui,sans-serif;overflow:hidden}
header{height:40px;display:flex;justify-content:space-between;align-items:center;padding:0 16px;background:#161b22;border-bottom:1px solid #30363d}
header b{font-size:16px}header span{margin-left:16px;color:#8b949e}header span em{color:#e6edf3;font-style:normal;font-family:monospace}
#grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:8px;padding:8px;height:680px}
.cell{background:#161b22;border:1px solid #30363d;border-radius:6px;padding:8px 12px;overflow:hidden;position:relative}
h2{margin:0 0 6px;font-size:13px;color:#8b949e;font-weight:600}
#vast img{width:100%;height:calc(100% - 24px);object-fit:contain;object-position:top left;background:#000}
.bar{height:14px;background:#30363d;border-radius:3px;overflow:hidden;margin:2px 0 8px}.bar i{display:block;height:100%;background:#58a6ff}
.mem i{background:#a371f7}.row{display:flex;justify-content:space-between;font-family:monospace}
svg{width:100%;height:calc(100% - 50px)}.mut{color:#8b949e}.err{color:#f85149}
</style>
<header><div><b>Live Training Dashboard · InvoiceFlow</b><span>tag <em id="tag"></em></span><span>nonce <em id="nonce"></em></span><span>commit <em id="sha"></em></span><span>phase <em id="phase"></em></span></div>
<div>UTC <em id="clock" style="font-family:monospace;font-style:normal;font-size:18px"></em></div></header>
<div id="grid">
<div class="cell" id="vast" data-testid="dash-vast"><h2>1 · Vast.ai Instances</h2><img id="vimg" alt="vast"><div id="vmsg" class="mut"></div></div>
<div class="cell" id="nv" data-testid="dash-nvidia"><h2>2 · nvidia-smi</h2><div id="nvb"></div></div>
<div class="cell" id="loss" data-testid="dash-loss"><h2>3 · train loss · val loss · val acc_all (%)</h2><svg id="chart" viewBox="0 0 560 270" preserveAspectRatio="none"></svg><div id="lastrow" class="row"></div></div>
<div class="cell" id="ev" data-testid="dash-eval"><h2>4 · Eval progress</h2><div id="evb"></div></div>
</div>
<script>
const $=id=>document.getElementById(id);
const f4=x=>(x===null||x===undefined)?'—':(+x).toFixed(4);
function poly(pts,c,sx,sy){return pts.length?`<polyline fill="none" stroke="${c}" stroke-width="1.6" points="${pts.map(p=>sx(p[0]).toFixed(1)+','+sy(p[1]).toFixed(1)).join(' ')}"/>`:''}
function chart(s){
 const T=s.train,V=s.val.filter(v=>v[1]!==null).map(v=>[v[0],v[1]]),A=s.val.filter(v=>v[2]!==null).map(v=>[v[0],v[2]]);
 if(!T.length){$('chart').innerHTML='<text x="20" y="40" fill="#8b949e">รอ train-log.csv …</text>';return}
 const xs=T.map(p=>p[0]).concat(V.map(p=>p[0])),xm=Math.max(...xs,1);
 const ys=T.map(p=>p[1]).concat(V.map(p=>p[1])),ym=Math.max(...ys),yn=Math.min(...ys,0);
 const sx=x=>40+x/xm*510,sy=y=>255-(y-yn)/((ym-yn)||1)*235,sa=y=>255-Math.max(0,Math.min(100,y))/100*235;
 let g=`<line x1="40" y1="255" x2="550" y2="255" stroke="#30363d"/><line x1="40" y1="20" x2="40" y2="255" stroke="#30363d"/>
 <text x="2" y="26" fill="#8b949e" font-size="11">${ym.toFixed(2)}</text><text x="2" y="255" fill="#8b949e" font-size="11">${yn.toFixed(2)}</text><text x="500" y="270" fill="#8b949e" font-size="11">step ${xm}</text>`;
 g+=poly(T,'#58a6ff',sx,sy)+poly(V,'#f0883e',sx,sy)+poly(A,'#3fb950',sx,sa);
 g+='<text x="60" y="14" fill="#58a6ff" font-size="11">train loss</text><text x="130" y="14" fill="#f0883e" font-size="11">val loss</text><text x="190" y="14" fill="#3fb950" font-size="11">val acc_all (0-100 %)</text>';
 $('chart').innerHTML=g;
 const l=s.last,v=s.last_val;
 $('lastrow').innerHTML=`<span>step ${l.step} · epoch ${l.epoch} · loss ${f4(l.train_loss)}</span><span>${v?`val_loss ${f4(v.val_loss)} · acc_all ${(+v.acc_all).toFixed(1)}%`:'acc_all —'}</span>`;
}
function nv(s){
 const n=s.nvidia;if(!n.gpus.length){$('nvb').innerHTML=`<div class="err">${n.error||''}</div>`;return}
 $('nvb').innerHTML=n.gpus.map(g=>`<div class="row"><b>GPU ${g.index} · ${g.name}</b><span>${g.temp}°C</span></div>
 <div class="row"><span>util ${g.util}%</span></div><div class="bar"><i style="width:${g.util}%"></i></div>
 <div class="row"><span>mem ${g.mem_used} / ${g.mem_total} MiB</span></div><div class="bar mem"><i style="width:${g.mem_used/g.mem_total*100}%"></i></div>`).join('');
}
function ev(s){
 const e=s.eval,t=e.total||1;
 $('evb').innerHTML=['baseline','trained'].map(k=>{const x=e[k];return `<div class="row"><b>${k}</b><span>${x.done} / ${e.total} · errors <span class="${x.errors?'err':''}">${x.errors}</span></span></div>
 <div class="bar"><i style="width:${Math.min(100,x.done/t*100)}%"></i></div>
 <div class="mut">upstream: ${Object.entries(x.upstreams).map(([a,b])=>a+'='+b).join(' · ')||'—'}</div><br>`}).join('');
}
async function tick(){
 try{const s=await (await fetch('/api/state',{cache:'no-store'})).json();
 $('tag').textContent=s.tag;$('nonce').textContent=s.nonce;$('sha').textContent=s.sha;$('phase').textContent=s.phase;$('clock').textContent=s.utc;
 chart(s);nv(s);ev(s);
 if(s.vast_age===null){$('vimg').style.display='none';$('vmsg').textContent='ยังไม่มีภาพ Vast.ai (รัน timelapse.mjs)'}
 else{$('vimg').style.display='';$('vimg').src='/vast.jpg?'+Math.floor(Date.now()/3000);$('vmsg').textContent=''}
 }catch(e){}
}
setInterval(tick,2000);tick();
setInterval(()=>{const d=new Date();$('clock').textContent=d.toISOString().slice(11,19)},250);
</script></html>"""


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, ctype, body):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/", "/index.html"):
            self.send(200, "text/html; charset=utf-8", PAGE.encode())
        elif path == "/api/state":
            try:
                body = json.dumps(state(), ensure_ascii=False).encode()
                self.send(200, "application/json", body)
            except Exception as e:  # noqa
                self.send(500, "application/json", json.dumps({"error": str(e)[:200]}).encode())
        elif path == "/vast.jpg" and VAST_IMG.exists():
            self.send(200, "image/jpeg", VAST_IMG.read_bytes())
        else:
            self.send(404, "text/plain", b"not found")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("DASH_PORT", "3440")))
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args()
    print(f"dashboard http://{a.host}:{a.port}/  results={RESULTS}", flush=True)
    ThreadingHTTPServer((a.host, a.port), H).serve_forever()


if __name__ == "__main__":
    main()
