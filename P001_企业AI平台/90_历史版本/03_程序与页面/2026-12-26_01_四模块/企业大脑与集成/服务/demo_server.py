# -*- coding: utf-8 -*-
"""产销演示 v4 主服务（原六端口同源壳架构 + 内部隔离 v1.2 建模后端）。
- 监听 0.0.0.0:18860（壳 + 演示控制台）与 0.0.0.0:18861–18865（brain / policy / flow / auto / ucc 原页面）。
- 内部隔离建模后端仅绑定 127.0.0.1:18869（干净数据目录 隔离数据/brain_clean_v1，不复制旧库）。
- PG 仅策略发布/启用/修订写 enterprise_brain_supply_demo_v1.public.strategy_entries_ztt；其余演示状态本地模拟。
"""
import json
import logging
import mimetypes
import os
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote

SERVICE_DIR = Path(__file__).resolve().parent
WORK_ROOT = SERVICE_DIR.parent
RUN_COPY = WORK_ROOT / "运行副本"
DATA_DIR = WORK_ROOT / "隔离数据"
BRAIN_DATA_DIR = DATA_DIR / "brain_clean_v1"
BRAIN_MODEL_PORT = 18869
BRAIN_MODEL_BASE = f"http://127.0.0.1:{BRAIN_MODEL_PORT}"
BRAIN_SEED_STATE = {"backend_ok": False, "seeded": False, "seed_error": "", "seeded_at": ""}

VENV_PYTHON = r"C:\sjw-agent-studio\企业AI大脑-并行实施\研发库27-20261215-v1\A\.venv\Scripts\python.exe"
V12_SERVICE_DIR = Path(r"C:\sjw-agent-studio\企业AI大脑-项目纪实\2026-12-22_业务建模与知识图谱七菜单_v1.2\服务")
SAP_CATALOG = WORK_ROOT / "种子" / "sap_catalog.json"
PID_MANIFEST = SERVICE_DIR / "demo_pids.json"
LOG_DIR = SERVICE_DIR / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(SERVICE_DIR))
import demo_state as ds  # noqa: E402
import policy_backend as pb  # noqa: E402
import flow_backend as fb  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                    handlers=[logging.FileHandler(LOG_DIR / "demo_server.log", encoding="utf-8")])
LOG = logging.getLogger("supply-demo-v4")

MODULES = {
    18860: {"role": "shell", "dir": RUN_COPY},
    18861: {"role": "brain", "dir": RUN_COPY / "site" / "brain"},
    18862: {"role": "policy", "dir": RUN_COPY / "site" / "policy"},
    18863: {"role": "flow", "dir": RUN_COPY / "site" / "flow"},
    18864: {"role": "auto", "dir": RUN_COPY / "site" / "auto"},
    18865: {"role": "ucc", "dir": RUN_COPY / "site" / "ucc"},
}

HTML_INJECT = b'<link rel="stylesheet" href="/shared.css"><script src="/shared.js"></script>'
CATALOG_CACHE = {"ts": 0.0, "body": b""}

MIME = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8", ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2",
}


def http_json(url, method="GET", body=None, timeout=15):
    data = None
    headers = {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        return r.status, raw


def fetch_catalog9():
    now = time.time()
    if now - CATALOG_CACHE["ts"] < 5 and CATALOG_CACHE["body"]:
        return CATALOG_CACHE["body"]
    try:
        st, raw = http_json(BRAIN_MODEL_BASE + "/catalog9.json", timeout=8)
        if st == 200:
            CATALOG_CACHE["ts"] = now
            CATALOG_CACHE["body"] = raw
            return raw
    except Exception:
        pass
    return CATALOG_CACHE["body"] or b"null"


def inject_html(raw_bytes, is_model_catalog=False):
    txt = raw_bytes.decode("utf-8")
    if is_model_catalog and "/*CATALOG8*/null" in txt:
        cat_raw = fetch_catalog9()
        try:
            cat_obj = json.loads(cat_raw.decode("utf-8"))
            cat_txt = json.dumps(cat_obj, ensure_ascii=True).replace("<", "\\u003c")
        except Exception:
            cat_txt = "null"
        txt = txt.replace("/*CATALOG8*/null", cat_txt, 1)
    b = txt.encode("utf-8")
    idx = b.find(b'<meta charset')
    if idx < 0:
        idx = b.find(b'<meta charset'.lower())
    if idx >= 0:
        end = b.find(b'>', idx)
        if end >= 0:
            return b[:end + 1] + HTML_INJECT + b[end + 1:]
    if b"<head>" in b:
        return b.replace(b"<head>", b"<head>" + HTML_INJECT, 1)
    return HTML_INJECT + b


def proxy_brain(method, path_with_query, body_bytes):
    url = BRAIN_MODEL_BASE + path_with_query
    headers = {"Accept": "application/json"}
    if body_bytes:
        headers["Content-Type"] = "application/json; charset=utf-8"
    # 不传浏览器 Origin，避免 v1.2 同源校验因端口不同拒绝；由本服务统一处理 CORS
    req = urllib.request.Request(url, data=body_bytes if body_bytes else None, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            payload = r.read()
            ctype = r.headers.get("Content-Type", "application/json; charset=utf-8")
            # 仅对返回给浏览器的 GET /api/models 响应补充卡片展示用的绑定指标名称字段 r[6]，
            # 不修改已发布模型版本内容、不写库（v1.2 已发布行 PUT 会拒绝）。
            if method.upper() == "GET" and path_with_query.split("?", 1)[0] == "/api/models":
                try:
                    ms = json.loads(payload.decode("utf-8"))
                    changed = False
                    for row in ((ms.get("state") or {}).get("models") or []):
                        if isinstance(row, list) and len(row) > 15 and not row[6]:
                            binds = (row[15] or {}).get("bindings") or []
                            names = [str(b.get("name") or b.get("title") or "").strip() for b in binds]
                            names = [n for n in names if n]
                            if names:
                                row[6] = "、".join(names)
                                changed = True
                    if changed:
                        payload = json.dumps(ms, ensure_ascii=False).encode("utf-8")
                except Exception:
                    pass
            return r.status, payload, ctype
    except urllib.error.HTTPError as e:
        return e.code, e.read(), "application/json; charset=utf-8"
    except Exception as e:
        return 503, json.dumps({"error": {"code": "MODEL_BACKEND_UNAVAILABLE", "message": f"隔离建模后端暂不可用（未回退示例假数据）：{e}"}}, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8"


def handle_demo_get(path, query):
    u = urlparse(path)
    p = u.path
    qs = parse_qs(query)
    if p in ("/demo/v1/health", "/__demo_health"):
        ok = bool(BRAIN_SEED_STATE["backend_ok"] and BRAIN_SEED_STATE["seeded"])
        return 200, {"ok": ok, "version": "v4", "role": "multi", "brain_backend_ok": BRAIN_SEED_STATE["backend_ok"],
                     "brain_seeded": BRAIN_SEED_STATE["seeded"], "brain_seed_error": BRAIN_SEED_STATE["seed_error"],
                     "ports": list(MODULES.keys())}
    if p == "/demo/v1/bootstrap":
        return 200, ds.bootstrap()
    if p == "/demo/v1/profile-entities":
        kind = (qs.get("kind") or ["sku"])[0]
        if kind not in ("sku", "mat", "sup"):
            return 400, {"ok": False, "error": "kind 只能是 sku/mat/sup"}
        return 200, ds.profile_entities(kind)
    if p == "/demo/v1/pg-status":
        return 200, ds.pg_status()
    if p == "/demo/v1/strategy/pg-lookup":
        return 200, ds.pg_lookup()
    return None


def handle_demo_post(path, body):
    if path == "/demo/v1/state":
        try:
            return 200, ds.apply_action(body or {})
        except Exception as e:
            return 400, {"ok": False, "error": {"message": str(e)}}
    if path == "/demo/v1/strategy/publish":
        try:
            res = ds.publish_strategy_to_pg(body or {})
            return 200, res
        except Exception as e:
            LOG.exception("PG publish failed")
            return 502, {"ok": False, "error": {"message": f"策略库写入或启用失败：{e}"}}
    return None


def safe_resolve(base_dir: Path, rel: str):
    rel = rel.replace("\\", "/").lstrip("/")
    p = (base_dir / rel).resolve()
    base_r = base_dir.resolve()
    if p != base_r and base_r not in p.parents:
        return None
    return p


class DemoHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        LOG.info("%s %s", self.server.server_port, fmt % args)

    def _cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type,Accept,*")

    def _send_bytes(self, status, raw, ctype, cache=False):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        if not cache:
            self.send_header("Cache-Control", "no-store")
        self._cors_headers()
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(raw)
            except Exception:
                pass

    def _send_json(self, status, obj):
        self._send_bytes(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _read_body(self):
        ln = int(self.headers.get("Content-Length") or 0)
        if ln <= 0:
            return b""
        return self.rfile.read(ln)

    def do_GET(self):
        self._dispatch("GET")

    def do_HEAD(self):
        self._dispatch("HEAD")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    def _dispatch(self, method):
        port = self.server.server_port
        role = MODULES[port]["role"]
        mod_dir = MODULES[port]["dir"]
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parsed.query
        raw_body = self._read_body() if method in ("POST", "PUT", "DELETE") else b""

        try:
            # 1) 公共健康、演示状态与策略库接口（各端口同源提供）
            if path.startswith("/demo/v1/") or path == "/__demo_health":
                if method in ("GET", "HEAD"):
                    res = handle_demo_get(path, query)
                else:
                    try:
                        bobj = json.loads(raw_body.decode("utf-8")) if raw_body else {}
                    except Exception:
                        return self._send_json(400, {"ok": False, "error": {"message": "请求体不是合法 JSON"}})
                    res = handle_demo_post(path, bobj)
                if res is not None:
                    return self._send_json(res[0], res[1])
                return self._send_json(404, {"ok": False, "error": {"message": f"未知 demo 接口 {path}"}})

            # 2) 大脑端口：/api/ 与 /catalog9.json 转发到内部 18869 隔离建模后端
            if role == "brain" and (path.startswith("/api/") or path == "/catalog9.json"):
                st, raw, ctype = proxy_brain("GET" if method == "HEAD" else method, parsed.path + (("?" + query) if query else ""), raw_body)
                return self._send_bytes(st, raw, ctype)

            # 3) 策略端口：原 /api/v1 契约接口
            if role == "policy":
                if method in ("GET", "HEAD"):
                    res = pb.handle_policy_get(path, query)
                else:
                    try:
                        bobj = json.loads(raw_body.decode("utf-8")) if raw_body else {}
                    except Exception:
                        bobj = {}
                    res = pb.handle_policy_post(path, bobj)
                if res is not None:
                    return self._send_json(res[0], res[1])
                if path.startswith("/api/"):
                    LOG.info("policy unhandled api %s %s", method, path)
                    return self._send_json(404, {"error": {"code": "NOT_IMPLEMENTED", "message": f"演示环境未启用该接口：{path}"}})

            # 4) 编排端口：原流程 API
            if role == "flow":
                if method in ("GET", "HEAD"):
                    res = fb.handle_flow_get(path, query)
                else:
                    try:
                        bobj = json.loads(raw_body.decode("utf-8")) if raw_body else {}
                    except Exception:
                        bobj = {}
                    res = fb.handle_flow_post(path, bobj)
                    if res is None and path.startswith("/api/"):
                        # 画布保存草稿/布局等写操作回显成功（本地模拟状态不丢原交互反馈）
                        return self._send_json(200, {"ok": True, "saved": True, "message": "已在演示内存中保存"})
                if res is not None:
                    return self._send_json(res[0], res[1])
                if path.startswith("/api/"):
                    LOG.info("flow unhandled api %s %s", method, path)
                    return self._send_json(404, {"error": f"未启用接口 {path}"})

            # 5) 自动化任务端口：兼容原“真实只读回查”模式的同源模拟 jobs 查询（正常模式走前端本地原型）
            if role == "auto" and (path == "/api/health" or path == "/api/jobs" or path.startswith("/api/operation/")):
                if method in ("GET", "HEAD"):
                    res = fb.auto_real_api(path)
                    if res is not None:
                        return self._send_json(res[0], res[1])

            # 6) 能力中心端口：本地模拟桥接健康响应（点击“连接真实追溯”时如实提示未连接外部桥接，不向 18832/18486 发请求）
            if role == "ucc" and path.startswith("/bridge"):
                return self._send_json(200, {"status": "offline_demo", "mode": "standalone_demo", "bridge": "disabled_in_demo",
                                             "note": "演示环境未连接外部桥接服务，请使用上方页面内模拟调用记录（本机模拟，非外部回执）"})

            # 7) 共享静态资源（/shared.css、/shared.js）在各模块端口根路径提供
            if path in ("/shared.css", "/shared.js"):
                f = RUN_COPY / path.lstrip("/")
                if f.exists():
                    return self._send_bytes(200, f.read_bytes(), MIME[f.suffix])
            if path == "/favicon.ico":
                self.send_response(204)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return

            # 8) 静态页面与资源（严格限制在各模块目录内，不透传原 18448/18561 代理）
            rel = path.lstrip("/")
            if role == "shell":
                if rel in ("", "index.html"):
                    rel = "index.html"
                elif rel in ("console", "console.html"):
                    rel = "console.html"
                else:
                    return self._send_json(404, {"ok": False, "error": "not found"})
            elif role == "brain":
                if rel == "":
                    rel = "数据接入.html"
            elif role == "policy":
                if rel == "":
                    rel = "策略共建页.html"
            elif role == "flow":
                if rel in ("", "app"):
                    rel = "app.html"
                if rel.startswith("web/"):
                    rel = rel[4:]
            elif role in ("auto", "ucc"):
                if rel == "":
                    rel = "index.html"

            fp = safe_resolve(mod_dir, rel)
            if fp is None or not fp.is_file():
                LOG.info("static 404 role=%s path=%s", role, path)
                return self._send_json(404, {"error": f"静态文件不存在：{path}"})
            ext = fp.suffix.lower()
            ctype = MIME.get(ext, mimetypes.guess_type(str(fp))[0] or "application/octet-stream")
            raw = fp.read_bytes()
            if ext == ".html":
                raw = inject_html(raw, is_model_catalog=(role == "brain" and fp.name == "模型目录.html"))
            return self._send_bytes(200, raw, ctype)
        except Exception as e:
            LOG.exception("dispatch error %s %s", method, self.path)
            return self._send_json(500, {"error": f"服务内部异常：{e}"})


class ReusableThreadingServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def is_port_listening(port, host="127.0.0.1"):
    s = socket.socket()
    s.settimeout(1)
    try:
        s.connect((host, port))
        return True
    except Exception:
        return False
    finally:
        s.close()


CHILD_PROC = None
STOP_FLAG = threading.Event()


def start_brain_backend():
    global CHILD_PROC
    BRAIN_DATA_DIR.mkdir(parents=True, exist_ok=True)
    log_f = open(LOG_DIR / "brain_backend_stdout.log", "ab")
    cmd = [VENV_PYTHON, "-X", "utf8", str(V12_SERVICE_DIR / "app.py"),
           "--host", "127.0.0.1", "--port", str(BRAIN_MODEL_PORT),
           "--data-dir", str(BRAIN_DATA_DIR), "--site-dir", str(RUN_COPY / "site" / "brain")]
    if SAP_CATALOG.exists():
        cmd += ["--sap-config", str(SAP_CATALOG)]
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    CHILD_PROC = subprocess.Popen(cmd, cwd=str(V12_SERVICE_DIR), stdout=log_f, stderr=subprocess.STDOUT, creationflags=flags)
    LOG.info("启动内部建模后端 pid=%s cmd=%s", CHILD_PROC.pid, cmd)
    return CHILD_PROC


def write_pid_manifest():
    procs = [{"pid": os.getpid(), "role": "demo_master", "script": str(SERVICE_DIR / "demo_server.py")}]
    if CHILD_PROC is not None and CHILD_PROC.poll() is None:
        procs.append({"pid": CHILD_PROC.pid, "role": "brain_model_backend", "script": str(V12_SERVICE_DIR / "app.py"),
                      "data_dir": str(BRAIN_DATA_DIR)})
    payload = {"version": "v4", "root": str(WORK_ROOT), "started_at": datetime.now().isoformat(timespec="seconds"),
               "master_pid": os.getpid(), "processes": procs,
               "ports": [18860, 18861, 18862, 18863, 18864, 18865], "brain_model_port": BRAIN_MODEL_PORT}
    PID_MANIFEST.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def init_brain_loop():
    # 等待 18869 就绪并执行种子导入；失败时保留明确错误供健康接口与文档查看，不伪造就绪
    import seed_brain
    deadline = time.time() + 120
    while time.time() < deadline and not STOP_FLAG.is_set():
        if is_port_listening(BRAIN_MODEL_PORT):
            try:
                st, _ = http_json(BRAIN_MODEL_BASE + "/api/v1/sources", timeout=5)
                if st == 200:
                    BRAIN_SEED_STATE["backend_ok"] = True
                    break
            except Exception:
                pass
        time.sleep(1.0)
    if not BRAIN_SEED_STATE["backend_ok"]:
        BRAIN_SEED_STATE["seed_error"] = "内部建模后端 120 秒内未就绪"
        LOG.error(BRAIN_SEED_STATE["seed_error"])
        return
    try:
        LOG.info("开始执行产销种子导入 seed_if_needed")
        manifest = seed_brain.seed_if_needed(
            base_url=BRAIN_MODEL_BASE,
            sap_config_path=str(SAP_CATALOG) if SAP_CATALOG.exists() else "",
            manifest_path=str(DATA_DIR / "brain_seed_manifest.json"),
            force=False,
        )
        BRAIN_SEED_STATE["seeded"] = True
        BRAIN_SEED_STATE["seeded_at"] = datetime.now().isoformat(timespec="seconds")
        LOG.info("产销种子就绪：%s", {k: (len(v) if isinstance(v, list) else "ok") for k, v in (manifest or {}).items() if isinstance(v, (list, str))})
    except Exception as e:
        LOG.exception("种子导入失败")
        BRAIN_SEED_STATE["seed_error"] = f"种子导入异常：{e}"


def shutdown_all(signum=None, frame=None):
    LOG.info("收到停止信号，关闭演示服务与子建模后端")
    STOP_FLAG.set()
    for srv in getattr(shutdown_all, "servers", []):
        try:
            srv.shutdown()
        except Exception:
            pass
    if CHILD_PROC is not None and CHILD_PROC.poll() is None:
        try:
            CHILD_PROC.terminate()
            CHILD_PROC.wait(timeout=8)
        except Exception:
            try:
                CHILD_PROC.kill()
            except Exception:
                pass
    os._exit(0)


def main():
    global CHILD_PROC
    # 端口占用预检
    for p in list(MODULES.keys()) + [BRAIN_MODEL_PORT]:
        if is_port_listening(p):
            LOG.error("端口 %s 已被占用，demo_server 退出（不抢占非本服务进程）", p)
            sys.exit(2)

    servers = []
    for port, info in MODULES.items():
        srv = ReusableThreadingServer(("0.0.0.0", port), DemoHandler)
        servers.append(srv)
        t = threading.Thread(target=srv.serve_forever, daemon=True, name=f"http-{port}-{info['role']}")
        t.start()
        LOG.info("监听 0.0.0.0:%s role=%s dir=%s", port, info["role"], info["dir"])
    shutdown_all.servers = servers

    child = start_brain_backend()
    write_pid_manifest()

    signal.signal(signal.SIGINT, shutdown_all)
    try:
        signal.signal(signal.SIGBREAK, shutdown_all)
    except Exception:
        pass

    th = threading.Thread(target=init_brain_loop, daemon=True)
    th.start()

    while not STOP_FLAG.is_set():
        time.sleep(2)
        if child.poll() is not None and not STOP_FLAG.is_set():
            LOG.error("内部建模后端进程退出 code=%s，尝试重新拉起", child.returncode)
            BRAIN_SEED_STATE["backend_ok"] = False
            BRAIN_SEED_STATE["seeded"] = False
            try:
                child = start_brain_backend()
                CHILD_PROC = child
                write_pid_manifest()
            except Exception:
                LOG.exception("重新拉起建模后端失败")


if __name__ == "__main__":
    main()
