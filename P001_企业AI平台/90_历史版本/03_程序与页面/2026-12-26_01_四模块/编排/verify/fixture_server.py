#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""02-编排 · 产销演示 v1.0 · 本地夹具服务（仅验证用，不是正式演示服务）

- 只服务 02-编排/site/flow 的静态文件与本地上演夹具（夹具/state_promo.json、state_trial.json）
- 同源契约与 00_共同实施令 一致：GET /demo/v1/state、POST /demo/v1/action
- 默认端口 18790，不占用 186xx / 184xx / 1886x 等任何既有或被 01 预留的端口
- 仅用于 Playwright 实测与手工预览；正式环境下 /demo/v1/* 由 01 统一演示服务提供
"""
import argparse
import json
import mimetypes
import threading
import time
from copy import deepcopy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
MODULE = HERE.parent
FLOW_DIR = MODULE / "site" / "flow"
FIX_DIR = MODULE / "夹具"


class Store:
    def __init__(self):
        self.lock = threading.Lock()
        self.states = {}
        self.current = "promo"
        self.actions = []
        self.reset()

    def reset(self):
        for scn in ("promo", "trial"):
            p = FIX_DIR / f"state_{scn}.json"
            self.states[scn] = json.loads(p.read_text(encoding="utf-8"))
        self.current = "promo"
        self.actions = []

    def state(self):
        with self.lock:
            return deepcopy(self.states[self.current])

    def switch(self, scenario, extra=None):
        with self.lock:
            if scenario not in self.states:
                return False, f"unknown scenario {scenario}"
            self.current = scenario
            st = self.states[scenario]
            st["revision"] += 1
            self.actions.append({"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "action": "switch_scenario", "scenario": scenario, "revision": st["revision"], "extra": extra or {}})
            return True, deepcopy(st)

    def status(self):
        with self.lock:
            return {
                "scenario": self.current,
                "revision": self.states[self.current]["revision"],
                "actions_count": len(self.actions),
                "action_log": deepcopy(self.actions),
                "fixtures": sorted(p.name for p in FIX_DIR.glob("state_*.json")),
            }


STORE = Store()


class Handler(BaseHTTPRequestHandler):
    server_version = "FlowFixture/1.0"

    def log_message(self, fmt, *args):  # 安静日志，测试脚本自行收集
        pass

    def _send(self, code, body: bytes, ctype="application/json; charset=utf-8", extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def _file(self, path: Path):
        if not path.is_file():
            self._json({"ok": False, "error": f"not found: {path.name}"}, 404)
            return
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        if path.suffix == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif path.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif path.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        self._send(200, path.read_bytes(), ctype)

    def do_GET(self):
        u = urlparse(self.path)
        p = u.path
        if p == "/" or p == "/flow" or p == "/flow/":
            self._send(302, b"", "text/plain", {"Location": "/flow/app.html"})
            return
        if p == "/demo/v1/state":
            st = STORE.state()
            if not st:
                self._json({"ok": False, "error": "state unavailable"}, 503)
                return
            self._json(st)
            return
        if p == "/__fixture/status":
            self._json(STORE.status())
            return
        if p.startswith("/flow/"):
            name = p[len("/flow/"):]
            if name in ("app.html", "app.js", "demo.js", "demo.css"):
                self._file(FLOW_DIR / name)
                return
            self._json({"ok": False, "error": f"fixture serves only app.html/app.js/demo.js/demo.css (got {name})"}, 404)
            return
        if p == "/favicon.ico":
            self._send(204, b"", "image/x-icon")
            return
        self._json({"ok": False, "error": "not found"}, 404)

    def do_POST(self):
        u = urlparse(self.path)
        p = u.path
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            body = {}
        if p == "/demo/v1/action":
            action = body.get("action")
            payload = body.get("payload") or {}
            if action == "switch_scenario":
                ok, res = STORE.switch(payload.get("scenario"), {"from": payload.get("from")})
                if not ok:
                    self._json({"ok": False, "error": res}, 400)
                else:
                    self._json({"ok": True, "data": res})
                return
            self._json({"ok": False, "error": f"fixture only supports switch_scenario (got {action})"}, 400)
            return
        if p == "/__fixture/reset":
            STORE.reset()
            self._json({"ok": True, "status": STORE.status()})
            return
        self._json({"ok": False, "error": "not found"}, 404)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=18790)
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args()
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"fixture server: http://{args.host}:{args.port}/flow/app.html (fixtures: {FIX_DIR})", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()