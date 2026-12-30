# -*- coding: utf-8 -*-
"""
企业 AI 大脑 · 阶段一（数据接入首段）服务入口。
- 仅 Python 3.15 标准库；仅监听 127.0.0.1；无 Flask/FastAPI 等第三方依赖。
- 用法：python app.py --host 127.0.0.1 --port <n> --data-dir <运行数据绝对路径>
                     --site-dir <站点绝对路径> [--build phase1-20261220-a]
"""
import capability_runtime as runtime
import argparse
import json
import logging
import re
import sys
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

sys.path.append(str(Path(__file__).resolve().parent.parent))
from engine import ApiError, Engine
from objects_engine import ObjectsEngine
from biz_engine import BizEngine
from store import Store
from ai_create_engine import AiCreateEngine

MAX_BODY = 12 * 1024 * 1024
# 阶段三：业务对象管理.html 为真实业务页；预留页清单已清空
RESERVED_PAGES = {}
MIME = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8"}

LOGGER = logging.getLogger("brain-ingest-phase1")


class Handler(BaseHTTPRequestHandler):
    engine: Engine = None
    objengine: ObjectsEngine = None
    bizengine: BizEngine = None
    aiengine: AiCreateEngine = None
    knowledge: object = None

    # ---------------------------------------------------------- 基础
    def log_message(self, fmt, *args):
        LOGGER.info("%s - %s", self.address_string(), fmt % args)

    def _send(self, status: int, body: bytes, ctype: str):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        try:
            self.end_headers()
            self.wfile.write(body)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError) as exc:
            # Only the return channel is gone. Never try to send a second response.
            self.close_connection=True
            LOGGER.warning("客户端在响应发送时断开，原响应状态 %s，异常 %s",status,type(exc).__name__)

    def send_json(self, status: int, obj: dict):
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"),
                   "application/json; charset=utf-8")

    def send_text(self, status: int, text: str, ctype: str = "text/plain; charset=utf-8"):
        self._send(status, text.encode("utf-8"), ctype)

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        try:
            o_netloc = urlparse(origin).netloc
        except ValueError:
            return False
        return o_netloc == self.headers.get("Host", "")

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            raise ApiError(413, "BAD_REQUEST", "请求体超过 12MB 上限")
        raw = self.rfile.read(length) if length else b""
        if not raw:
            return {}
        ctype = (self.headers.get("Content-Type") or "").lower()
        if "application/json" not in ctype:
            raise ApiError(400, "BAD_REQUEST", "POST/PUT 请求必须使用 application/json")
        try:
            return json.loads(raw.decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ApiError(400, "BAD_REQUEST", "请求体不是合法 JSON")

    # ---------------------------------------------------------- 路由
    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self.send_json(405, {"error": {"code": "METHOD_NOT_ALLOWED",
                                        "message": "不支持 DELETE", "details": {}}})

    def _dispatch(self, method: str):
        try:
            if self.headers.get("Host") not in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}") or not self._origin_ok():
                raise ApiError(403, "FORBIDDEN_ORIGIN", "跨源请求被拒绝")
            parsed = urllib.parse.urlparse(self.path)
            path = urllib.parse.unquote(parsed.path)
            if path.startswith("/api/"):
                with runtime.scope(self,method+' '+'/'.join(path.split('/')[:3])):
                    self._route_api(method, path, parsed.query)
            else:
                self._route_static(path)
        except ApiError as e:
            self.send_json(e.status, {"error": {"code": e.code, "message": e.message,
                                                "details": e.details}})
        except Exception:
            LOGGER.exception("未预期异常")
            self.send_json(500, {"error": {"code": "INTERNAL_ERROR", "message": "服务内部错误",
                                            "details": {}}})

    def _route_api(self, method: str, path: str, query: str):
        if path.startswith("/api/knowledge"):
            import knowledge
            return self.send_json(200, knowledge.service(self, method, path, query))
        if method == "POST" and path == "/api/brain/delete":
            from asset_delete import execute
            return self.send_json(200, execute(self, self._read_json()))
        if path=='/api/brain/guided' and method=='POST':
            import guided
            body=self._read_json()
            if isinstance(body,dict) and body.get('action')!='overview':
                return self.send_json(200,runtime.governed('AI.GUIDED')(guided.handle)(self,body))
            return self.send_json(200,guided.handle(self,body))
        if path=='/api/brain/assist':
            import model_assist
            return model_assist.service(self,method)
        if path.startswith(("/api/brain/","/api/flows","/api/automation/","/api/capabilities","/api/capability-center","/api/coordination","/api/strategy/")):
            import coordination
            if path in coordination.ROUTES or path.startswith("/api/capability-center/"):
                return coordination.service(self,method,path)
        if path == "/api/fetch-methods":
            import fetch_methods
            if method not in ("GET","PUT"):
                raise ApiError(405,"METHOD_NOT_ALLOWED","仅支持 GET 或 PUT。")
            change = self._read_json() if method=="PUT" else None
            if method=="PUT" and change is None:
                raise ApiError(400,"METHOD_INPUT","缺少配置。")
            return self.send_json(200,fetch_methods.catalog(self.objengine.data_dir,change))
        if path == "/api/sampling" and method == "POST":
            import sampling
            body = self._read_json()
            if not isinstance(body,dict) or not isinstance(body.get("definition"),dict):
                raise ApiError(400,"BAD_INPUT","请提供建模定义。")
            kind = body.get("kind")
            definition = body["definition"]
            if kind == "model" and body.get("check_only"):
                result = sampling.advisory_check(self.objengine,kind,definition)
                result.pop("views",None)
                result["proof"] = sampling.issue(definition)
            else:
                result = sampling.run(self.objengine,kind,definition,preview=not body.get("check_only"))
            return self.send_json(200,result)
        if path == "/api/v1/inventory/query":
            if method != "POST":
                raise ApiError(405, "METHOD_NOT_ALLOWED", "请使用 POST 查询库存")
            from inventory_query import query
            return self.send_json(200, query(self, self._read_json()))
        if path == "/api/graph/catalog" and method == "GET":
            from semantics import directory
            return self.send_json(200, directory(self))
        if path == "/api/graph/instances" and method == "POST":
            from graph_instances import query
            return self.send_json(200, query(self, self._read_json()))
        if path == "/api/models" or path.startswith("/api/models/"):
            from models_engine import service
            return service(self, method, path.rstrip("/") or "/api/models", query)
        parts = [p for p in path.split("/") if p]
        if len(parts) < 2:
            raise ApiError(404, "NOT_FOUND", "接口不存在")
        if parts[1] == "v1":
            return self._route_v1(method, path, query)
        if parts[1] == "v2":
            return self._route_v2(method, path, query)
        if parts[1] == "v3":
            return self._route_v3(method, path, query)
        raise ApiError(404, "NOT_FOUND", "api 版本不匹配")

    def _route_v1(self, method: str, path: str, query: str):
        parts = [p for p in path.split("/") if p]
        seg = parts[2:]

        if method == "GET" and seg == ["health"]:
            return self.send_json(200, self.engine.health())
        if method == "GET" and seg == ["capabilities"]:
            return self.send_json(200, self.engine.capabilities())
        if method == "POST" and seg==["source-domains"]:
            import source_domains
            return self.send_json(200,source_domains.handle(self.engine,self._read_json()))
        if method in ("POST","PUT") and len(seg)==3 and seg[:2]==["sap","connection"]:
            import sap_source
            return self.send_json(201 if seg[2] in ("save","import") else 200,
                                  sap_source.handle(self.engine, seg[2], self._read_json()))
        if method == "POST" and seg == ["sources", "preview"]:
            return self.send_json(200, self.engine.preview(self._read_json()))
        if method == "POST" and seg == ["sources"]:
            return self.send_json(201, self.engine.create_source(self._read_json()))
        if method == "GET" and seg == ["sources"]:
            return self.send_json(200, self.engine.list_sources())
        if method == "GET" and seg == ["tables"]:
            qs = urllib.parse.parse_qs(query)
            return self.send_json(200, self.engine.list_tables(qs.get("source_id", [None])[0]))

        if len(seg) >= 2 and seg[0] == "tables":
            if method == "POST" and seg[1] == "batch-status":
                return self.send_json(200, self.engine.batch_status(self._read_json()))
            tid = seg[1]
            rest = seg[2:]
            if method == "GET" and rest == []:
                return self.send_json(200, self.engine.get_table_detail(tid))
            if method == "PUT" and rest == ["mapping"]:
                return self.send_json(200, self.engine.put_mapping(tid, self._read_json()))
            if method == "POST" and rest == ["sync"]:
                return self.send_json(200, self.engine.sync(tid, self._read_json()))
            if method == "GET" and rest == ["versions"]:
                return self.send_json(200, self.engine.list_versions(tid))
            if method == "GET" and len(rest) == 3 and rest[0] == "versions" \
                    and rest[2] == "rows":
                qs = urllib.parse.parse_qs(query)
                limit = int(qs.get("limit", ["50"])[0])
                return self.send_json(200, self.engine.version_rows(tid, rest[1], limit))
            if method == "GET" and rest == ["process"]:
                return self.send_json(200, self.engine.process(tid))
        raise ApiError(404, "NOT_FOUND", "接口不存在")

    # ---------------------------------------------------------- /api/v2 AI 批量创建（原型演练）
    def _route_ai_create(self, method: str, seg: list, query: str):
        ai = self.aiengine
        if method == "GET" and seg == ["catalogs"]:
            return self.send_json(200, ai.catalogs())
        if method == "POST" and seg == ["suggest"]:
            return self.send_json(200, ai.suggest(self._read_json()))
        if method == "GET" and seg == ["recent"]:
            return self.send_json(200, ai.recent())
        if len(seg) == 2 and seg[0] == "lists" and method == "GET":
            return self.send_json(200, ai.get_list(seg[1]))
        if len(seg) == 3 and seg[0] == "lists" and seg[2] == "revise" and method == "POST":
            return self.send_json(200, ai.revise(seg[1], self._read_json()))
        if len(seg) == 3 and seg[0] == "lists" and seg[2] == "confirm" and method == "POST":
            return self.send_json(200, ai.confirm(seg[1], self._read_json()))
        if len(seg) == 2 and seg[0] == "batches" and method == "GET":
            return self.send_json(200, ai.get_batch(seg[1]))
        if len(seg) == 3 and seg[0] == "batches" and seg[2] == "retry" and method == "POST":
            return self.send_json(200, ai.retry(seg[1], self._read_json()))
        raise ApiError(404, "NOT_FOUND", "接口不存在")

    # ---------------------------------------------------------- /api/v2 数据对象域
    def _route_v2(self, method: str, path: str, query: str):
        parts = [p for p in path.split("/") if p]
        seg = parts[2:]
        oe = self.objengine
        if getattr(self, "aiengine", None) is not None and seg and seg[0] == "ai-create":
            return self._route_ai_create(method, seg[1:], query)

        if method == "GET" and seg == ["meta"]:
            return self.send_json(200, oe.meta())
        if method == "GET" and seg == ["catalog"]:
            return self.send_json(200, oe.catalog())

        if seg == ["groups"]:
            if method == "GET":
                return self.send_json(200, oe.list_groups())
            if method == "POST":
                return self.send_json(201, oe.create_group(self._read_json()))
        if method=="PUT" and len(seg)==2 and seg[0]=="groups" and seg[1]:
            return self.send_json(200,oe.create_group(self._read_json(),seg[1]))

        if method == "POST" and seg == ["objects", "validate"]:
            body = self._read_json()
            definition = body.get("definition")
            if definition is None:
                raise ApiError(400, "BAD_REQUEST", "缺少 definition")
            publish = bool(body.get("for_publish"))
            validation = (oe.validate_existing(body["object_id"], definition, publish)
                          if body.get("object_id") else oe.validate(definition, for_publish=publish))
            return self.send_json(200, {"validation": validation})

        if method == "POST" and seg == ["objects", "preview"]:
            body = self._read_json()
            definition = body.get("definition") or {}
            # 派生编辑器校验：按父对象已发布/指定版本快照口径校验（缺省仍按根对象）
            pmode = body.get("mode")
            pparent, pparent_def = None, None
            ppid = body.get("parent_object_id")
            if ppid and pmode in ("inherit", "copy"):
                pparent = oe.store.get_object(ppid)
                if pparent:
                    pvid = body.get("parent_version_id") or pparent.get("published_version_id")
                    pvv = oe.store.get_object_version(pvid) if pvid else None
                    if pvv:
                        pparent_def = pvv.get("definition")
            if body.get("object_id"):
                validation = oe.validate_existing(body["object_id"], definition)
            elif pparent and pparent_def:
                validation = oe.validate(definition, for_publish=False, mode=pmode,
                                         parent=pparent, parent_def=pparent_def, existing=None)
            else:
                validation = oe.validate(definition, for_publish=False)
            return self.send_json(200, {"validation": validation,
                                        "preview": oe._preview(definition, validation)})

        if method == "GET" and seg == ["objects"]:
            return self.send_json(200, oe.list_objects())
        if method == "POST" and seg == ["objects"]:
            return self.send_json(201, oe.create_root(self._read_json()))

        if len(seg) >= 2 and seg[0] == "objects":
            oid = seg[1]
            rest = seg[2:]
            if method == "GET" and rest == []:
                return self.send_json(200, oe.get_object_detail(oid))
            if method == "PUT" and rest == []:
                return self.send_json(200, oe.update_object(oid, self._read_json()))
            if method == "POST" and rest == ["publish"]:
                return self.send_json(200, oe.publish_object(oid))
            if method == "POST" and rest == ["disable"]:
                return self.send_json(200, oe.disable_object(oid))
            if method == "POST" and rest == ["derive"]:
                return self.send_json(201, oe.derive_object(oid, self._read_json()))
            if method == "GET" and rest == ["impact"]:
                qs = urllib.parse.parse_qs(query)
                action = qs.get("action", ["publish"])[0]
                return self.send_json(200, oe.impact(oid, action))
            if method == "GET" and len(rest) == 2 and rest[0] == "versions":
                try:
                    version_no = int(rest[1])
                except ValueError:
                    raise ApiError(400, "BAD_REQUEST", "版本号必须为整数")
                return self.send_json(200, oe.version_replay(oid, version_no))

        if method == "POST" and seg == ["assistant", "ask"]:
            return self.send_json(200, oe.assistant_ask(self._read_json()))

        raise ApiError(404, "NOT_FOUND", "接口不存在")

    # ---------------------------------------------------------- /api/v3 业务对象域
    def _route_v3(self, method: str, path: str, query: str):
        parts = [p for p in path.split("/") if p]
        seg = parts[2:]
        be = self.bizengine

        if method == "GET" and seg == ["meta"]:
            return self.send_json(200, be.meta())
        if method == "GET" and seg == ["catalog"]:
            return self.send_json(200, be.catalog())

        if seg == ["groups"]:
            if method == "GET":
                return self.send_json(200, be.list_groups())
            if method == "POST":
                return self.send_json(201, be.create_group(self._read_json()))

        if method == "POST" and seg == ["objects", "validate"]:
            body = self._read_json()
            definition = body.get("definition", body)
            if definition is None:
                raise ApiError(400, "BAD_REQUEST", "缺少 definition")
            validation = be.validate(definition, for_publish=bool(body.get("for_publish")))
            return self.send_json(200, {"validation": validation})

        if method == "GET" and seg == ["objects"]:
            return self.send_json(200, be.list_objects())
        if method == "POST" and seg == ["objects"]:
            return self.send_json(201, be.create_object(self._read_json()))

        if len(seg) >= 2 and seg[0] == "objects":
            oid = seg[1]
            rest = seg[2:]
            if method == "GET" and rest == []:
                return self.send_json(200, be.get_object_detail(oid))
            if method == "PUT" and rest == []:
                return self.send_json(200, be.update_object(oid, self._read_json()))
            if method == "POST" and rest == ["publish"]:
                return self.send_json(200, be.publish_object(oid))
            if method == "POST" and rest == ["disable"]:
                return self.send_json(200, be.disable_object(oid))
            if method == "GET" and rest == ["impact"]:
                qs = urllib.parse.parse_qs(query)
                action = qs.get("action", ["publish"])[0]
                return self.send_json(200, be.impact(oid, action))
            if method == "GET" and len(rest) == 2 and rest[0] == "versions":
                try:
                    version_no = int(rest[1])
                except ValueError:
                    raise ApiError(400, "BAD_REQUEST", "版本号必须为整数")
                return self.send_json(200, be.version_replay(oid, version_no))

        if method == "POST" and seg == ["assistant", "ask"]:
            return self.send_json(200, be.assistant_ask(self._read_json()))

        raise ApiError(404, "NOT_FOUND", "接口不存在")

    # ---------------------------------------------------------- 静态
    def _route_static(self, path: str):
        if path in ("/", ""):
            # 补充令：首次交付直达业务画布（数据接入 v3.2），临时导航首页不得占用业务入口
            rel = "index.html"
        else:
            # 站点静态文件按站点目录相对路径定位（/assets/x.js -> 站点/assets/x.js，/数据接入.html -> 站点/数据接入.html）
            # 负责人集成修正：原实现对 /assets/ 剥离前缀，导致去站点根找 assets 文件而 404（与契约第 1 节不符）
            rel = path.lstrip("/")
        if rel == "metric-catalog.json":
            from bridge8 import catalog
            return self.send_json(200,catalog(self.objengine,self.bizengine))
        if rel == "catalog9.json":
            from bridge8 import catalog
            return self.send_json(200,catalog(self.objengine,self.bizengine))
        name = Path(rel).name
        if name in RESERVED_PAGES:
            return self.send_text(404, RESERVED_PAGES[name])

        site = self.engine.site_dir
        # Only publish the named workspace assets. Never mount src or mocks.
        if rel.startswith("_ui/"):
            asset = rel[4:]
            if asset not in {
                "layouts/home.css", "layouts/home.js", "components/steps.js",
                "router/brain.js", "stores/resource.js", "services/workspace.js",
                "services/home.json", "services/standard-flows.v1.json",
            }:
                return self.send_text(404, "资源未公开")
            base = site.resolve().parent
            candidate = (base / asset).resolve()
            if not candidate.is_relative_to(base / asset.split("/")[0]) or not candidate.is_file():
                return self.send_text(404, "资源不存在")
            return self._send(200, candidate.read_bytes(), MIME[candidate.suffix])
        candidate = (site / rel).resolve()
        try:
            candidate.relative_to(site.resolve())
        except ValueError:
            raise ApiError(404, "NOT_FOUND", "路径非法")
        if not candidate.exists() or not candidate.is_file():
            return self.send_text(404, "页面不存在（站点文件缺失）")
        ctype = MIME.get(candidate.suffix.lower(), "application/octet-stream")
        raw = candidate.read_bytes()
        if name=="模型目录.html":
            from bridge8 import catalog
            payload=json.dumps(catalog(self.objengine,self.bizengine),ensure_ascii=True).replace("<",chr(92)+"u003c")
            raw=raw.replace(b"/*CATALOG8*/null",payload.encode("ascii"),1)
        self._send(200, raw, ctype)


class DevelopmentServer(ThreadingHTTPServer):
    # Windows 下禁止第二个开发进程绑定已有的监听端口。
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if sys.platform == "win32":
            import socket
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main(on_ready=None):
    ap = argparse.ArgumentParser(description="brain-ingest-phase1 服务")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--standby", action="store_true")
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--site-dir", required=True)
    ap.add_argument("--build", default="phase2-20261220-a")
    args = ap.parse_args()

    data_dir = Path(args.data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    import service_owner
    service_owner.acquire(data_dir,args.standby)
    log_dir = data_dir / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
        handlers=[logging.FileHandler(log_dir / "service.log", encoding="utf-8"),
                  logging.StreamHandler(sys.stdout)])

    store = Store(str(data_dir))
    from contextlib import closing
    import sqlite3, models_engine
    Handler.model_db=data_dir.resolve()/"models.sqlite"
    with closing(sqlite3.connect(Handler.model_db)) as models:
        models_engine._ensure(models)
    Handler.engine = Engine(store, str(data_dir), args.site_dir, args.build)
    Handler.objengine = ObjectsEngine(store, str(data_dir), args.build)
    class NoSap:
        catalogs = ()
        by_id = {}
        def get_meta_for_table(self, key): return None
        def get_catalog_for_source(self, key): return None
        def is_sap_source(self, key): return False
    sap_adapter = NoSap()
    from knowledge import KnowledgeEngine
    Handler.knowledge = KnowledgeEngine(str(data_dir), store)
    Handler.knowledge.handler = Handler
    Handler.aiengine = AiCreateEngine(store, Handler.objengine, sap_adapter, str(data_dir), Handler.knowledge)
    Handler.objengine.ai_trace_provider = Handler.aiengine.trace_for_object
    Handler.bizengine = BizEngine(store, Handler.objengine, args.build)

    server = DevelopmentServer((args.host, args.port), Handler)
    server.daemon_threads = True
    import coordination
    coordination.start_clock(Handler)
    LOGGER.info("服务启动 host=%s port=%s data_dir=%s site_dir=%s build=%s",
                args.host, args.port, args.data_dir, args.site_dir, args.build)
    try:
        if on_ready:
            on_ready(server.server_port)
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
