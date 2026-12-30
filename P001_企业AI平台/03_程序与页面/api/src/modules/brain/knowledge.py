"""知识库与知识模型服务。

当前开发环境沿用企业大脑的 SQLite 运行库，知识条目和知识模型使用独立表，
不保存源系统交易明细。源表目录只读取现有元数据表，实例数据仍由源系统临时查询。
"""
from __future__ import annotations

import json
import getpass
import sqlite3
import threading
import uuid
from contextlib import closing
import knowledge_support as ks
import knowledge_documents as docs
import knowledge_pages as pages
import knowledge_nodes as nodes
import semantic_sections as semantic
import knowledge_library as library
from knowledge_support import require
from datetime import datetime, timezone
from urllib.parse import parse_qs

from engine import ApiError


ENTRY_KINDS = tuple(ks.KINDS)
ENTRY_STATES = ("草稿", "待审核", "已驳回", "已发布并启用", "已替代", "已停用")


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def _json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


class KnowledgeEngine:
    def __init__(self, data_dir: str, store=None):
        self.data_dir = data_dir
        self.store = store
        self._lock = threading.RLock()
        self._init_db()

    def _conn(self):
        c = sqlite3.connect(f"{self.data_dir}/ingest.db", timeout=10)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys=ON")
        return c

    def _init_db(self):
        with self._lock, closing(self._conn()) as c, c:
            c.executescript("""
            CREATE TABLE IF NOT EXISTS knowledge_entry(
              id TEXT NOT NULL, version_no INTEGER NOT NULL, state TEXT NOT NULL,
              kind TEXT NOT NULL, preferred_name TEXT NOT NULL, technical_name TEXT,
              aliases TEXT, definition TEXT, system_name TEXT, product_version TEXT,
              module TEXT, domain TEXT, valid_from TEXT, valid_to TEXT,
              evidence TEXT, origin TEXT, created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL, published_at TEXT,
              PRIMARY KEY(id, version_no)
            );
            CREATE INDEX IF NOT EXISTS idx_knowledge_entry_name
              ON knowledge_entry(preferred_name, technical_name, system_name);
            CREATE TABLE IF NOT EXISTS knowledge_model(
              id TEXT NOT NULL, version_no INTEGER NOT NULL, state TEXT NOT NULL,
              name TEXT NOT NULL, domain TEXT, definition TEXT NOT NULL,
              origin TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
              published_at TEXT, PRIMARY KEY(id, version_no)
            );
            CREATE INDEX IF NOT EXISTS idx_knowledge_model_name
              ON knowledge_model(name, domain);
            CREATE TABLE IF NOT EXISTS knowledge_audit(
              id TEXT PRIMARY KEY, asset_type TEXT NOT NULL, asset_id TEXT NOT NULL,
              version_no INTEGER NOT NULL, action TEXT NOT NULL, details TEXT,
              created_at TEXT NOT NULL
            );
            """)

            docs.init(c)
            pages.init(c)
            library.init(c)
            if 'relation_spec' not in {r[1] for r in c.execute('PRAGMA table_info(knowledge_entry)')}:
                c.execute("ALTER TABLE knowledge_entry ADD COLUMN relation_spec TEXT")

        with closing(self._conn()) as db, db:
            ks.init_labels(self,db)

    @staticmethod
    def _entry(row):
        if not row:
            return None
        d = dict(row)
        d["relation_spec"] = _json(d.get("relation_spec"), {})
        d["aliases"] = _json(d.get("aliases"), [])
        d["evidence"] = _json(d.get("evidence"), [])
        return pages.entry_generation(d)

    @staticmethod
    def _model(row):
        if not row:
            return None
        d = dict(row)
        d["definition"] = nodes.identify(_json(d.get("definition"), {}),d["id"],d["version_no"])
        return d

    def _audit(self, c, asset_type, asset_id, version_no, action, details=None):
        trace = new_id("ka")
        c.execute(
            "INSERT INTO knowledge_audit VALUES(?,?,?,?,?,?,?)",
            (trace, asset_type, asset_id, version_no, action,
             json.dumps({"actor":getpass.getuser(),"details":details}, ensure_ascii=False), now()))

        return trace

    # ------------------------------------------------------------------ entries
    def list_entries(self, query: str = "", kind: str = "", state: str = ""):
        with self._lock:
            c = self._conn()
            try:
                sql = ("SELECT * FROM knowledge_entry x WHERE x.version_no=("
                       "SELECT MAX(y.version_no) FROM knowledge_entry y WHERE y.id=x.id)")
                values = []
                if query:
                    sql += " AND (preferred_name LIKE ? OR technical_name LIKE ? OR aliases LIKE ? OR definition LIKE ?)"
                    q = f"%{query}%"
                    values.extend([q, q, q, q])
                if kind:
                    sql += " AND kind=?"
                    values.append(kind)
                if state:
                    sql += " AND state=?"
                    values.append(state)
                sql += " ORDER BY updated_at DESC, id DESC"
                return [self._entry(r) for r in c.execute(sql, values).fetchall()]
            finally:
                c.close()

    def get_entry(self, entry_id: str, version_no=None):
        with self._lock:
            c = self._conn()
            try:
                if version_no is None:
                    row = c.execute(
                        "SELECT * FROM knowledge_entry WHERE id=? ORDER BY version_no DESC LIMIT 1",
                        (entry_id,)).fetchone()
                else:
                    row = c.execute(
                        "SELECT * FROM knowledge_entry WHERE id=? AND version_no=?",
                        (entry_id, int(version_no))).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_NOT_FOUND", "知识条目不存在")
                entry=self._entry(row)
                refs={(x['id'],x['version']):dict(id=x['id'],name=x['name'],version=x['version'],state=x['state'])
                      for x in ks.links(c) if x['ref'].get('asset_type')=='entry' and x['ref'].get('asset_id')==entry_id
                      and str(x['ref'].get('version'))==str(entry['version_no'])}
                entry['model_refs']=list(refs.values())
                if entry['state']==ks.ACTIVE:
                    entry['reviews']=[json.loads(r[0])['details'] for r in c.execute(
                        '''SELECT details FROM knowledge_audit a WHERE asset_type='entry' AND asset_id=? AND version_no=?
                           AND action='refresh' AND json_extract(details,'$.details.version')=(
                            SELECT MAX(version) FROM knowledge_file WHERE id=json_extract(a.details,'$.details.document'))
                           AND rowid IN (SELECT MAX(rowid) FROM knowledge_audit WHERE action='refresh'
                           AND asset_id=? AND version_no=? GROUP BY json_extract(details,'$.details.document'))''',
                        (entry_id,entry['version_no'],entry_id,entry['version_no']))]
                return entry
            finally:
                c.close()

    @staticmethod
    def _entry_payload(body):
        kind = str(body.get("kind") or "term").strip()
        if kind not in ENTRY_KINDS:
            raise ApiError(400, "KNOWLEDGE_KIND", "知识类型不受支持")
        name = str(body.get("preferred_name") or "").strip()
        if not name:
            raise ApiError(400, "KNOWLEDGE_NAME", "标准名称不能为空")
        aliases = body.get("aliases", [])
        if isinstance(aliases, str):
            aliases = [x.strip() for x in aliases.replace("，", ",").split(",") if x.strip()]
        if not isinstance(aliases, list):
            raise ApiError(400, "KNOWLEDGE_ALIASES", "别名必须是数组")
        evidence = body.get("evidence", [])
        if isinstance(evidence, str):
            evidence = [{"text": evidence}]
        if not isinstance(evidence, list):
            raise ApiError(400, "KNOWLEDGE_EVIDENCE", "依据必须是数组")
        return {
            "kind": kind, "preferred_name": name,"relation_spec":ks.relation_spec(kind,body.get("relation_spec")),
            "technical_name": str(body.get("technical_name") or "").strip(),
            "aliases": aliases,
            "definition": str(body.get("definition") or "").strip(),
            "system_name": str(body.get("system_name") or "").strip(),
            "product_version": str(body.get("product_version") or "").strip(),
            "module": str(body.get("module") or "").strip(),
            "domain": str(body.get("domain") or "").strip(),
            "valid_from": str(body.get("valid_from") or "").strip(),
            "valid_to": str(body.get("valid_to") or "").strip(),
            "evidence": evidence,
            "origin": str(body.get("origin") or "人工创建").strip(),
        }

    def _merge_drafts(self,c,items):
        require(isinstance(items,list) and len(items)>=2 and all(isinstance(x,dict) and isinstance(x.get('id'),str) for x in items),
                '请选择至少两条草稿。')
        ids=[x['id'] for x in items]
        require(len(set(ids))==len(ids),'不能重复选择同一条目。')
        require(not any(docs.entry_blocks(c,ids).values()),'有引用的条目不能合并。')
        entries=[]
        for x in items:
            rows=c.execute('SELECT * FROM knowledge_entry WHERE id=?',(x['id'],)).fetchall()
            require(len(rows)==1 and rows[0]['state']=='草稿' and not rows[0]['published_at'] and
                    rows[0]['version_no']==x.get('version') and rows[0]['updated_at']==x.get('revision'),
                    '仅可合并未发布、无历史版本且未被修改的草稿，请刷新。')
            entries.append(self._entry(rows[0]))
        first=entries[0]
        fields=('kind','technical_name','system_name','product_version','domain','module','valid_from','valid_to','relation_spec')
        require(all(all(e[k]==first[k] for k in fields) for e in entries),'类型、适用范围、技术标识或关系规则不同，请先核对。')
        merged=dict(first,revision=first['updated_at'],aliases=[],evidence=[])
        seen=set()
        for e in entries:
            if e['origin']=='大模型解析':merged['origin']=e['origin']
            for alias in [e['preferred_name'],*e['aliases']]:
                if alias and alias!=first['preferred_name'] and alias not in merged['aliases']:merged['aliases'].append(alias)
            for ev in e['evidence']:
                s=ev.get('source')
                key=(s['id'],s['version'],s['n'],docs.dump(s.get('target')),s['value']) if s else docs.dump(ev)
                if key not in seen:
                    merged['evidence'].append(ev)
                    seen.add(key)
        merged['definition']='\n'.join(dict.fromkeys(e['definition'] for e in entries if e['definition']))
        for e in entries[1:]:
            self._audit(c,'entry',e['id'],e['version_no'],'merge',dict(into=first['id'],before=e))
            c.execute('DELETE FROM knowledge_entry WHERE id=? AND state=?',(e['id'],'草稿'))
        return merged

    def save_entry(self, body: dict, entry_id: str | None = None, *, merging=False, refresh=None):
        require(isinstance(body,dict),"请检查条目格式。")
        ks.precheck(body)
        with self._lock:
            c = self._conn()
            try:
                c.execute("BEGIN IMMEDIATE")
                if merging:
                    require(body.get('confirmed') is True,'请确认合并草稿。')
                    items_to_merge=body.get('items')
                    body=self._merge_drafts(c,items_to_merge)
                    entry_id=body['id']
                payload=self._entry_payload(body)
                ks.check_entry(payload)
                refs=[x['source'] for x in payload['evidence'] if 'source' in x]
                if refresh:
                    from knowledge_semantic import fingerprint,check_refresh
                    check_refresh(c,body,refresh)
                    receipts=[fingerprint(r) for r in refs if r.get('ai',{}).get('trace')==refresh['trace']]
                    c.execute('INSERT INTO knowledge_semantic VALUES(?,?,?,?)',
                              (refresh['trace'],refresh['document'],refresh['version'],docs.dump(receipts)))
                docs.validate(c,refs)
                ai=[s for s in refs if s.get('ai')]
                if ai:payload['origin']='大模型解析'
                if payload['origin']=='大模型解析':
                    if not entry_id:
                        require(len(ai)==1,'请逐条提交可核验的 AI 提取依据。')
                        require(payload['preferred_name']==ai[0]['ai']['claim'],'请先按原建议生成草稿，再修改名称。')
                        for s in ai:
                            docs.approved(c,s['id'],s['version'])
                            require(c.execute('SELECT MAX(version) FROM knowledge_file WHERE id=?',(s['id'],)).fetchone()[0]==s['version'],'资料已更新，请重新提取。')
                        old=c.execute("""SELECT e.id FROM knowledge_entry e,json_each(e.evidence) ev
                            WHERE json_extract(ev.value,'$.source.id')=? AND json_extract(ev.value,'$.source.version')=?
                            AND json_extract(ev.value,'$.source.n')=? AND json_extract(ev.value,'$.source.target')=json(?) LIMIT 1""",
                            (ai[0]['id'],ai[0]['version'],ai[0]['n'],docs.dump(ai[0]['target']))).fetchone()
                        if old:return dict(id=old[0],reused=True)
                before=None
                if entry_id:
                    current = c.execute(
                        "SELECT * FROM knowledge_entry WHERE id=? ORDER BY version_no DESC LIMIT 1",
                        (entry_id,)).fetchone()
                    if not current:
                        raise ApiError(404, "KNOWLEDGE_NOT_FOUND", "知识条目不存在")
                    if body.get("revision"):
                        require(body["revision"]==current["updated_at"],"其他窗口已修改此版本，请刷新后核对。")
                    before=self._entry(current)
                    if current["origin"]=="大模型解析":
                        for ev in before['evidence']:
                            original=ev.get('source',{})
                            if original.get('ai'):
                                require(any(s['id']==original['id'] and (s.get('ai') or s['version']>original['version'])
                                            for s in refs),'请保留 AI 原文依据或改引该资料的新版原文。')
                        payload["origin"]=current["origin"]
                    require(current["kind"]==payload["kind"],"修订不能改变知识类型。")
                    version = int(current["version_no"])
                    if current["state"] != "草稿":
                        version += 1
                    else:
                        c.execute("DELETE FROM knowledge_entry WHERE id=? AND version_no=?",
                                  (entry_id, version))
                else:
                    entry_id, version = new_id("kn"), 1
                stamp = datetime.now(timezone.utc).isoformat()
                c.execute(
                    "INSERT INTO knowledge_entry VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (entry_id, version, "草稿", payload["kind"], payload["preferred_name"],
                     payload["technical_name"], json.dumps(payload["aliases"], ensure_ascii=False),
                     payload["definition"], payload["system_name"], payload["product_version"],
                     payload["module"], payload["domain"], payload["valid_from"], payload["valid_to"],
                     json.dumps(payload["evidence"], ensure_ascii=False), payload["origin"],
                     stamp, stamp, None, json.dumps(payload["relation_spec"],ensure_ascii=False)))
                details={"origin":payload["origin"]}
                if refresh:details['refresh']=refresh
                if merging:details['merged_from']=[x['id'] for x in items_to_merge[1:]]
                if before:
                    details['previous']={k:before[k] for k in payload if before.get(k)!=payload[k]}
                    details['revision']=before['updated_at']
                self._audit(c, "entry", entry_id, version, "save", details)
                c.commit()
                return self.get_entry(entry_id)
            finally:
                c.close()

    def publish_entry(self, entry_id: str, revision=None, confirmed=False):
        with self._lock:
            c = self._conn()
            try:
                c.execute("BEGIN IMMEDIATE")
                row = c.execute("SELECT * FROM knowledge_entry WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                (entry_id,)).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_NOT_FOUND", "知识条目不存在")
                require(not revision or revision==row["updated_at"],"此版本已被修改，请重新核对。")
                require(row["state"] in ("草稿","已停用","已驳回","待审核"),"请刷新待发布内容条目。")
                e=self._entry(row)
                if e['generation']=='大模型解析':
                    require(confirmed is True and revision==row['updated_at'],'大模型解析条目须人工核对并确认当前版本。')
                ks.check_entry(e)
                ks.require_relation(e)
                docs.validate(c,[x["source"] for x in e["evidence"] if "source" in x],publishing=True)
                require(e["definition"] and any(x["text"].strip() for x in e["evidence"]),"请填写定义和来源依据。")
                if e["kind"] in ("sap_table","sap_field"):
                    require(e["technical_name"] and e["system_name"],"请补全适用系统及技术名称。")
                    for other in ks.candidates(self,e["technical_name"]):
                        require(other["id"]==entry_id or ks.identity(e)!=ks.identity(other),"该系统和产品版本已有同名技术资产，请修订已有条目。")
                if e["kind"]=="term":
                    for other in ks.published_entries(self):
                        if other["id"]!=entry_id and other["kind"]=="term":
                            require(any(e[k].casefold()!=other[k].casefold() for k in ("preferred_name","system_name","product_version","domain")),"同范围已有同名术语，请修订已有条目。")
                if not row["preferred_name"]:
                    raise ApiError(422, "KNOWLEDGE_INVALID", "标准名称不能为空")
                c.execute("UPDATE knowledge_entry SET state='已替代' WHERE id=? AND state='已发布并启用'",
                          (entry_id,))
                c.execute("UPDATE knowledge_entry SET state='已发布并启用', published_at=? WHERE id=? AND version_no=?",
                          (now(), entry_id, row["version_no"]))
                ks.index_entry(c,e)
                self._audit(c, "entry", entry_id, row["version_no"], "publish",dict(generation=e["generation"],human_confirmed=confirmed is True,revision=revision))
                c.commit()
                return self.get_entry(entry_id)
            finally:
                c.close()

    def unpublish_entry(self,entry_id,body):
        from contextlib import closing
        with self._lock,closing(self._conn()) as c,c:
            c.execute('BEGIN IMMEDIATE')
            row=c.execute('SELECT * FROM knowledge_entry WHERE id=? AND state=?',(entry_id,ks.ACTIVE)).fetchone()
            require(row and row['version_no']==body.get('version') and row['updated_at']==body.get('revision'),'发布版本已变化，请刷新。')
            refs={x['name'] for x in ks.links(c) if x['ref'].get('asset_type')=='entry' and x['ref'].get('asset_id')==entry_id and str(x['ref'].get('version'))==str(row['version_no'])}
            require(not refs,'请先解除知识模型引用：'+'、'.join(sorted(refs)))
            c.execute("UPDATE knowledge_entry SET state='已停用',updated_at=? WHERE id=? AND version_no=?",(now(),entry_id,row['version_no']))
            c.execute('DELETE FROM knowledge_label WHERE entry_id=?',(entry_id,))
            self._audit(c,'entry',entry_id,row['version_no'],'unpublish')
            return dict(state='已停用')

    def search(self, body: dict):
        return ks.search(self,body)

    # --------------------------------------------------------------- models
    @staticmethod
    def _model_payload(body):
        name = str(body.get("name") or "").strip()
        if not name:
            raise ApiError(400, "KNOWLEDGE_MODEL_NAME", "知识模型名称不能为空")
        definition = body.get("definition", body)
        if not isinstance(definition, dict):
            raise ApiError(400, "KNOWLEDGE_MODEL_DEFINITION", "知识模型内容必须是对象")
        result = {}
        for key in ("concepts", "properties", "relations", "constraints", "mappings", "references", "sources", "source_required"):
            value = definition.get(key, [])
            if isinstance(value, str):
                value = [x.strip() for x in value.splitlines() if x.strip()]
            if not isinstance(value, list):
                raise ApiError(400, "KNOWLEDGE_MODEL_LIST", f"{key} 必须是数组")
            result[key] = value
        if 'semantics' in definition:
            result['semantics']=definition['semantics']
            try:
                semantic.sections(semantic.K,result,result['semantics'])
            except (KeyError,AttributeError,TypeError,ValueError):
                require(False,'请核对知识模型结构。')
        result['systems']=definition.get('systems',[])
        require(isinstance(result['systems'],list) and all(isinstance(s,dict) for s in result['systems']),'请核对归属系统。')
        for key in ("evidence","change_note"):
            result[key]=str(definition.get(key) or "").strip()
        return {"name": name, "domain": str(body.get("domain") or definition.get("domain") or "").strip(),
                "definition": result, "origin": str(body.get("origin") or "人工创建").strip()}

    @staticmethod
    def validate_model_payload(payload):
        d = payload["definition"]
        concepts = d["concepts"]
        names = []
        errors = []
        if not concepts and not any(p.get('links') or p.get('local') for p in d.get('semantics',{}).values()):
            errors.append(dict(path="concepts",message="请至少填写一个概念或引用一项语义定义"))
        for index, item in enumerate(concepts, 1):
            if isinstance(item, str):
                item = {"name": item}
                concepts[index - 1] = item
            if not isinstance(item, dict) or not str(item.get("name") or "").strip():
                errors.append({"path": f"concepts[{index}]", "message": "概念名称不能为空"})
                continue
            name = str(item["name"]).strip()
            if name in names:
                errors.append({"path": f"concepts[{index}]", "message": "概念名称重复"})
            names.append(name)
        for index, item in enumerate(d["relations"], 1):
            if isinstance(item, str):
                parts = [x.strip() for x in item.split("|")]
                item = {"subject": parts[0] if parts else "", "predicate": parts[1] if len(parts) > 1 else "",
                        "object": parts[2] if len(parts) > 2 else "", "cardinality": parts[3] if len(parts) > 3 else ""}
                d["relations"][index - 1] = item
            if not isinstance(item, dict):
                errors.append({"path": f"relations[{index}]", "message": "关系必须是对象"})
                continue
            for side in ("subject", "object"):
                if item.get(side) not in names:
                    errors.append({"path": f"relations[{index}].{side}", "message": "关系端点必须引用已定义概念"})
            if not item.get("predicate"):
                errors.append({"path": f"relations[{index}].predicate", "message": "关系名称不能为空"})
            if item.get("cardinality") not in ks.CARDINALITIES:
                errors.append({"path": f"relations[{index}].cardinality", "message": "关系基数仅支持 1:1、1:N、N:1、N:M"})
        ks.structural_checks(d,names,errors)
        for index, m in enumerate(d["mappings"],1):
            if not isinstance(m,dict) or m.get("concept") not in names or not all(m.get(k) for k in ("system","table","field")):
                errors.append(dict(path=f"mappings[{index}]",message="请指定已定义的概念、系统、表和字段"))
        for index, ref in enumerate(d["references"], 1):
            if not isinstance(ref,dict) or not ref.get("asset_id") or not ref.get("asset_type"):
                errors.append(dict(path=f"references[{index}]",message="请选择有效资产"))
            if isinstance(ref, dict) and ref.get("status") == "草稿":
                errors.append({"path": f"references[{index}]", "message": "知识模型不能引用草稿资产"})
            if isinstance(ref, dict) and ref.get("asset_id") and not ref.get("version"):
                errors.append({"path": f"references[{index}].version", "message": "跨模型引用必须锁定版本"})
        return {"ok": not errors, "errors": errors, "summary": f"{len(errors)} 个问题" if errors else "校验通过"}

    def list_models(self):
        with self._lock:
            c = self._conn()
            try:
                rows = c.execute(
                    "SELECT * FROM knowledge_model x WHERE x.version_no=(SELECT MAX(y.version_no) FROM knowledge_model y WHERE y.id=x.id) "
                    "ORDER BY x.updated_at DESC, x.id DESC").fetchall()
                out = []
                for row in rows:
                    item = self._model(row)
                    item["counts"] = {k: len(item["definition"].get(k, []))
                                      for k in ("concepts", "properties", "relations", "constraints", "mappings")}
                    out.append(item)
                return out
            finally:
                c.close()

    def get_model(self, model_id: str, version_no=None):
        with self._lock:
            c = self._conn()
            try:
                if version_no is None:
                    row = c.execute("SELECT * FROM knowledge_model WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                    (model_id,)).fetchone()
                else:
                    row = c.execute("SELECT * FROM knowledge_model WHERE id=? AND version_no=?",
                                    (model_id, int(version_no))).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_MODEL_NOT_FOUND", "知识模型不存在")
                item = self._model(row)
                item["validation"] = self.validate_model_payload({"definition": item["definition"]})
                return item
            finally:
                c.close()

    def save_model(self, body: dict, model_id: str | None = None):
        require(isinstance(body,dict),"请检查模型格式。")
        ks.precheck(body)
        payload = self._model_payload(body)
        validation = self.validate_model_payload(payload)
        with self._lock:
            c = self._conn()
            try:
                c.execute("BEGIN IMMEDIATE")
                previous = {}
                self.verify(payload["definition"],model_id)
                if model_id:
                    current = c.execute("SELECT * FROM knowledge_model WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                        (model_id,)).fetchone()
                    if not current:
                        raise ApiError(404, "KNOWLEDGE_MODEL_NOT_FOUND", "知识模型不存在")
                    previous=self._model(current)["definition"]
                    if body.get("revision"):
                        require(body["revision"]==current["updated_at"],"其他窗口已修改此版本，请刷新后核对。")
                    version = int(current["version_no"])
                    if current["state"] != "草稿":
                        version += 1
                    else:
                        c.execute("DELETE FROM knowledge_model WHERE id=? AND version_no=?", (model_id, version))
                else:
                    model_id, version = new_id("km"), 1
                chosen=payload['definition']['systems']
                rows=docs.resolve_systems(c,[s.get('id') for s in chosen],required=False)
                old={s['id']:s.get('node_id') for s in previous.get('systems',[])}
                payload['definition']['systems']=[dict(s,node_id=old.get(s['id'])) for s in rows]
                spec=payload["definition"].get('semantics',{})
                before=semantic.native(semantic.K,payload["definition"]) if spec else {}
                d=nodes.identify(payload["definition"],model_id,version,previous)
                if spec:
                    after=semantic.native(semantic.K,d)
                    for group,part in spec.items():
                        changes={x['key']:y['key'] for x,y in zip(before[group],after[group])}
                        for link in part.get('links',[]):
                            if link.get('bind') in changes:
                                link['bind']=changes[link['bind']]
                    semantic.validate(self,semantic.K,d,spec)
                docs.validate(c,d["sources"],d)
                nodes.normalize_sources(d)
                stamp = datetime.now(timezone.utc).isoformat()
                c.execute("INSERT INTO knowledge_model VALUES(?,?,?,?,?,?,?,?,?,?)",
                          (model_id, version, "草稿", payload["name"], payload["domain"],
                           json.dumps(payload["definition"], ensure_ascii=False), payload["origin"],
                           stamp, stamp, None))
                self._audit(c, "model", model_id, version, "save", {"validation": validation})
                c.commit()
                return self.get_model(model_id)
            finally:
                c.close()

    def verify(self,d,uid):
        ks.verify_refs(self,d,uid)
        if d.get('semantics'):
            semantic.validate(self,semantic.K,d,d['semantics'])
        require(all(isinstance(r,dict) for r in d.get("references",[])),"引用必须从已发布目录选择。")
        if d.get("mappings"):
            tables=self.source_catalog()["tables"]
            for m in d["mappings"]:
                require(isinstance(m,dict),"请检查映射格式。")
                matches=[t for t in tables if t["enabled"] and t["source_name"]==m.get("system") and t["table_name"]==m.get("table")
                         and any(f["technical_name"]==m.get("field") for f in t["fields"])]
                require(len(matches)==1,"映射需要唯一、已启用的源表字段，请核对系统、表和字段。")
                t=matches[0]
                require(m.get("table_id",t["id"])==t["id"] and m.get("version",t["version"])==t["version"],"映射版本已变化，请重新选择字段。")
                m.update(table_id=t["id"],version=t["version"])

    def publish_model(self, model_id: str, revision=None):
        with self._lock:
            c = self._conn()
            try:
                c.execute("BEGIN IMMEDIATE")
                row = c.execute("SELECT * FROM knowledge_model WHERE id=? ORDER BY version_no DESC LIMIT 1",
                                (model_id,)).fetchone()
                if not row:
                    raise ApiError(404, "KNOWLEDGE_MODEL_NOT_FOUND", "知识模型不存在")
                require(not revision or revision==row["updated_at"],"此版本已被修改，请重新核对。")
                require(row["state"]=="草稿","仅可发布草稿，请刷新目录。")
                payload = {"definition": _json(row["definition"], {})}
                docs.validate(c,payload["definition"].get("sources",[]),payload["definition"],publishing=True)
                self.verify(payload["definition"],model_id)
                validation = self.validate_model_payload(payload)
                if not validation["ok"]:
                    raise ApiError(422, "KNOWLEDGE_MODEL_INVALID", "知识模型校验未通过", validation)
                definition=payload["definition"]
                nodes.validate_terms(c,definition,model_id)
                library.inherit(c,model_id,row["version_no"],definition)
                require(definition.get("sources") or definition.get("evidence") or definition["mappings"] or list(ks.references(definition)) or any(p.get("links") for p in definition.get("semantics",{}).values()),"请填写模型依据或选择已发布的来源。")
                require(row["version_no"]==1 or definition.get("change_note"),"请填写修订说明。")
                c.execute("UPDATE knowledge_model SET state='已替代' WHERE id=? AND state='已发布并启用'", (model_id,))
                c.execute("UPDATE knowledge_model SET state='已发布并启用', published_at=? WHERE id=? AND version_no=?",
                          (now(), model_id, row["version_no"]))
                self._audit(c, "model", model_id, row["version_no"], "publish", validation)
                c.commit()
                return self.get_model(model_id)
            finally:
                c.close()

    # ----------------------------------------------------------- source catalog
    def source_catalog(self):
        if not self.store:
            return {"tables": []}
        sources = {x["id"]: x for x in self.store.list_sources()}
        tables = []
        for table in self.store.list_tables():
            source = sources.get(table["source_id"], {})
            fields = []
            mapping = table.get("mapping") or []
            for item in mapping:
                fields.append({"technical_name": item.get("raw", ""), "label": item.get("label", ""),
                               "source_key": item.get("raw") in (item.get("source_keys") or []), "field_type":item.get("type",""), "role": item.get("role", "普通属性"), "status": item.get("status", "")})
            tables.append({"id": table["id"], "source_id": table["source_id"],
                           "source_name": source.get("name", ""), "kind": source.get("kind", ""),
                           "table_name": table.get("table_name", ""), "origin": table.get("origin", ""),
                           "enabled": bool(table.get("enabled")), "fields": fields,
                           "version": table.get("mapping_version"), "mapping_status": table.get("mapping_status", "")})
        return {"tables": tables, "count": len(tables)}

    def catalog(self,compact=False):
        from knowledge_actions import COLUMNS
        sources=[dict(id=s['id'],name=s['name']) for s in self.store.list_sources() if s['kind']=='SAP'] if self.store else []
        from contextlib import closing
        with closing(self._conn()) as db:systems=docs.systems(db)
        return {"systems":systems,"document_page":docs.limit("document_page"),"join_types":ks.JOIN_TYPES,"cardinalities":ks.CARDINALITIES,"value_types":ks.VALUE_TYPES,"rule_types":ks.RULE_TYPES,"columns":list(COLUMNS),"sources":sources,"kinds": ks.KINDS, "entry_kinds": list(ENTRY_KINDS), "entry_states": list(ENTRY_STATES),
                "entries": [] if compact else self.list_entries(), "models": [] if compact else self.list_models(),
                "source_catalog": self.source_catalog()}

    def published_assets(self,handler):
        return ks.assets(self)

    def history(self,kind,uid,version=None):
        table,decode=("knowledge_entry",self._entry) if kind=="entries" else ("knowledge_model",self._model)
        with closing(self._conn()) as db:
            rows=[decode(x) for x in db.execute(f"SELECT * FROM {table} WHERE id=? ORDER BY version_no DESC",(uid,))]
        with closing(self._conn()) as db:
            events=db.execute("SELECT version_no,action,created_at,details FROM knowledge_audit WHERE asset_id=? ORDER BY rowid",(uid,)).fetchall()
        for item in rows:
            item["audit"]=[dict(action=r[1],time=r[2],actor=json.loads(r[3]).get("actor","")) for r in events if r[0]==item["version_no"]]
        if version is None:return dict(versions=rows)
        for item in rows:
            if str(item["version_no"])==version:return item
        raise ApiError(404,"VERSION_NOT_FOUND","未找到该版本。")


def service(handler, method: str, path: str, query: str = ""):
    engine: KnowledgeEngine = handler.knowledge
    parts = [x for x in path.split("/") if x]
    seg = parts[2:]
    if method=="GET" and len(seg)==4 and seg[0]=="semantic-sections":
        return semantic.published(engine,{'knowledge':semantic.K,'business':semantic.B}.get(seg[1]),seg[2],seg[3])
    if method=="POST" and seg==["semantic-sections"]:
        return semantic.preview(engine,handler._read_json())
    if method=="POST" and len(seg)==2 and seg[0]=="library":
        return library.service(engine,seg[1],handler._read_json())
    if method=="POST" and seg==["model-evidence"]:
        return docs.lookup(engine,handler._read_json())
    if method=='POST' and len(seg)==3 and seg[0]=='entries' and seg[2]=='unpublish':
        return engine.unpublish_entry(seg[1],handler._read_json())
    if method=="POST" and len(seg)==2 and seg[0]=="documents":
        return docs.service(engine,seg[1],handler._read_json())
    if method=="GET" and len(seg) in (3,4) and seg[0] in ("entries","models") and seg[2]=="versions":
        return engine.history(seg[0],seg[1],seg[3] if len(seg)==4 else None)
    if method=="POST" and seg in (["resolve"],["feedback"],["import"],["verify"]):
        import knowledge_actions
        return knowledge_actions.run(handler,seg[0],handler._read_json())
    if method == "GET" and seg == ["catalog"]:
        return engine.catalog(compact=parse_qs(query).get("compact")==["1"])
    if method == "GET" and seg == ["source-catalog"]:
        return engine.source_catalog()
    if method=="POST" and len(seg)==2 and seg[0]=="pages":
        return pages.service(engine,seg[1],handler._read_json())
    if method == "GET" and seg == ["assets"]:
        if parse_qs(query).get("compact")==["1"]:
            return ks.assets(engine,compact=True)
        return engine.published_assets(handler)
    if method == "POST" and seg == ["search"]:
        return engine.search(handler._read_json())
    if method == "GET" and seg == ["entries"]:
        qs = parse_qs(query)
        return {"entries": engine.list_entries(qs.get("q", [""])[0], qs.get("kind", [""])[0],
                                               qs.get("state", [""])[0])}
    if method=="POST" and seg==["entries","merge"]:
        return engine.save_entry(handler._read_json(),merging=True)
    if method == "POST" and seg == ["entries"]:
        return engine.save_entry(handler._read_json())
    if len(seg) == 2 and seg[0] == "entries":
        if method == "GET":
            return engine.get_entry(seg[1])
        if method == "PUT":
            return engine.save_entry(handler._read_json(), seg[1])
    if len(seg) == 3 and seg[0] == "entries" and seg[2] == "publish" and method == "POST":
        body=handler._read_json()
        return engine.publish_entry(seg[1],body.get("revision"),body.get("human_confirmed"))
    if method == "GET" and seg == ["models"]:
        return {"models": engine.list_models()}
    if method == "POST" and seg == ["models"]:
        return engine.save_model(handler._read_json())
    if len(seg) == 2 and seg[0] == "models":
        if method == "GET":
            return engine.get_model(seg[1])
        if method == "PUT":
            return engine.save_model(handler._read_json(), seg[1])
    if len(seg) == 3 and seg[0] == "models" and seg[2] == "publish" and method == "POST":
        return engine.publish_model(seg[1],handler._read_json().get("revision"))
    raise ApiError(404, "NOT_FOUND", "知识库接口不存在")
