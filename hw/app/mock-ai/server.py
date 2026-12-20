#!/usr/bin/env python3
"""OpenAI-compatible mock invoice extractor used by InvoiceFlow."""

import json
import math
import os
import re
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote


PORT = int(os.environ.get("PORT", "8101"))
DELAY_SECONDS = max(0, int(os.environ.get("MOCK_DELAY_MS", "200"))) / 1000
UPSTREAM_NAME = os.environ.get("MOCK_UPSTREAM_NAME", "mock-ai")
NAME_PATTERN = re.compile(r"n(\d+)_v(\d+)_g(\d+|0)_m(\d+)", re.IGNORECASE)


def request_item_name(handler):
    name = handler.headers.get("X-Item-Name", "")
    # Consume the body even when the filename header is present so keep-alive
    # connections remain aligned for large image requests.
    length = int(handler.headers.get("Content-Length", "0") or 0)
    prefix = b""
    while length > 0:
        chunk = handler.rfile.read(min(length, 65536))
        if not chunk:
            break
        if not prefix:
            prefix = chunk[:4096]
        length -= len(chunk)
    if name:
        return unquote(name)
    return prefix.decode("utf-8", "ignore")


def invoice_from_name(name):
    basename = re.split(r"[\\/]", name)[-1]
    match = NAME_PATTERN.search(basename)
    if not match:
        net, vat, gross, missing = 10000, 700, 10700, 0
    else:
        net, vat, gross, missing = map(int, match.groups())
    missing = min(max(missing, 0), 4)
    header_fields = ["MOCK", "MOCK", "MOCK", "MOCK"]
    for index in range(missing):
        header_fields[index] = None
    return {
        "invoice_no": header_fields[0],
        "invoice_date": header_fields[1],
        "seller": header_fields[2],
        "client": header_fields[3],
        "net_c": net,
        "vat_c": vat,
        "gross_c": None if gross == 0 else gross,
        "conf_pct": 90,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "InvoiceFlowMock/1.0"

    def respond(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Request-Id", uuid.uuid4().hex)
        self.send_header("X-Upstream", UPSTREAM_NAME)
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            self.respond(404, {"error": {"message": "not_found", "type": "invalid_request_error"}})
            return

        name = request_item_name(self)
        try:
            attempt = int(self.headers.get("X-Attempt", "1"))
        except ValueError:
            attempt = 1
        if DELAY_SECONDS:
            time.sleep(DELAY_SECONDS)
        lowered = name.lower()
        if "poison" in lowered or ("fail2" in lowered and attempt <= 2):
            self.respond(500, {"error": {"message": "mock_failure", "type": "server_error"}})
            return

        answer = invoice_from_name(name)
        content = json.dumps(answer, separators=(",", ":"))
        gross_token = "null" if answer["gross_c"] is None else str(answer["gross_c"])
        # logprob of ln(0.9) for the token covering gross_c gives floor(90%).
        logprob = math.log(0.9)
        token_info = {
            "token": gross_token,
            "logprob": logprob,
            "bytes": list(gross_token.encode("utf-8")),
            "top_logprobs": [{"token": gross_token, "logprob": logprob, "bytes": list(gross_token.encode("utf-8"))}],
        }
        self.respond(200, {
            "id": "chatcmpl-" + uuid.uuid4().hex,
            "object": "chat.completion",
            "created": int(time.time()),
            "model": "trained",
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": content},
                "finish_reason": "stop",
                "logprobs": {"content": [token_info]},
            }],
            "usage": {"prompt_tokens": 1, "completion_tokens": max(1, len(content.split())), "total_tokens": max(2, len(content.split()) + 1)},
        })

    def log_message(self, fmt, *args):
        return


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
