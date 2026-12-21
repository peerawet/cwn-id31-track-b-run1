#!/usr/bin/env python3
"""InvoiceFlow eval (track B, problem 3): hidden set + validation, predictions.jsonl, metrics (acc_all).

Protocol (README "การวัดคุณภาพบนชุดวัดผลลับ"): every item goes to http://127.0.0.1:8080 (through NGINX), in ORDER,
1 request per item, 4 requests in flight at once, no retry, nothing dropped (failure -> error + answer=null).
The API key is read from env AI_API_KEY only (never written anywhere). Stdlib only (Pillow optional, for resizing).

  run_eval.py hidden --model baseline|trained --nonce N --tag T --manifest manifest.csv --images hidden_eval/
                     [--out results/quality/predictions.jsonl] [--base-url http://127.0.0.1:8080]
  run_eval.py val    --model baseline|trained --nonce N --tag T --split split.json --images val_images/
                     [--out results/train/val_predictions.jsonl]      (truth taken from split.json / --truth)
  run_eval.py check  --pred FILE [--manifest manifest.csv] [--tag T] [--model M]   schema + completeness + answer == f(raw)
  run_eval.py metrics --pred FILE [--truth FILE] [--json OUT]                       acc_* from a predictions file
                                                                                     (truth = embedded `truth` or --truth)
Metrics (problem 3 section 6): acc_invoice_no / acc_invoice_date / acc_gross / acc_all, 1 decimal, M = #items.
Defaults (image_size 1280, max_tokens 256, temperature 0) follow B07; the same values must be used for both rounds.
"""
import argparse
import base64
import csv
import hashlib
import http.client
import io
import json
import math
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit

IMAGE_SIZE = 1280          # B07: long side, same for train / eval / serving
MAX_TOKENS = 256
CONCURRENCY = 4
TIMEOUT_S = 60.0
FIELDS_TEXT = ("invoice_no", "invoice_date", "seller", "client")
ANSWER_KEYS = ("invoice_no", "invoice_date", "seller", "client", "net_c", "vat_c", "gross_c", "conf_pct")
DEFAULT_PROMPT = "results/train/prompt.md"


# ------------------------------------------------------------------ conversion (mirror of web/lib/money.ts + rules.ts)
def clean_text(v):
    if not isinstance(v, str):
        return None
    t = v.strip()
    return t or None


def parse_money_cents(v):
    """strip `$` and every whitespace -> ',' becomes '.' -> x100, round half up on the 3rd decimal; else None."""
    if not isinstance(v, str):
        return None
    s = re.sub(r"\s", "", v.replace("$", "")).replace(",", ".")
    m = re.fullmatch(r"(-?)(\d+)(?:\.(\d*))?", s)
    if not m:
        return None
    frac = (m.group(3) or "").ljust(3, "0")
    cents = int(m.group(2)) * 100 + int(frac[:2])
    if frac[2] >= "5":
        cents += 1
    return -cents if m.group(1) == "-" else cents


def _int_or_none(v):
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def normalize_raw(obj):
    """parsed model JSON -> answer fields (without conf_pct). Mock servers answering in *_c form are accepted."""
    if not isinstance(obj, dict):
        return None
    if any(k in obj for k in ("net", "vat", "gross")) or not any(k in obj for k in ("net_c", "vat_c", "gross_c")):
        money = [parse_money_cents(obj.get(k)) for k in ("net", "vat", "gross")]
    else:
        money = [_int_or_none(obj.get(k)) for k in ("net_c", "vat_c", "gross_c")]
    a = {f: clean_text(obj.get(f)) for f in FIELDS_TEXT}
    a["net_c"], a["vat_c"], a["gross_c"] = money
    return a


def gross_span(text):
    """char span of the value of "gross" in the model text (inside the quotes; or the literal null / number)."""
    m = re.search(r'"gross(?:_c)?"\s*:\s*(?:"((?:[^"\\]|\\.)*)"|(null|-?\d+(?:\.\d+)?))', text)
    if not m:
        return None
    g = 1 if m.group(1) is not None else 2
    return m.start(g), m.end(g), m.group(g)


def gross_logprobs(text, tokens):
    """tokens = [{"token","logprob"}...] of the whole completion -> the tokens that make up the gross value.
    Primary: concatenate tokens and map the value's char span. Fallback (concat != text): contiguous token run
    whose concatenation equals the value."""
    sp = gross_span(text)
    if not sp or not tokens:
        return []
    s, e, val = sp
    pos, out = 0, []
    cat = "".join(t.get("token", "") for t in tokens)
    o = cat.find(text)                       # vLLM appends special tokens such as <|im_end|> after the text
    if o >= 0 or cat.strip() == text.strip():
        off = -o if o >= 0 else text.find(cat.strip())
        for t in tokens:
            tk = t.get("token", "")
            a, b = pos + off, pos + off + len(tk)
            pos += len(tk)
            if tk and a < e and b > s:
                out.append({"token": tk, "logprob": t["logprob"]})
        if out:
            return out
    n = len(tokens)
    for i in range(n):
        acc = ""
        for j in range(i, n):
            acc += tokens[j].get("token", "")
            if acc.strip() == val:
                return [{"token": x.get("token", ""), "logprob": x["logprob"]} for x in tokens[i:j + 1]]
            if len(acc.strip()) > len(val):
                break
    return []


def conf_pct_of(logprobs):
    """floor(exp(sum logprob) * 100), integer 0..100. No tokens -> 0."""
    if not logprobs:
        return 0
    return max(0, min(100, math.floor(math.exp(sum(x["logprob"] for x in logprobs)) * 100)))


def answer_from_raw(raw):
    """THE function that derives `answer` from `raw` (used when writing and when re-checking). None = unparsable."""
    text = raw.get("text") if isinstance(raw, dict) else None
    if not isinstance(text, str):
        return None
    body = text.strip()     # strict: the prompt asks for one JSON object only; ```json fences = not JSON (problem 3 §4)
    try:
        obj = json.loads(body)
    except ValueError:
        return None
    a = normalize_raw(obj)
    if a is None:
        return None
    a["conf_pct"] = conf_pct_of(raw.get("logprobs") or [])
    return {k: a[k] for k in ANSWER_KEYS}


def truth_from_ground_truth(gt):
    """Dataset ground_truth (JSON string or dict) -> answer-shaped truth."""
    if isinstance(gt, str):
        gt = json.loads(gt)
    p = gt.get("gt_parse", gt)
    h, s = p.get("header", {}), p.get("summary", {})
    t = {f: clean_text(h.get(f)) for f in FIELDS_TEXT}
    t["net_c"] = parse_money_cents(s.get("total_net_worth"))
    t["vat_c"] = parse_money_cents(s.get("total_vat"))
    t["gross_c"] = parse_money_cents(s.get("total_gross_worth"))
    t["conf_pct"] = 100
    return t


# ------------------------------------------------------------------ metrics
def metrics(preds, truth_of=None):
    """preds: list of prediction records. truth from rec["truth"] or truth_of[id]. answer None = wrong on every field."""
    M = len(preds)
    c = {"invoice_no": 0, "invoice_date": 0, "gross": 0, "all": 0}
    for r in preds:
        t = r.get("truth") if truth_of is None else truth_of[r["id"]]
        a = r.get("answer")
        if a is None or t is None:
            continue
        ok_no = a.get("invoice_no") == t.get("invoice_no")
        ok_dt = a.get("invoice_date") == t.get("invoice_date")
        ok_gr = a.get("gross_c") == t.get("gross_c")
        c["invoice_no"] += ok_no
        c["invoice_date"] += ok_dt
        c["gross"] += ok_gr
        c["all"] += ok_no and ok_dt and ok_gr

    def pct(n):
        # integer arithmetic, half up at 1 decimal (no float rounding surprises)
        return 0.0 if M == 0 else ((n * 1000 * 2 + M) // (2 * M)) / 10.0

    return {"M": M, "errors": sum(1 for r in preds if r.get("answer") is None),
            "acc_invoice_no": pct(c["invoice_no"]), "acc_invoice_date": pct(c["invoice_date"]),
            "acc_gross": pct(c["gross"]), "acc_all": pct(c["all"])}


# ------------------------------------------------------------------ helpers
def iso(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % int((ts % 1) * 1000)


def make_order(nonce, ids):
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode()).hexdigest())


def find_image(d, i):
    for ext in ("", ".jpg", ".jpeg", ".png", ".JPG", ".JPEG", ".PNG"):
        p = os.path.join(d, i + ext)
        if os.path.isfile(p):
            return p
    raise FileNotFoundError(f"no image for id {i} in {d}")


def load_image_b64(path, size):
    """long side <= size (keeps aspect). Without Pillow the file is sent as is (then `size` is not applied)."""
    data = open(path, "rb").read()
    mime = "image/png" if path.lower().endswith(".png") else "image/jpeg"
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(data))
        if max(im.size) > size:
            k = size / max(im.size)
            im = im.convert("RGB").resize((max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k))), Image.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=92)
            data, mime = buf.getvalue(), "image/jpeg"
    except ImportError:
        pass
    return mime, base64.b64encode(data).decode()


def read_ids_manifest(path):
    with open(path, newline="", encoding="utf-8") as f:
        return [r["id"] for r in csv.DictReader(f)]


def read_split(path, truth_path=None):
    """-> (ids, truth{id}). `validation` entries: id string, or object {id, [ground_truth|truth]}."""
    d = json.load(open(path, encoding="utf-8"))
    ent = (d.get("validation") or d.get("val")) if isinstance(d, dict) else d   # train.py prepare writes "val"
    ids, truth = [], {}
    for e in ent:
        i = e if isinstance(e, str) else str(e["id"])
        ids.append(i)
        if isinstance(e, dict):
            if "truth" in e:
                truth[i] = e["truth"]
            elif "ground_truth" in e:
                truth[i] = truth_from_ground_truth(e["ground_truth"])
    if truth_path:
        for line in open(truth_path, encoding="utf-8"):
            if line.strip():
                o = json.loads(line)
                if "truth" in o:
                    truth[str(o["id"])] = o["truth"]
                elif "target" in o:                     # data/val.jsonl written by train.py prepare
                    tg = o["target"]
                    t = {f: clean_text(tg.get(f)) for f in FIELDS_TEXT}
                    t.update(net_c=parse_money_cents(tg.get("net")), vat_c=parse_money_cents(tg.get("vat")),
                             gross_c=parse_money_cents(tg.get("gross")), conf_pct=100)
                    truth[str(o["id"])] = t
                else:
                    truth[str(o["id"])] = truth_from_ground_truth(o.get("ground_truth", o))
    missing = [i for i in ids if i not in truth]
    if missing:
        sys.exit(f"no truth for {len(missing)} validation ids (e.g. {missing[0]}); give ground_truth in split.json or --truth")
    return ids, truth


# ------------------------------------------------------------------ one request
def request_item(cfg, item_id):
    path = find_image(cfg["images"], item_id)
    rec = {"tag": cfg["tag"], "id": item_id, "model": cfg["model"], "request_id": None, "x_upstream": None,
           "t_send": None, "t_recv": None, "status": 0, "raw": {"text": None, "logprobs": [], "completion_tokens": 0},
           "answer": None, "error": None}
    t0 = time.time()
    rec["t_send"] = iso(t0)
    conn = None
    try:
        mime, b64 = load_image_b64(path, cfg["image_size"])
        t0 = time.time()
        rec["t_send"] = iso(t0)
        body = json.dumps({
            "model": cfg["model"], "temperature": 0, "max_tokens": MAX_TOKENS, "logprobs": True, "top_logprobs": 1,
            "stream": False,
            "messages": [{"role": "system", "content": cfg["prompt"]},
                         {"role": "user", "content": [{"type": "image_url",
                                                       "image_url": {"url": f"data:{mime};base64,{b64}"}}]}]})
        conn = http.client.HTTPConnection(cfg["host"], cfg["port"], timeout=TIMEOUT_S)
        conn.request("POST", "/v1/chat/completions", body=body.encode(), headers={
            "Authorization": "Bearer " + cfg["key"], "Content-Type": "application/json",
            "X-Item-Name": quote(os.path.basename(path)), "X-Attempt": "1"})
        resp = conn.getresponse()
        data = resp.read()
        rec["t_recv"] = iso(time.time())
        rec["status"] = resp.status
        rec["request_id"] = resp.getheader("X-Request-Id")
        up = resp.getheader("X-Upstream")
        rec["x_upstream"] = up.split(",")[-1].strip() if up else None   # last address answered
        if resp.status != 200:
            rec["error"] = f"HTTP {resp.status}"
            return rec
        j = json.loads(data)
        ch = j["choices"][0]
        text = ch["message"]["content"]
        toks = [{"token": x["token"], "logprob": x["logprob"]}
                for x in ((ch.get("logprobs") or {}).get("content") or [])]
        rec["raw"] = {"text": text, "logprobs": gross_logprobs(text, toks),
                      "completion_tokens": (j.get("usage") or {}).get("completion_tokens", 0)}
        rec["answer"] = answer_from_raw(rec["raw"])
        if rec["answer"] is None:
            rec["error"] = "unparsable model answer"
    except Exception as e:  # timeout / connect / bad JSON: counted wrong, never retried
        rec["t_recv"] = rec["t_recv"] or iso(time.time())
        rec["error"] = f"{type(e).__name__}: {e}"[:300]
    finally:
        if conn:
            conn.close()
    return rec


def run_round(cfg, ids, out, truth=None):
    """4 in flight, submitted in the given (ORDER) sequence; lines written in that same sequence. No retry."""
    if os.path.exists(out):
        sys.exit(f"{out} exists: refusing to overwrite / resend (each item is sent once). Move it away first.")
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    done, lock = [0], threading.Lock()

    def job(i):
        r = request_item(cfg, i)
        if truth is not None:
            r["truth"] = truth[i]
        with lock:
            done[0] += 1
            print(f"[{done[0]}/{len(ids)}] {i} status={r['status']} {r['error'] or 'ok'}", file=sys.stderr)
        return r

    recs = []
    with ThreadPoolExecutor(max_workers=CONCURRENCY) as ex, open(out, "w", encoding="utf-8") as f:
        for r in ex.map(job, ids):      # map submits all in order, yields in order
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
            f.flush()
            recs.append(r)
    return recs


def build_cfg(a):
    key = os.environ.get("AI_API_KEY", "")
    if not key:
        sys.exit("AI_API_KEY is not set (env only; never put the key in a file)")
    u = urlsplit(a.base_url)
    if u.hostname not in ("127.0.0.1", "localhost"):
        sys.exit("base-url must be the local NGINX (127.0.0.1)")
    prompt = open(a.prompt, encoding="utf-8").read().strip()
    return {"host": u.hostname, "port": u.port or 80, "key": key, "tag": a.tag, "model": a.model,
            "images": a.images, "prompt": prompt, "image_size": a.image_size}


# ------------------------------------------------------------------ commands
def cmd_hidden(a):
    ids = read_ids_manifest(a.manifest)
    if len(set(ids)) != len(ids):
        sys.exit("manifest has duplicate ids")
    order = make_order(a.nonce, ids)
    cfg = build_cfg(a)
    out = a.out or f"results/quality/{'baseline_predictions' if a.model == 'baseline' else 'predictions'}.jsonl"
    recs = run_round(cfg, order, out)
    errs = sum(1 for r in recs if r["answer"] is None)
    print(f"wrote {out}: {len(recs)} lines, {errs} error(s). Score is computed by hw_checker on the secret truth.")
    return _check(out, a.manifest, a.tag, a.model)


def cmd_val(a):
    ids, truth = read_split(a.split, a.truth)
    order = make_order(a.nonce, ids)
    cfg = build_cfg(a)
    out = a.out or "results/train/val_predictions.jsonl"
    keep = [r for r in load_preds(out) if r.get("model") != a.model] if os.path.exists(out) else []
    recs = run_round(cfg, order, out + f".{a.model}.part", truth)
    with open(out, "w", encoding="utf-8") as f:          # baseline + trained rows share one file
        for r in keep + recs:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    os.remove(out + f".{a.model}.part")
    m = metrics(recs)
    print(json.dumps({"model": a.model, **m}))
    if a.json:
        json.dump({"model": a.model, **m}, open(a.json, "w"), indent=1)
    return 0


def load_preds(path):
    return [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]


def _check(pred, manifest=None, tag=None, model=None):
    recs = load_preds(pred)
    bad = []
    seen = set()
    need = {"tag", "id", "model", "request_id", "x_upstream", "t_send", "t_recv", "status", "raw", "answer", "error"}
    ts = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
    for n, r in enumerate(recs, 1):
        miss = need - set(r)
        if miss:
            bad.append(f"line {n}: missing {sorted(miss)}")
            continue
        if (r["model"], r["id"]) in seen:
            bad.append(f"line {n}: duplicate id {r['id']}")
        seen.add((r["model"], r["id"]))
        if r["model"] not in ("baseline", "trained") or (model and r["model"] != model):
            bad.append(f"line {n}: bad model {r['model']!r}")
        if tag and r["tag"] != tag:
            bad.append(f"line {n}: tag {r['tag']!r} != {tag!r}")
        if not (ts.match(r["t_send"] or "") and ts.match(r["t_recv"] or "")):
            bad.append(f"line {n}: bad timestamp")
        if not isinstance(r["status"], int):
            bad.append(f"line {n}: status not int")
        if r["status"] == 200 and not re.fullmatch(r"[0-9a-f]{32}", r["request_id"] or ""):
            bad.append(f"line {n}: request_id not 32 hex")
        if r["answer"] is None:
            if not r["error"]:
                bad.append(f"line {n}: answer null without error")
        else:
            if set(r["answer"]) != set(ANSWER_KEYS):
                bad.append(f"line {n}: answer keys differ from schema")
            if r["error"] is not None:
                bad.append(f"line {n}: answer set but error present")
            if answer_from_raw(r["raw"]) != r["answer"]:
                bad.append(f"line {n}: answer != recomputed from raw")
            if not r["raw"].get("logprobs"):
                bad.append(f"line {n}: no logprobs")
    if manifest:
        ids = set(read_ids_manifest(manifest))
        if {i for _, i in seen} != ids:
            bad.append(f"ids differ from manifest: missing {len(ids - {i for _, i in seen})}, extra {len({i for _, i in seen} - ids)}")
    for b in bad[:30]:
        print("FAIL", b)
    print(f"check {pred}: {len(recs)} lines, {'OK' if not bad else str(len(bad)) + ' problem(s)'}")
    return 1 if bad else 0


def cmd_check(a):
    return _check(a.pred, a.manifest, a.tag, a.model)


def cmd_metrics(a):
    recs = load_preds(a.pred)
    truth = None
    if a.truth:
        truth = {}
        for l in open(a.truth, encoding="utf-8"):
            if l.strip():
                o = json.loads(l)
                truth[str(o["id"])] = o["truth"] if "truth" in o else truth_from_ground_truth(o["ground_truth"])
    elif any("truth" not in r for r in recs):
        sys.exit("predictions have no embedded truth; pass --truth (the hidden set has no public truth)")
    m = metrics(recs, truth)
    print(json.dumps(m))
    if a.json:
        json.dump(m, open(a.json, "w"), indent=1)
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(q):
        q.add_argument("--model", required=True, choices=["baseline", "trained"])
        q.add_argument("--nonce", required=True)
        q.add_argument("--tag", required=True)
        q.add_argument("--images", required=True)
        q.add_argument("--out")
        q.add_argument("--base-url", default="http://127.0.0.1:8080")
        q.add_argument("--prompt", default=DEFAULT_PROMPT)
        q.add_argument("--image-size", type=int, default=IMAGE_SIZE)

    q = sub.add_parser("hidden")
    common(q)
    q.add_argument("--manifest", required=True)
    q.set_defaults(fn=cmd_hidden)
    q = sub.add_parser("val")
    common(q)
    q.add_argument("--split", required=True)
    q.add_argument("--truth")
    q.add_argument("--json")
    q.set_defaults(fn=cmd_val)
    q = sub.add_parser("check")
    q.add_argument("--pred", required=True)
    q.add_argument("--manifest")
    q.add_argument("--tag")
    q.add_argument("--model")
    q.set_defaults(fn=cmd_check)
    q = sub.add_parser("metrics")
    q.add_argument("--pred", required=True)
    q.add_argument("--truth")
    q.add_argument("--json")
    q.set_defaults(fn=cmd_metrics)
    a = p.parse_args()
    sys.exit(a.fn(a))


if __name__ == "__main__":
    main()
