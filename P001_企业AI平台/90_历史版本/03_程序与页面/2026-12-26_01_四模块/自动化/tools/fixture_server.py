# -*- coding: utf-8 -*-
"""03-自动化 原型测试夹具服务（仅测试期本地使用；不是交付物，集成时由 01 同源服务提供 /demo/v1/state）。

用法：
  python tools/fixture_server.py --port 18614
  GET  /demo/v1/state            -> 当前夹具 JSON（按 fixtures/ 下文件读取，Cache-Control: no-store）
  GET  /__set?fixture=xx.json&mode=ok|500|404|badjson|slow
  GET  /__status                 -> 当前夹具与模式
  GET  /__ping                   -> {"ok": true}
其余路径按 03-自动化/site/auto 静态文件服务（模仿门户以 iframe 载入 site/auto/index.html）。
"""
import argparse
import json
import os
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(HERE)
SITE = os.path.join(BASE, "site", "auto")
FIX = os.path.join(BASE, "fixtures")

STATE = {"fixture": "02_promo_full.json", "mode": "ok"}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def log_message(self, fmt, *args):
        if os.environ.get("FIXLOG"):
            print("[fixture]", fmt % args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/__ping":
            return self._json(200, {"ok": True, "fixture": STATE["fixture"], "mode": STATE["mode"]})
        if u.path == "/__set":
            if "fixture" in q:
                name = q["fixture"][0]
                if "/" in name or "\\" in name or not name.endswith(".json") or not os.path.isfile(os.path.join(FIX, name)):
                    return self._json(400, {"ok": False, "error": "unknown fixture"})
                STATE["fixture"] = name
            if "mode" in q:
                STATE["mode"] = q["mode"][0]
            return self._json(200, {"ok": True, "fixture": STATE["fixture"], "mode": STATE["mode"]})
        if u.path == "/__status":
            return self._json(200, {"fixture": STATE["fixture"], "mode": STATE["mode"]})
        if u.path == "/demo/v1/state":
            mode = STATE["mode"]
            if mode == "500":
                return self._json(500, {"error": "fixture 500"})
            if mode == "404":
                return self._json(404, {"error": "fixture 404"})
            if mode == "badjson":
                data = b"{not json"
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            if mode == "slow":
                time.sleep(9)
            try:
                with open(os.path.join(FIX, STATE["fixture"]), "r", encoding="utf-8") as f:
                    raw = f.read()
            except OSError as e:
                return self._json(500, {"error": str(e)})
            data = raw.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if u.path == "/demo/v1/action":
            # 03 页面只读：任何 POST 才可能走这里；GET 到此说明页面错误调用了 POST 契约
            return self._json(405, {"error": "03 demo page is read-only"})
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        if u.path == "/demo/v1/action":
            STATE["action_calls"] = STATE.get("action_calls", 0) + 1
            return self._json(405, {"error": "03 demo page is read-only; action not accepted here"})
        return self._json(404, {"error": "not found"})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=18614)
    ap.add_argument("--fixture", default="02_promo_full.json")
    ap.add_argument("--mode", default="ok")
    args = ap.parse_args()
    STATE["fixture"] = args.fixture
    STATE["mode"] = args.mode
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print("fixture server on http://127.0.0.1:%d  site=%s  fixture=%s" % (args.port, SITE, STATE["fixture"]), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()