"""企业大脑产销演示 v1.0 —— 独立演示服务（仅模拟；不接真实大模型/外部业务/消息/后台循环）。
启动：python app.py [--port 18860]
仅监听本机与 192.168.124.4 访问（应用层白名单校验对端地址与 Host）。"""
import argparse, copy, json, mimetypes, os, socket, sys, threading, time, traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parent
RUNTIME = ROOT / "运行副本"
SUPPLY = RUNTIME / "supply" / "supply-local-1218"
sys.path.insert(0, str(SUPPLY))

import demo_core as core
import pg_store
import run as supply_run
from business.supply_collaboration import engine as supply_engine

ALLOWED_PEERS = {"127.0.0.1", "::1", "192.168.124.4", "192.168.124.5", "::ffff:127.0.0.1"}
ALLOWED_HOSTS = {"127.0.0.1", "localhost", "::1", "192.168.124.4", "192.168.124.5"}
PORT_RANGE = range(18860, 18867)

# ---------------- 独立演示 HTTP 服务 ----------------
SUPPLY_STATE = supply_run.initial()
SUPPLY_LOCK = threading.Lock()

def supply_view(version=None):
    return supply_run.view(copy.deepcopy(SUPPLY_STATE), version)

def _find_snapshot_detail(version_id, detail_id):
    try:
        if version_id not in (None, "DEMO-V1"):
            return None
        v = core.snapshot_data()
    except Exception:
        return None
    return next((d for d in v.get("details", []) if d.get("detail_id") == detail_id), None)


def _record_consume(sc, role, status, event=None, trace_id=None, op=None, extra=None, summary="", snapshot=None):
    with core.LOCK:
        st = core.STATE
        cfg = core.SCENARIOS[sc] if sc else None
        tr = trace_id or core.new_trace(sc or st["scenario"])
        ev = {"strategy_id": (cfg["strategy_ids"][role] if cfg else None), "role": role, "outputs": extra or {},
              "operation_id": op or core.new_op_id(), "job_id": f"job-{tr}-consume",
              "capability_id": "cap-advice-read", "instance_id": "advice-view",
              "trace_id": tr}
        adv_snap = copy.deepcopy(event) if isinstance(event, dict) else {}
        if not adv_snap:
            adv_snap = {"title": ("建议已阻断" if status == "blocked" else "查询建议"), "text": (extra or {}).get("reason") or summary,
                        "reason": (extra or {}).get("reason") or summary, "code": (extra or {}).get("code"),
                        "week_label": (snapshot or {}).get("week_label") or st["clock_week"], "role": role,
                        "status": status, "trace_id": tr, "outputs": extra or {}}
        log = {"at": st["clock"], "week": (snapshot or {}).get("week_label") or st["clock_week"],
               "scenario": sc or st["scenario"], "role": role, "status": status, "summary": summary,
               "operation_id": ev["operation_id"], "trace_id": tr,
               "snapshot": snapshot or {}, "advice_snapshot": adv_snap}
        st["advice_log"].append(log)
        st["advice_log"] = st["advice_log"][-50:]
        core.add_event("consume", "succeeded", summary, ev, scenario=sc, trace_id=tr)
        return ev["operation_id"], tr


def advice_from_pg(cmd):
    """POST /advice：从 PG 独立演示库读生效策略；查看不写计划。
    按周格/对象/计划版本核验；同 trace_id 回传；PG 故障抛错 -> 503，绝不回退旧 JSON。"""
    role = cmd.get("role") or "sales"
    version_id = cmd.get("version_id") or "DEMO-V1"
    trace = cmd.get("trace_id") or None
    if role not in ("sales", "planning"):
        raise ValueError("role 只能为 sales 或 planning")
    material, plant, vendor, week = cmd.get("material"), cmd.get("plant"), cmd.get("vendor"), cmd.get("week_label")
    if not material and cmd.get("detail_id"):
        d = _find_snapshot_detail(version_id, cmd.get("detail_id"))
        if d:
            material, plant, vendor, week = d.get("material"), d.get("plant"), d.get("vendor"), d.get("week_label")
    with core.LOCK:
        st = copy.deepcopy(core.STATE)
    if week is None:
        week = st["clock_week"]
    op = cmd.get("operation_id") or core.new_op_id()
    snap = {"version_id": version_id, "week_label": week, "material": material, "plant": plant, "vendor": vendor,
            "week_start": core.WEEK_START[core.WEEKS.index(week)] if week in core.WEEKS else None,
            "week_end": core.WEEK_END[core.WEEKS.index(week)] if week in core.WEEKS else None}
    sc = None
    for s, cfg in core.SCENARIOS.items():
        if str(material) == cfg["material"] and str(plant) == cfg["plant"] and str(vendor) == cfg["vendor"]:
            sc = s
            break
    if version_id != "DEMO-V1":
        reason = f"计划版本 {version_id} 与当前演示计划版本 DEMO-V1 不匹配，不读取策略"
        _record_consume(sc, role, "blocked", trace_id=trace, op=op, snapshot=snap,
                        extra={"blocked": True, "reason": reason, "code": "version_mismatch", "version_id": version_id, "week_label": week},
                        summary=f"查看建议被阻断（不写计划）：{reason}")
        return {"ok": False, "matched": False, "blocked": True, "code": "version_mismatch", "reason": reason,
                "title": "计划版本不匹配", "text": reason, "role": role, "week_label": week, "version_id": version_id,
                "scenario": sc, "trace_id": trace, "operation_id": op, "read_only": True}
    if sc is None:
        reason = "未匹配唯一策略：当前周格/对象不属于已预置两幕（ZERO 18 10000003/1200 或 ZERO Air 15 10000005/1100，供应商 20000003）；请从场景页明确发起共建"
        _record_consume(None, role, "blocked", trace_id=trace, op=op, snapshot=snap,
                        extra={"material": material, "plant": plant, "vendor": vendor, "week_label": week, "blocked": True, "reason": reason, "code": "no_match"},
                        summary=f"查看建议被阻断（不写计划）：{reason}")
        return {"ok": False, "matched": False, "blocked": True, "code": "no_match", "reason": reason,
                "title": "未匹配策略", "text": reason, "role": role, "week_label": week, "scenario": None,
                "trace_id": trace, "operation_id": op, "read_only": True}
    scope = {"version_id": version_id, "week_label": week}
    r = core.match_strategies(sc, role, scope, st)
    if not r.get("ok"):
        reason = r.get("reason", "未匹配")
        code = r.get("code", "no_match")
        _record_consume(sc, role, "blocked", trace_id=trace, op=op, snapshot=snap,
                        extra={"blocked": True, "reason": reason, "code": code, "version_id": version_id, "week_label": week,
                               "activity": core.activity_meta(sc, st, st["params"][sc]) if sc == "promo" else None},
                        summary=f"查看建议被阻断（不写计划）：{reason}")
        return {"ok": False, "matched": False, "blocked": True, "code": code, "reason": reason,
                "title": "策略未生效 / 未匹配", "text": reason, "role": role, "week_label": week,
                "scenario": sc, "version_id": version_id, "trace_id": trace, "operation_id": op, "read_only": True,
                "activity": core.activity_meta(sc, st, st["params"][sc]) if sc == "promo" else None}
    row = r["row"]
    title = f"{'销售' if role == 'sales' else '生产'}策略 · {row['strategy_id']} v{row['revision_no']}"
    text = f"{row['strategy']}"
    payload = row.get("payload") or {}
    resp = {"ok": True, "matched": True, "blocked": False, "title": title, "text": text,
            "strategy_id": row["strategy_id"], "revision_no": row["revision_no"], "role": role, "week_label": week,
            "scenario": sc, "version_id": version_id, "plan_version": payload.get("plan_version"),
            "version": payload.get("version"), "source": row["source"], "effective_at": row["valid_from"],
            "expires_at": row["valid_to"], "trace_id": trace, "operation_id": op, "read_only": True,
            "scope": {"version_id": version_id, "subject_code": row["subject_code"], "plant": row["plant"], "vendor": row["vendor"]},
            "payload": payload, "revision_history_count": pg_store.history_count(row["strategy_id"])}
    _record_consume(sc, role, "ok", event=resp, trace_id=trace, op=op, snapshot=snap,
                    extra={"strategy_id": row["strategy_id"], "revision_no": row["revision_no"], "week_label": week,
                           "version_id": version_id, "plan_version": payload.get("plan_version"),
                           "strategy_version": payload.get("version"), "material": row["subject_code"], "plant": row["plant"],
                           "vendor": row["vendor"], "source": row["source"]},
                    summary=f"从独立演示库读取 {row['strategy_id']} v{row['revision_no']}（周格 {week}，查看不写计划）")
    return resp


class Handler(BaseHTTPRequestHandler):
    server_version = "EBDemo/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stdout.write("[%s] %s\n" % (time.strftime("%H:%M:%S"), fmt % args))
        sys.stdout.flush()

    # ---- 访问控制 ----
    def _guard(self, check_origin=False):
        peer = self.client_address[0]
        if peer not in ALLOWED_PEERS and not peer.startswith("127."):
            self._json({"error": "forbidden_peer", "detail": "仅本机及 192.168.124.4（客户机）/ 192.168.124.5（主机）可访问"}, 403)
            return False
        host = (self.headers.get("Host") or "").strip()
        hostname = host.split(":")[0].strip("[]").lower()
        if hostname not in ALLOWED_HOSTS and not hostname.startswith("127."):
            self._json({"error": "forbidden_host", "detail": "Host 不在允许列表"}, 403)
            return False
        if check_origin:
            origin = self.headers.get("Origin")
            if origin:
                oh = urlparse(origin).hostname
                if not oh or (oh.lower() != hostname and oh != "localhost"):
                    self._json({"error": "forbidden_origin"}, 403)
                    return False
        return True

    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, obj)

    def _read_json(self, limit=2_000_000):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > limit:
            raise ValueError("请求体为空或过大")
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ValueError("Content-Type 须为 application/json")
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def _static(self, path: Path):
        try:
            rp = path.resolve()
            if not str(rp).lower().startswith(str(RUNTIME).lower()) or not rp.is_file():
                return self._json({"error": "not_found"}, 404)
            ctype = mimetypes.guess_type(str(rp))[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
                ctype += "; charset=utf-8"
            self._send(200, rp.read_bytes(), ctype)
        except Exception:
            self._json({"error": "not_found"}, 404)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self._guard():
            return
        u = urlparse(self.path)
        p = unquote(u.path)
        try:
            if p == "/healthz":
                return self._json({"ok": True, "service": "enterprise_brain_supply_demo_v1", "port": self.server.server_port,
                                   "runtime_root": str(RUNTIME), "db": "enterprise_brain_supply_demo_v1/public.strategy_entries_ztt",
                                   "simulated": True, "real_model": False, "external_calls": False, "background_loop": False})
            if p == "/demo/v1/state":
                return self._json(core.public_state())
            if p == "/demo/v1/strategy":
                q = parse_qs(u.query)
                sc = (q.get("scenario") or [""])[0]
                role = (q.get("role") or [""])[0]
                if sc not in core.SCENARIOS or role not in ("sales", "planning"):
                    return self._json({"error": "scenario 须为 promo/trial，role 须为 sales/planning"}, 400)
                with core.LOCK:
                    st = copy.deepcopy(core.STATE)
                week = (q.get("week") or [st["clock_week"]])[0]
                r = core.match_strategies(sc, role, {"version_id": "DEMO-V1", "week_label": week}, st)
                if not r.get("ok"):
                    return self._json({"ok": False, "matched": False, "blocked": True, "code": r.get("code"), "reason": r.get("reason"), "scenario": sc, "role": role, "week_label": week, "read_only": True}, 200)
                row = r["row"]
                payload = row.get("payload") or {}
                return self._json({"ok": True, "matched": True, "blocked": False, "scenario": sc, "role": role, "week_label": week, "read_only": True,
                                   "strategy_id": row["strategy_id"], "revision_no": row["revision_no"], "entity_key": row["entity_key"],
                                   "active": row["active"], "status": row["status"], "source": row["source"],
                                   "scope": {"version_id": "DEMO-V1", "subject_code": row["subject_code"], "plant": row["plant"], "vendor": row["vendor"]}, "effective_at": row["valid_from"], "expires_at": row["valid_to"],
                                   "strategy": row["strategy"], "payload": payload, "plan_version": payload.get("plan_version"), "version": payload.get("version"),
                                   "history_count": pg_store.history_count(row["strategy_id"]),
                                   "projection_note": "只读投影：供其他 Agent 读取当前生效策略，不暴露数据库凭据；旧版错稿仅保留历史不再启用"})
            if p in ("/snapshot", "/supply/snapshot"):
                ver = (parse_qs(u.query).get("version") or [None])[0]
                if ver and ver != "DEMO-V1":
                    return self._json({"success": False, "error": "version_not_found", "version_id": ver, "available": ["DEMO-V1"]}, 404)
                with core.LOCK:
                    data = core.snapshot_data()
                return self._json({"success": True, "data": data, "simulated_baseline": False, "source": "demo_core.snapshot_data（与 /demo/v1/state 同源）"})
            # 页面
            if p in ("/", "/index.html"):
                return self._static(RUNTIME / "index.html")
            if p.startswith("/demo/"):
                return self._static(RUNTIME / "site" / "demo" / p[len("/demo/"):])
            if p in ("/brain", "/brain/"):
                return self._static(RUNTIME / "site" / "brain" / "index.html")
            if p in ("/policy", "/policy/"):
                return self._static(RUNTIME / "site" / "policy" / "index.html")
            if p in ("/demo", "/demo/"):
                return self._static(RUNTIME / "site" / "demo" / "index.html")
            if p in ("/flow", "/auto", "/ucc", "/brain", "/policy", "/supply"):
                return self._send(302, "", "text/plain; charset=utf-8", {"Location": p + "/"})
            if p in ("/flow/", "/flow/app.html"):
                return self._static(RUNTIME / "site" / "flow" / "app.html")
            if p.startswith("/flow/"):
                return self._static(RUNTIME / "site" / "flow" / p[len("/flow/"):])
            if p in ("/auto", "/auto/"):
                return self._static(RUNTIME / "site" / "auto" / "index.html")
            if p.startswith("/auto/"):
                return self._static(RUNTIME / "site" / "auto" / p[len("/auto/"):])
            if p in ("/ucc", "/ucc/"):
                return self._static(RUNTIME / "site" / "ucc" / "index.html")
            if p.startswith("/ucc/"):
                return self._static(RUNTIME / "site" / "ucc" / p[len("/ucc/"):])
            if p in ("/supply/original", "/supply/original/"):
                return self._static(SUPPLY / "public" / "index.html")
            if p.startswith("/supply/original/"):
                return self._static(SUPPLY / "public" / p[len("/supply/original/"):])
            if p in ("/supply", "/supply/"):
                return self._static(RUNTIME / "site" / "supply" / "index.html")
            if p.startswith("/supply/") and not p.startswith("/supply/advice"):
                return self._static(RUNTIME / "site" / "supply" / p[len("/supply/"):])
            if p == "/assets" or p.startswith("/assets/"):
                rel = p[len("/assets/"):]
                if (SUPPLY / "public" / "assets" / rel).is_file():
                    return self._static(SUPPLY / "public" / "assets" / rel)
                if (RUNTIME / "site" / "brain" / "assets" / rel).is_file():
                    return self._static(RUNTIME / "site" / "brain" / "assets" / rel)
                return self._json({"error": "not_found"}, 404)
            if p.startswith("/brain/"):
                return self._static(RUNTIME / "site" / "brain" / p[len("/brain/"):])
            if p.startswith("/policy/"):
                # policy 页面内部使用相对 assets/...；仅当请求 /policy/assets 时命中这里
                return self._static(RUNTIME / "site" / "policy" / p[len("/policy/"):])
            if p.startswith("/site/"):
                return self._static(RUNTIME / p.lstrip("/"))
            if p.startswith("/shared."):
                return self._static(RUNTIME / p.lstrip("/"))
            return self._json({"error": "not_found", "path": p}, 404)
        except Exception as e:
            traceback.print_exc()
            return self._json({"error": "internal_error", "detail": str(e)}, 500)

    def do_POST(self):
        if not self._guard(check_origin=True):
            return
        u = urlparse(self.path)
        p = u.path
        try:
            cmd = self._read_json()
            if p == "/demo/v1/action":
                code, resp = core.apply_action(cmd)
                return self._json(resp, code)
            if p in ("/advice", "/supply/advice"):
                try:
                    resp = advice_from_pg(cmd)
                    return self._json(resp, 200)
                except ValueError as e:
                    return self._json({"detail": str(e), "ok": False, "blocked": True}, 409)
                except Exception as e:
                    # PG 故障绝不回退旧 JSON
                    return self._json({"detail": "独立演示库不可用，已阻断读取（不回退旧样例 JSON）", "error": str(e), "ok": False, "db_unavailable": True}, 503)
            if p in ("/action", "/supply/action"):
                with SUPPLY_LOCK:
                    updated = copy.deepcopy(SUPPLY_STATE)
                    selected = supply_engine.act(updated, cmd)
                    result = {"data": supply_run.view(updated, selected)}
                    json.dumps(result, allow_nan=False)
                    globals()["SUPPLY_STATE"] = updated
                return self._json(result)
            return self._json({"error": "not_found"}, 404)
        except ValueError as e:
            return self._json({"detail": str(e)}, 400)
        except Exception as e:
            traceback.print_exc()
            return self._json({"detail": str(e)}, 409)


def port_free(port):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(("0.0.0.0", port))
        return True
    except OSError:
        return False
    finally:
        s.close()


def pick_port(preferred=None):
    if preferred:
        return preferred
    for port in PORT_RANGE:
        if port_free(port):
            return port
    raise SystemExit("18860–18866 均被占用")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=None)
    args = ap.parse_args()
    core.ensure_seed_pg()
    port = pick_port(args.port)
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    server.daemon_threads = True
    print(f"企业大脑产销演示 v1.0 已启动: http://127.0.0.1:{port}/  (也可通过 192.168.124.4 访问本机服务；模拟演示，非真实执行)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()