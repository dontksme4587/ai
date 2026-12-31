"""Versioned capability governance. Provider I/O runs outside SQLite transactions."""
import re
import hashlib
import hmac
import os
import importlib
from urllib.parse import urlsplit
from contextlib import contextmanager
import json
import sqlite3
import time
import uuid
from contextlib import closing
from pathlib import Path

import capability_registry
import capability_relational
import fetch_methods
from engine import ApiError


def require(condition, message, code="INVALID_REQUEST", status=422):
    if not condition:
        raise ApiError(status, code, message)


def _now():
    return int(time.time())


def _json(value):
    return json.dumps(value if value is not None else {}, ensure_ascii=False, sort_keys=True)


def _decode(value):
    try:
        return json.loads(value or "{}")
    except (TypeError, ValueError):
        return {}


def _db_path(handler_or_path):
    if hasattr(handler_or_path, "engine"):
        return Path(handler_or_path.engine.data_dir) / "coordination.sqlite"
    return Path(handler_or_path)


def connect(handler_or_path):
    db = sqlite3.connect(_db_path(handler_or_path), timeout=8)
    db.row_factory = sqlite3.Row
    return db


def _audit(db, action, entity_type, entity_id, version, reason=""):
    db.execute(
        "INSERT INTO cc_audit(id,action,entity_type,entity_id,version,reason,stamp) VALUES(?,?,?,?,?,?,?)",
        (uuid.uuid4().hex, action, entity_type, entity_id, int(version or 0), reason, _now()),
    )


def init(handler_or_path):
    """Create governance tables and seed only platform-owned capabilities."""
    with closing(connect(handler_or_path)) as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS cc_config(kind TEXT, id TEXT, payload TEXT NOT NULL, PRIMARY KEY(kind,id));
            CREATE TABLE IF NOT EXISTS cc_providers(
              id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
              description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
              version INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cc_instances(
              id TEXT PRIMARY KEY, provider_id TEXT NOT NULL, name TEXT NOT NULL,
              environment TEXT NOT NULL DEFAULT '', endpoint_ref TEXT NOT NULL DEFAULT '',
              status TEXT NOT NULL, health TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
              FOREIGN KEY(provider_id) REFERENCES cc_providers(id)
            );
            CREATE TABLE IF NOT EXISTS cc_capabilities(
              id TEXT NOT NULL, version INTEGER NOT NULL, standard_id TEXT NOT NULL,
              name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
              state TEXT NOT NULL, contract TEXT NOT NULL DEFAULT '{}', adapter TEXT NOT NULL DEFAULT '',
              external_write INTEGER NOT NULL DEFAULT 0, registration TEXT NOT NULL DEFAULT 'manual',
              created INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(id,version)
            );
            CREATE TABLE IF NOT EXISTS cc_routes(
              id TEXT PRIMARY KEY, standard_id TEXT NOT NULL, capability_id TEXT NOT NULL,
              capability_version INTEGER NOT NULL, instance_id TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 100,
              conditions TEXT NOT NULL DEFAULT '{}', state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cc_tests(
              id TEXT PRIMARY KEY, capability_id TEXT NOT NULL, capability_version INTEGER NOT NULL,
              instance_id TEXT, mode TEXT NOT NULL, status TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '{}',
              created INTEGER NOT NULL, expires INTEGER
            );
            CREATE TABLE IF NOT EXISTS cc_audit(
              id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
              version INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '', stamp INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS cc_routes_lookup ON cc_routes(standard_id,state,priority);
            CREATE INDEX IF NOT EXISTS cc_tests_lookup ON cc_tests(capability_id,capability_version,status,created);
            """
        )
        db.execute("BEGIN IMMEDIATE")
        stamp = _now()
        db.execute("INSERT OR IGNORE INTO cc_providers VALUES('platform','企业 AI 平台','local','','active',1,?,?)",(stamp,stamp))
        db.execute("INSERT OR IGNORE INTO cc_instances VALUES('platform','platform','本机服务','local','','active','unknown',?,?)",(stamp,stamp))
        if not get(db,'schema','admission'):
            # Old client-supplied test rows and health flags are history, never admission.
            db.execute("UPDATE cc_instances SET health='unknown'")
            db.execute("UPDATE cc_capabilities SET state='pending' WHERE registration!='builtin' AND state='published'")
            db.execute("UPDATE cc_routes SET state='disabled'")
            put(db,'schema','admission',dict(rev=2))
        platform_items = list(capability_registry.records())
        if hasattr(handler_or_path, "engine"):
            method_items = fetch_methods.catalog(handler_or_path.engine.data_dir).get("items", [])
            for method in method_items:
                platform_items.append({
                    "capability_id": method["code"], "name": method["name"],
                    "usage": method.get("usage", ""), "implemented": bool(method.get("adapter")),
                    "adapter": method.get("adapter", ""), "external_write": False,
                    "contract_version": 1,
                })
        # Reconcile the platform catalog only when its definitions change.
        digest = hashlib.sha256(_json(platform_items).encode()).hexdigest()
        if get(db,'schema','registry').get('digest')==digest:
            db.commit()
            return
        for item in platform_items:
            exists = db.execute(
                "SELECT 1 FROM cc_capabilities WHERE id=? AND version=1", (item["capability_id"],)
            ).fetchone()
            if exists:
                if item['capability_id']=='KNOWLEDGE.OCR' and item['implemented']:
                    db.execute("UPDATE cc_capabilities SET state='published' WHERE registration='builtin' AND state='pending' AND id='KNOWLEDGE.OCR' AND adapter='knowledge_ocr'")
                db.execute("UPDATE cc_capabilities SET category=?,adapter=?,description=? WHERE id=? AND version=1 AND registration='builtin'",
                           (item.get('category','取数方式'),item.get('adapter') or '',item.get('usage',''),item['capability_id']))
                continue
            state = "published" if item["implemented"] else "pending"
            db.execute(
                """INSERT INTO cc_capabilities
                   (id,version,standard_id,name,description,category,state,contract,adapter,external_write,registration,created,updated)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    item["capability_id"], 1, item["capability_id"], item["name"], item.get("usage", ""),
                    item.get("category","取数方式"), state, _json({"contract_version": item.get("contract_version", 1)}),
                    item.get("adapter") or "", int(bool(item.get("external_write"))), "builtin", stamp, stamp,
                ),
            )
            _audit(db, "seed", "capability", item["capability_id"], 1, "平台内置能力登记")
        put(db,'schema','registry',dict(digest=digest))
        db.commit()


def _row_cap(row):
    d = dict(row)
    d["contract"] = _decode(d.get("contract"))
    d["external_write"] = bool(d.get("external_write"))
    return d



POLICY = json.loads((Path(__file__).resolve().parents[1]/'config/capability_center.json').read_text(encoding='utf8'))
CATALOG = dict(meaning='读取取数方式目录',scope='当前平台',unit='条',inputs={},
               outputs={'items':'array','revision':'integer'},errors=['UNAVAILABLE'],version=1)
TYPES = dict(string=str, integer=int, number=(float,int), boolean=bool, array=list, object=dict)
SAFE = re.compile(r'^[\w.-]{1,120}$')
SENSITIVE = re.compile(r'password|secret|token|authorization|api[_-]?key|cookie|密钥|密码|凭证',re.I)
SESSION = uuid.uuid4().hex

def get(db,kind,key):
    r=db.execute('SELECT payload FROM cc_config WHERE kind=? AND id=?',(kind,key)).fetchone()
    return json.loads(r[0]) if r else {}

def put(db,kind,key,value):
    db.execute('INSERT OR REPLACE INTO cc_config VALUES(?,?,?)',(kind,key,_json(value)))

def records(db,kind):
    return [json.loads(r[0]) for r in db.execute('SELECT payload FROM cc_config WHERE kind=? ORDER BY rowid DESC',(kind,))]

def text(b,k,optional=False):
    x=b.get(k,'')
    require(isinstance(x,str) and len(x)<=500 and (optional or x.strip()),'请检查 '+k+'，不能为空或过长。')
    return x.strip()

def ident(b,k='id'):
    x=text(b,k)
    require(SAFE.fullmatch(x) and x not in ('.','..'),'编号仅支持文字、数字、点、横线和下划线。')
    return x

def version(b,k='version'):
    v=b.get(k,1)
    require(type(v) is int and 0<v<=2147483647,'版本号须为正整数。')
    return v

def one(db,sql,*args):
    r=db.execute(sql,args).fetchone()
    require(r,'对象或版本不存在，请刷新。','NOT_FOUND',404)
    return dict(r)

def cap(db,cid,v):
    return _row_cap(one(db,'SELECT * FROM cc_capabilities WHERE id=? AND version=?',cid,v))

def key(cid,v,iid):
    return f'{cid}@{v}@{iid}'

@contextmanager
def txn(h):
    with closing(connect(h)) as db:
        db.execute('BEGIN IMMEDIATE')
        with db:
            yield db

def clean(value):
    if isinstance(value,dict):
        for k,v in value.items():
            require(not SENSITIVE.search(k),'请只填写凭据引用，禁止提交密钥。')
            clean(v)
    elif isinstance(value,list):
        for x in value: clean(x)
    elif isinstance(value,str):
        require(not re.search(r'(?i)bearer\s|://[^/]*@|(?:password|token|secret|api_key)=',value),'请移除敏感值。')

def valid_contract(c):
    require(isinstance(c,dict),'契约必须为 JSON 对象。')
    for k in ('meaning','scope','unit'): text(c,k)
    version(c)
    require(isinstance(c.get('errors'),list) and c['errors'] and all(isinstance(x,str) and x for x in c['errors']),'请声明错误码。')
    for k in ('inputs','outputs'):
        m=c.get(k)
        require(isinstance(m,dict) and (m or k=='inputs') and all(SAFE.fullmatch(f) and isinstance(t,str) and t in TYPES for f,t in m.items()),'请核对输入、输出字段及类型。')
        mapping=c.get(k+'_map',{})
        require(isinstance(mapping,dict) and set(mapping)<=set(m) and all(isinstance(x,str) and SAFE.fullmatch(x) for x in mapping.values())
                and len({mapping.get(f,f) for f in m})==len(m),'字段映射缺失或重复。')

def signature(c):
    return {k:c['contract'].get(k) for k in ('version','meaning','scope','unit','inputs','outputs','errors')} | {'write':c['external_write']}

def typed(schema,values,exact=True):
    require(isinstance(values,dict) and (not exact or set(values)==set(schema)) and all(
        k in values and isinstance(values[k],TYPES[t]) and (t=='boolean' or type(values[k])!=bool) for k,t in schema.items()),
        '输入或返回字段与契约不符。','CONTRACT_MISMATCH')

def refs(db,cid,v=None,iid=None):
    found=[]
    affected=set()
    def match(code,rev):
        return code==cid and (v is None or rev==v)
    def target_ref(x):
        return match(x.get('method_code',x.get('capability_id')),x.get('capability_version',1)) and (
            not iid or x.get('instance_id')==iid)
    for r in routes(db):
        if any(target_ref(t) for t in (r,r.get('backup')) if t):
            affected.add((r['standard_id'],r['standard_version']))
        elif iid or not match(r['standard_id'],r['standard_version']):
            continue
        found.append(dict(kind='route',id=r['id'],version=r['revision'],status=r['state'],readonly=True))
    for b in records(db,'binding'):
        if match(b['id'],b['version']) and (not iid or b['instance_id']==iid):
            found.append(dict(kind='instance',id=b['instance_id'],version=b['version'],status='bound',auth_id=b['auth_id']))
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='resources'").fetchone():
        for r in db.execute("SELECT kind,id,version,status,config FROM resources"):
            cfg=json.loads(r['config'])
            links=cfg.get('pin',{}).get('bindings',[])+cfg.get('capability_refs',[])
            spec=cfg.get('target') or {}
            if isinstance(spec,dict) and spec.get('kind')=='capability' and 'id' in spec and 'version' in spec:
                links.append(dict(capability_id=spec['id'],capability_version=spec['version'],instance_id=spec.get('instance_id')))
            row={k:r[k] for k in ('kind','id','version','status')}
            if any(target_ref(x) for x in links):
                primary=(cfg.get('capability_refs') or [{}])[0]
                row['readonly']=r['kind'] not in ('cap_flow','cap_task','strategy') or r['status']!='active' or not target_ref(primary)
                found.append(row)
            else:
                for item in links:
                    if not item.get('instance_id') and (item.get('capability_id'),item.get('capability_version')) in affected:
                        found.append(dict(row,via=item['capability_id'],readonly=True))
                        break
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='strategy_adoptions'").fetchone():
        for r in db.execute("SELECT adoption_id,strategy_version,status,body FROM strategy_adoptions WHERE status!='failed'"):
            ref=json.loads(r['body']).get('writeCapability') or {}
            if match(ref.get('id'),ref.get('version')) and (not iid or ref.get('instance_id')==iid):
                found.append(dict(kind='strategy_adoption',id=r['adoption_id'],version=r['strategy_version'],
                                  status=r['status'],instance_id=ref.get('instance_id'),readonly=True))
    return found

def impact(h,cid,v=None,iid=None,aid=None):
    init(h)
    with closing(connect(h)) as db:
        if aid is not None:
            require(iid and v and get(db,'binding',key(cid,v,iid)).get('auth_id')==aid,'认证绑定已变化，请刷新。')
        found=refs(db,cid,v,iid)
        rows=[_row_cap(r) for r in db.execute('SELECT * FROM cc_capabilities WHERE id=? ORDER BY version DESC',(cid,))]
        target=next((r for r in rows if v is None or r['version']==v),None)
        require(target,'能力版本不存在。')
        prior=next((r for r in rows if r['version']<target['version']),None)
        diff=[k for k,x in signature(target).items() if prior and signature(prior)[k]!=x]
        return dict(capability_id=cid,references=found,differences=diff,
                    previous=prior and prior['version'],previous_refs=refs(db,cid,prior['version'],iid) if prior else [],
                    deletable=not found and target['state']=='draft' and target['registration']!='builtin',
                    coverage='本机资源引用、自动化任务及模板、策略采纳、路由和实例绑定。间接引用为可能影响，外部系统和未登记引用未核实')

def routes(db):
    result=[]
    for row in db.execute('SELECT * FROM cc_routes ORDER BY priority,rowid'):
        r=dict(row)
        r['conditions']=json.loads(r['conditions'])
        result.append(dict(r,**(get(db,'route',r['id']) or dict(revision=1,standard_version=1))))
    return result

def prevent_replay(db,cid,v,iid):
    waiting=db.execute("SELECT 1 FROM cc_tests WHERE capability_id=? AND capability_version=? AND instance_id=? AND status IN ('running','unknown') LIMIT 1",(cid,v,iid)).fetchone()
    require(not waiting,'实例测试尚未核实。','REVIEW_REQUIRED',409)
    for row in db.execute("SELECT payload FROM cc_config WHERE kind='call' AND json_extract(payload,'$.status') IN ('running','unknown')"):
        x=json.loads(row[0])
        if x['status'] in ('running','unknown') and any((a['capability_id'],a['capability_version'],a['instance_id'])==(cid,v,iid) for a in x['attempts'] if a.get('status')!='blocked'):
            raise ApiError(409,'REVIEW_REQUIRED','实例调用未核实，请先核对原回执。')

def available(db,c,iid,testing=False):
    prevent_replay(db,c['id'],c['version'],iid)
    inst=one(db,'SELECT * FROM cc_instances WHERE id=?',iid)
    provider=one(db,'SELECT * FROM cc_providers WHERE id=?',inst['provider_id'])
    require(inst['status']==provider['status']=='active','提供方或实例未启用。','TARGET_UNAVAILABLE',409)
    require(testing or c['state']=='published','能力未发布或已停用。','TARGET_UNAVAILABLE',409)
    b=get(db,'binding',key(c['id'],c['version'],iid))
    require(b,'未绑定此实例。','NOT_BOUND',409)
    auth=get(db,'auth',b['auth_id']) if b['auth_id'] else {}
    if b['auth_id']:
        require(auth and auth['instance_id']==iid and auth['enabled'],'认证已失效。','AUTH_DISABLED',409)
    if c['adapter']=='relational':capability_relational.resolve(POLICY,c['contract'])
    if c['adapter']=='https' and c['contract'].get('method')=='POST' and '{' not in c['contract']['path']:
        require(approved_read(inst['endpoint_ref'],c['contract']['path']),'只读 POST 未批准或已撤销。','ORIGIN_DENIED',403)
    if not testing:
        record=db.execute("SELECT * FROM cc_tests WHERE id=? AND capability_id=? AND capability_version=? AND instance_id=? AND status='passed' AND expires>?",
                          (b.get('test_id'),c['id'],c['version'],iid,_now())).fetchone()
        proof=_decode(record['evidence']) if record else {}
        require(proof.get('admission') is True and proof.get('auth_id')==auth.get('id') and proof.get('auth_version')==auth.get('revision'),
                '测试证据已失效，请重新测试。','EVIDENCE_EXPIRED',409)
        if c['external_write']:
            import automation_io
            from capability_openapi import fingerprint
            require(proof.get('write_policy')==fingerprint(automation_io.rule(c,inst,auth)),'写入批准已变化，须重新复验。')
        require(inst['health'] in ('healthy','degraded') and b.get('expires',0)>_now() and b.get('health')=='healthy'
                and (not auth or auth.get('health')=='healthy'),'连接、认证或测试证据待复验。','TARGET_UNAVAILABLE',409)
    return inst,b,auth

def target(db,r):
    c=cap(db,r['capability_id'],r['capability_version'])
    inst,b,auth=available(db,c,r['instance_id'])
    return dict(capability_id=c['id'],capability_version=c['version'],instance_id=inst['id'],provider_id=inst['provider_id'],
                auth_id=b['auth_id'],auth_version=auth.get('revision'),contract_version=c['contract'].get('version',1))

def resolve(db,body):
    sid=ident(body,'standard_id')
    sv=version(body,'standard_version')
    params=body.get('params',{})
    require(isinstance(params,dict),'路由参数必须是 JSON 对象。')
    if body.get('instance_id'):
        row=dict(id=None,revision=None,capability_id=sid,capability_version=sv,instance_id=ident(body,'instance_id'))
    else:
        row=next((r for r in routes(db) if r['state']=='active' and r['standard_id']==sid and r['standard_version']==sv
                  and all(k in params and _json(params[k])==_json(x) for k,x in r['conditions'].items())),None)
    if not row: return dict(status='no_match',code='NO_MATCH')
    base=dict(route=row,standard_id=sid,standard_version=sv)
    if cap(db,sid,sv)['state']!='published':
        return dict(base,status='unavailable',code='TARGET_UNAVAILABLE',reason='标准能力已停用')
    try:
        chosen=dict(base,status='matched',code='OK',target=target(db,row))
        if row.get('backup'):
            try: chosen['standby']=target(db,row['backup'])
            except ApiError: pass
        return chosen
    except ApiError as error:
        if error.code!='REVIEW_REQUIRED' and row.get('backup') and not body.get('unknown') and not cap(db,sid,sv)['external_write']:
            try:
                return dict(base,status='fallback',code='OK',target=target(db,row['backup']),reason=error.code)
            except ApiError: pass
        return dict(base,status='unavailable',code='TARGET_UNAVAILABLE',reason=error.code)

_PREVIEW_KEY=os.urandom(32)

def confirmation(db,body,choice,owner,until):
    # Operation and trace uniqueness are enforced when reserving the call in txn().
    targets=[]
    for slot in ('target','standby'):
        t=choice.get(slot)
        if not t: continue
        cid,v,iid=t['capability_id'],t['capability_version'],t['instance_id']
        binding=get(db,'binding',key(cid,v,iid))
        instance=one(db,'SELECT endpoint_ref,environment FROM cc_instances WHERE id=?',iid)
        targets.append([cap(db,cid,v)['contract'],binding.get('test_id'),dict(instance)])
    payload=[ident(body,'operation_id'),ident(body,'trace_id'),owner,until,choice,targets,
             body.get('instance_id') or None,body.get('params',{}),body.get('inputs',{})]
    return hmac.digest(_PREVIEW_KEY,_json(payload).encode(),'sha256').hex()

def route_preview(h,body):
    init(h)
    with closing(connect(h)) as db:
        db.execute('BEGIN')
        choice=resolve(db,body)
        if choice['code']!='OK' or not body.get('operation_id'): return choice
        clean(body)
        until=_now()+300
        return dict(choice,expires_at=until,confirmation=confirmation(db,body,choice,body.get('owner'),until))

def verify_preview(db,b,selection,flow):
    expected=b.get('expected')
    require(isinstance(expected,dict),'请先预览。','STALE_TARGET',409)
    choice=dict(expected)
    proof=choice.pop('confirmation',None)
    until=choice.pop('expires_at',None)
    owner=dict(kind=flow.get('owner_kind','cap_flow'),id=flow['id'],version=flow['version']) if flow else None
    require(choice==selection and type(until) is int and until>_now() and isinstance(proof,str)
            and proof.isascii() and hmac.compare_digest(proof,confirmation(db,b,selection,owner,until)),
            '预览过期或请求内容、目标已变化，请重新预览。','STALE_TARGET',409)

def check_directory(directory,ids):
    from types import SimpleNamespace
    check_pin(SimpleNamespace(engine=SimpleNamespace(data_dir=directory)),dict(bindings=[dict(method_code=x) for x in ids]))

def check_pin(h,pin):
    with closing(connect(h)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='cc_capabilities'").fetchone():
            init(h)
        for x in pin['bindings']:
            c=cap(db,x['method_code'],x.get('capability_version',1))
            require(c['registration']=='builtin' and c['state']=='published' and c['adapter'],
                    c['name']+' 在能力中心未准入。','CAPABILITY_DISABLED',409)

def check_builtin(h,cid):
    check_pin(h,dict(bindings=[dict(method_code=cid)]))


def register(db,b,origin='manual'):
    cid=ident(b)
    old=db.execute('SELECT * FROM cc_capabilities WHERE id=? ORDER BY version DESC LIMIT 1',(cid,)).fetchone()
    require(not old or (old['registration']!='builtin' and b.get('previous')==old['version'] and old['state']!='draft'),
            '能力编号已存在或已有草稿，请核对版本。','DUPLICATE',409)
    v=old['version']+1 if old else 1
    require(version(b) == v or 'version' not in b,'不允许跳过版本。')
    adapter=text(b,'adapter')
    require(adapter in ('catalog','relational','https','standard','write'),'未登记的适配器。')
    c=b.get('contract')
    if origin not in ('openapi','discovery'):
        valid_contract(c)
        if adapter=='relational': capability_relational.resolve(POLICY,c,freeze=True)
        if adapter=='catalog': require(c==CATALOG,'本地目录契约必须与目录服务一致。')
    sid=ident(b,'standard_id') if b.get('standard_id') else cid
    require(sid==cid or db.execute('SELECT 1 FROM cc_capabilities WHERE id=?',(sid,)).fetchone(),'请先登记标准能力。')
    now=_now()
    db.execute('INSERT INTO cc_capabilities VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
               (cid,v,sid,text(b,'name'),text(b,'description',True),text(b,'category',True) or '扩展能力','draft',
                _json(c),adapter,int(adapter=='write'),origin,now,now))
    return dict(id=cid,version=v,state='draft')

def approved_read(origin,path):
    return origin in POLICY['approved_origins'] and origin+path in POLICY.get('read_post_urls',[])

def classify(item,origin):
    if origin and item['adapter']=='write' and approved_read(origin,item['contract']['path']):
        return dict(item,adapter='https')
    return item

def openapi_items(b,db=None):
    import capability_openapi
    origin=None
    if db and b.get('instance_id'):
        origin=one(db,"SELECT endpoint_ref FROM cc_instances WHERE id=? AND status='active'",ident(b,'instance_id'))['endpoint_ref']
    return [classify(item,origin) for item in capability_openapi.parse(b.get('document'))]


def discovery(h,action,b):
    from capability_openapi import fingerprint
    if action=='discovery.instance':
        with txn(h) as db:
            candidate=get(db,'candidate',ident(b,'candidate'))
            require(candidate.get('status')=='pending' and b.get('confirmed') is True,'请核对新实例。')
            origin=candidate['origin']
            require(origin in POLICY['approved_origins'],'实例地址已不在批准范围。')
            require(not db.execute('SELECT id FROM cc_instances WHERE provider_id=? AND endpoint_ref=?',
                (candidate['provider_id'],origin)).fetchone(),'实例已存在。')
            result=provider_action(db,'instance.create',dict(id=ident(b),provider_id=candidate['provider_id'],
                endpoint_ref=origin,name=text(b,'name'),environment=text(b,'environment')))
            put(db,'candidate',candidate['id'],dict(candidate,status='accepted',instance_id=result['id']))
            _audit(db,action,'instance',result['id'],1,candidate['id'])
            return result
    if action=='discovery.accept':
        with txn(h) as db:
            uid=ident(b)
            x=get(db,'discovery',uid)
            require(x and x['status']=='pending' and x['digest']==b.get('digest') and b.get('confirmed') is True,'发现内容已变化，请重新核对。')
            item=x['item']
            latest=db.execute('SELECT * FROM cc_capabilities WHERE id=? ORDER BY version DESC LIMIT 1',(item['id'],)).fetchone()
            if latest:
                require(latest['registration']=='discovery' and latest['state']!='draft','请先处理同编号草稿或冲突。')
            origin=one(db,"SELECT endpoint_ref FROM cc_instances WHERE id=? AND status='active'",x['instance_id'])['endpoint_ref']
            item=classify(item,origin)
            result=register(db,dict(item,previous=latest['version'] if latest else None),'discovery')
            x.update(status='accepted',version=result['version'])
            put(db,'discovery',uid,x)
            put(db,'discovery_origin',key(item['id'],result['version'],''),x)
            _audit(db,action,'capability',item['id'],result['version'],uid)
            return result
    require(action=='discovery.sync','不支持的目录操作。')
    iid=ident(b,'instance_id')
    with closing(connect(h)) as db:
        inst=dict(one(db,"SELECT * FROM cc_instances WHERE id=? AND status='active' AND id!='platform'",iid))
        one(db,"SELECT id FROM cc_providers WHERE id=? AND status='active'",inst['provider_id'])
        rule=POLICY.get('discovery_sources',{}).get(iid,{})
        auth=get(db,'auth',rule['auth_id']) if rule.get('auth_id') else {}
    doc=b.get('document')
    origin='upload'
    if doc is None:
        path=rule.get('path','')
        require(rule.get('origin')==inst['endpoint_ref'] and inst['endpoint_ref'] in POLICY['approved_origins'] and
                re.fullmatch(r'/[\w./-]+',path) and '..' not in path and not path.startswith('//'),'未批准该实例的接口目录。')
        require(not rule.get('auth_id') or (auth.get('enabled') and auth['instance_id']==iid),'目录认证不可用。')
        origin=inst['endpoint_ref']+path
        try:
            doc=https_json(inst,'GET',path,credential(auth))
        except Exception as exc:
            raise ApiError(502,'DISCOVERY_FAILED','接口目录读取失败，保留上次结果。'+status_for_error(exc)) from None
    rows=openapi_items(dict(document=doc))
    stamp=_now()
    pending=0
    with txn(h) as db:
        require(dict(one(db,'SELECT * FROM cc_instances WHERE id=?',iid))==inst,'实例已变化。')
        one(db,"SELECT id FROM cc_providers WHERE id=? AND status='active'",inst['provider_id'])
        for server in doc.get('servers',[]):
            server_origin=server.get('url','').rstrip('/')
            if server_origin not in POLICY['approved_origins']: continue
            addr=urlsplit(server_origin)
            if addr.scheme!='https' or addr.path or addr.query or addr.fragment or addr.username or addr.password: continue
            if db.execute('SELECT id FROM cc_instances WHERE provider_id=? AND endpoint_ref=?',
                          (inst['provider_id'],server_origin)).fetchone(): continue
            candidate='inst.'+fingerprint([inst['provider_id'],server_origin])[:20]
            put(db,'candidate',candidate,dict(id=candidate,origin=server_origin,seen=stamp,
                source_instance=iid,provider_id=inst['provider_id'],status='pending'))
        seen=set()
        for row in rows:
            clean(row)
            uid='api.'+fingerprint([iid,row['id']])[:20]
            seen.add(uid)
            source_version=str(doc.get('info',{}).get('version',''))[:120]
            clean(source_version)
            digest=fingerprint([row,source_version])
            old=get(db,'discovery',uid)
            x=dict(id=uid,instance_id=iid,provider_id=inst['provider_id'],operation=row['id'],source_version=source_version,
                   item=dict(row,id=uid),source=origin,seen=stamp,digest=digest,status='pending')
            if old.get('digest')==digest and old.get('status')!='missing':
                x.update(status=old['status'],version=old.get('version'))
            else:
                _audit(db,'discovered','instance',iid,1,uid)
            pending+=x['status']=='pending'
            put(db,'discovery',uid,x)
        for x in records(db,'discovery'):
            if x['instance_id']==iid and x['source']==origin and x['id'] not in seen:
                put(db,'discovery',x['id'],dict(x,status='missing',seen=stamp))
        put(db,'sync',iid,dict(id=iid,stamp=stamp,count=len(rows),status='completed'))
        _audit(db,action,'instance',iid,1,str(len(rows)))
    return dict(id=iid,count=len(rows),pending=pending)


def provider_action(db,action,b):
    obj,cmd=action.split('.')
    uid=ident(b)
    require(uid!='platform','本机实例由平台维护。')
    now=_now()
    table={'provider':'cc_providers','instance':'cc_instances'}[obj]
    old=db.execute(f'SELECT * FROM {table} WHERE id=?',(uid,)).fetchone()
    require(cmd in ('create','update','disable','activate'),'不支持的操作。')
    require((old is None)==(cmd=='create'),'编号冲突或记录不存在。','CONFLICT',409)
    if cmd in ('disable','activate'):
        status='active' if cmd=='activate' else 'disabled'
        if obj=='instance' and status=='active':
            require(one(db,'SELECT status FROM cc_providers WHERE id=?',old['provider_id'])['status']=='active','请先启用提供方。')
        db.execute(f'UPDATE {table} SET status=?,updated=? WHERE id=?',(status,now,uid))
        return dict(id=uid,status=status)
    if obj=='provider':
        v=old['version']+1 if old else 1
        args=(text(b,'name'),text(b,'kind'),text(b,'description',True),v,now,uid)
        if old: db.execute('UPDATE cc_providers SET name=?,kind=?,description=?,version=?,updated=? WHERE id=?',args)
        else: db.execute("INSERT INTO cc_providers VALUES(?,?,?,?,'active',?,?,?)",(uid,*args[:5],now))
        return dict(id=uid,version=v)
    pid=old['provider_id'] if old else ident(b,'provider_id')
    one(db,"SELECT id FROM cc_providers WHERE id=? AND status='active'",pid)
    origin=text(b,'endpoint_ref')
    u=urlsplit(origin)
    require(u.scheme=='https' and u.hostname and not (u.username or u.password or u.query or u.fragment or u.path)
            and '\\' not in origin,'请填写 HTTPS 根地址，不含路径、凭证或参数。')
    env=text(b,'environment')
    require(env in ('test','sandbox','production'),'请指定实例环境。')
    config={k:version(b,k) if k in b else POLICY[k] for k in ('probe_seconds','failure_limit')}
    config['auto_probe']=b.get('auto_probe') is True
    require(config['probe_seconds']>=POLICY['http_timeout'],'探测间隔不能短于请求超时。')
    if old:
        require(old['endpoint_ref']==origin and old['environment']==env,'更换地址或环境须新建实例并重新绑定，防止原凭据外发。')
        db.execute('UPDATE cc_instances SET name=?,updated=? WHERE id=?',(text(b,'name'),now,uid))
    else:
        db.execute("INSERT INTO cc_instances VALUES(?,?,?,?,?,'pending','unknown',?,?)",(uid,pid,text(b,'name'),env,origin,now,now))
    put(db,'policy',uid,config)
    return dict(id=uid)

def authentication(db,action,b):
    aid=ident(b)
    auth=get(db,'auth',aid)
    if action=='auth.create':
        iid=ident(b,'instance_id')
        require(not auth and iid!='platform','认证编号重复或实例不适用。')
        one(db,'SELECT id FROM cc_instances WHERE id=?',iid)
        scheme=b.get('scheme','bearer')
        require(scheme in ('basic','bearer','api_key'),'不支持该认证方式。')
        auth=dict(id=aid,scheme=scheme,instance_id=iid,account=ident(b,'account'),ref=ident(b,'ref'),revision=1,enabled=True,health='unknown')
    else:
        require(auth,'认证不存在。')
        if action=='auth.default':
            require(auth['enabled'],'认证已停用。')
            put(db,'default',auth['instance_id'],dict(id=aid))
        elif action=='auth.disable':
            auth.update(enabled=False,health='unknown')
        elif action=='auth.activate':
            auth.update(enabled=True,health='unknown')
        else: raise ApiError(422,'AUTH','操作不可用。')
    put(db,'auth',aid,auth)
    return dict(id=aid,version=auth['revision'])

def bind(db,c,b):
    require(c['state']!='disabled','停用版本不能新增绑定。')
    iid=ident(b,'instance_id')
    one(db,'SELECT id FROM cc_instances WHERE id=?',iid)
    require(c['adapter'] in ('catalog','relational','https','write') and (iid=='platform')==(c['adapter'] in ('catalog','relational')),'执行器与实例不匹配。')
    if c['registration']=='discovery':
        require(get(db,'discovery_origin',key(c['id'],c['version'],'')).get('instance_id')==iid,'请选择接口发现时的原实例。')
    if c['registration']=='openapi' and c['adapter']=='https' and c['contract'].get('method')=='POST':
        require(get(db,'openapi_origin',key(c['id'],c['version'],'')).get('instance_id')==iid,'只读 POST 须绑定导入时核对的实例。')
    aid=b.get('auth_id') or get(db,'default',iid).get('id','')
    if aid:
        auth=get(db,'auth',aid)
        require(auth.get('instance_id')==iid and auth['enabled'],'认证配置与实例不匹配。')
    k=key(c['id'],c['version'],iid)
    require(not get(db,'binding',k),'该版本已绑定实例，变更认证配置请另建版本。')
    put(db,'binding',k,dict(id=c['id'],version=c['version'],instance_id=iid,auth_id=aid,health='unknown',expires=0))
    return dict(id=c['id'],version=c['version'],instance_id=iid)

def version_action(db,action,b):
    cid,v=ident(b),version(b)
    c=cap(db,cid,v)
    out=dict(id=cid,version=v)
    if action=='binding.create': return bind(db,c,b)
    if action=='capability.delete':
        require(c['registration']!='builtin' and c['state']=='draft' and not refs(db,cid,v),'仅允许删除未被引用的草稿。')
        if c['registration']=='discovery':
            found=get(db,'discovery',cid)
            if found.get('version')==v and found.get('status')=='accepted':
                put(db,'discovery',cid,dict(found,status='pending',version=None))
        db.execute('DELETE FROM cc_capabilities WHERE id=? AND version=?',(cid,v))
        return out
    if action=='capability.update':
        require(not db.execute("SELECT id FROM cc_tests WHERE capability_id=? AND capability_version=? AND status IN ('waiting','running','unknown')",(cid,v)).fetchone(),'请先结束测试或核实回执。')
        require(c['state']=='draft','只能修改草稿。')
        valid_contract(b['contract'])
        if c['registration'] in ('openapi','discovery'):
            require(b['contract'].get('method')==c['contract'].get('method') and b['contract'].get('path')==c['contract'].get('path'),'导入草稿不可更换原路径，请重新导入。')
        if c['adapter']=='relational': capability_relational.resolve(POLICY,b['contract'],freeze=True)
        if c['adapter']=='catalog': require(b['contract']==CATALOG,'目录契约固定。')
        db.execute('UPDATE cc_capabilities SET name=?,contract=?,updated=? WHERE id=? AND version=?',
                   (text(b,'name'),_json(b['contract']),_now(),cid,v))
        for x in records(db,'binding'):
            if (x['id'],x['version'])==(cid,v):
                x.update(expires=0,health='unknown')
                put(db,'binding',key(cid,v,x['instance_id']),x)
        return out
    require(b.get('confirmed') is True,'请先查看引用影响并确认。')
    if action=='capability.disable':
        require(c['state']=='published','仅允许停用已发布版本。')
        state='disabled'
    elif action=='capability.publish':
        require(c['state']!='published','版本已经发布。')
        if c['external_write']:
            require(c['adapter']=='write','写入适配器不匹配。')
            # 外部写入可以发布，但必须先完成写入协议探针，并且当前批准范围、
            # 专用认证、实例健康状态和测试证据仍然有效。没有这条证据时，
            # 写入能力继续保持不可发布，避免把“登记了写接口”当成生产准入。
            candidates=[]
            for x in records(db,'binding'):
                if (x['id'],x['version'])!=(cid,v): continue
                try:
                    available(db,dict(c,state='published'),x['instance_id'])
                    candidates.append(x['instance_id'])
                except ApiError:
                    continue
            require(candidates,'写入能力须先完成当前批准范围内的协议探针、回查和补偿检查。','WRITE_ADMISSION_REQUIRED',409)
        if c['registration']=='builtin':
            require(c['state']=='disabled' and c['adapter'],'执行器未接入，禁止发布。')
        else:
            valid_contract(c['contract'])
            if c['adapter']=='standard':
                proof=get(db,'standard_test',key(cid,v,''))
                require(proof.get('expires',0)>_now() and proof.get('contract')==c['contract'],'请先测试标准契约。')
            else:
                for x in records(db,'binding'):
                    if (x['id'],x['version'])!=(cid,v): continue
                    try: available(db,dict(c,state='published'),x['instance_id'])
                    except ApiError: continue
                    break
                else: raise ApiError(409,'TEST_REQUIRED','须有当前版本和实例的有效实测证据。')
            if v>1:
                put(db,'replacement',key(cid,v-1,''),dict(version=v))
        state='published'
    else: raise ApiError(422,'ACTION','不支持该版本操作。')
    db.execute('UPDATE cc_capabilities SET state=?,updated=? WHERE id=? AND version=?',(state,_now(),cid,v))
    return dict(out,state=state)

def change_route(db,action,b):
    if action=='route.order':
        sid=ident(b,'standard_id')
        ids=b['ids']
        sv=version(b,'standard_version')
        current=[x['id'] for x in routes(db) if x['standard_id']==sid and x['standard_version']==sv and x['state']=='active']
        require(isinstance(ids,list) and sorted(ids)==sorted(current),'规则清单已变化，请刷新。')
        for i,rid in enumerate(ids,1):
            db.execute('UPDATE cc_routes SET priority=?,updated=? WHERE id=?',(i,_now(),rid))
            item=get(db,'route',rid)
            item['revision']+=1
            put(db,'route',rid,item)
        return dict(id=sid,order=ids)
    rid=ident(b)
    if action=='route.disable':
        one(db,"SELECT id FROM cc_routes WHERE id=? AND state='active'",rid)
        db.execute("UPDATE cc_routes SET state='disabled',updated=? WHERE id=?",(_now(),rid))
        return dict(id=rid)
    require(action=='route.create' and not db.execute('SELECT 1 FROM cc_routes WHERE id=?',(rid,)).fetchone(),'路由编号重复或操作无效。')
    sid,sv=ident(b,'standard_id'),version(b,'standard_version')
    std=cap(db,sid,sv)
    require(std['state']=='published','请先发布标准能力。')
    def check(row):
        c=cap(db,ident(row,'capability_id'),version(row,'capability_version'))
        require(c['standard_id']==sid and signature(c)==signature(std),'业务语义、范围、单位或契约不匹配。')
        iid=ident(row,'instance_id')
        available(db,c,iid)
        return dict(capability_id=c['id'],capability_version=c['version'],instance_id=iid)
    primary=check(b)
    opts=dict(revision=1,standard_version=sv)
    if b.get('backup'):
        alt=check(b['backup'])
        require(not std['external_write'] and alt!=primary,'仅允许配置不同的兼容只读备用。')
        opts['backup']=alt
    cond=b.get('conditions',{})
    require(isinstance(cond,dict) and all(SAFE.fullmatch(k) and type(v) in (str,int,bool) for k,v in cond.items()),'路由条件请用字段和值组成的 JSON 对象。')
    prior=[x for x in routes(db) if x['standard_id']==sid and x['state']=='active']
    overlap=[x['id'] for x in prior if x['standard_version']==sv and all(k not in cond or _json(cond[k])==_json(v) for k,v in x['conditions'].items())]
    priority=max([x['priority'] for x in prior]+[0])+1
    db.execute("INSERT INTO cc_routes VALUES(?,?,?,?,?,?,?,'active',?,?)",
               (rid,sid,primary['capability_id'],primary['capability_version'],primary['instance_id'],priority,_json(cond),_now(),_now()))
    put(db,'route',rid,opts)
    return dict(id=rid,overlap=overlap)


def credential(auth):
    if not auth: return {}
    # Only explicitly provisioned capability credentials, scoped to instance and account.
    import sap_credentials
    cfg=dict(instance=auth['instance_id'],account=auth['account'])
    sid='ucc.'+auth['ref']
    require(sap_credentials.has(sid,cfg),'本机凭据不存在。','AUTH_REQUIRED',409)
    secret=sap_credentials.load(sid,cfg)
    require(secret['user']==auth['account'],'凭据账号不匹配。','AUTH_REQUIRED',409)
    scheme=auth.get('scheme','bearer')
    if scheme=='basic':
        import base64
        raw=(auth['account']+':'+secret['password']).encode()
        return {'Authorization':'Basic '+base64.b64encode(raw).decode('ascii')}
    if scheme=='api_key': return {'X-API-Key':secret['password']}
    return {'Authorization':'Bearer '+secret['password']}


def validate_endpoint(inst,c):
    require(inst['endpoint_ref'] in POLICY['approved_origins'],'请先在服务端批准此 HTTPS 服务地址。','ORIGIN_DENIED',403)
    path=text(c['contract'],'path')
    require(re.fullmatch(r'/[\w./{}-]*',path) and not path.startswith('//') and '..' not in path,'接口路径不符合约定。')
    return path


def https_json(inst,method,path,headers,body=None,progress=None):
    import http.client
    origin=urlsplit(inst['endpoint_ref'])
    with closing(http.client.HTTPSConnection(origin.hostname,origin.port,timeout=POLICY['http_timeout'])) as conn:
        try: conn.connect()
        except ConnectionRefusedError: raise
        except OSError as exc: raise ApiError(502,'CONNECT_FAILED','无法建立安全连接。') from exc
        if progress: progress('access')
        conn.request(method,path,body,headers)
        with conn.getresponse() as res:
            require(res.status not in (401,403),'认证失败。','AUTH_FAILED',403)
            if progress: progress('response')
            require(200<=res.status<300,'外部接口返回非成功状态。','HTTP_'+str(res.status),502)
            raw=res.read(POLICY['response_bytes']+1)
            require(len(raw)<=POLICY['response_bytes'],'返回内容超限。')
            return json.loads(raw)


def execute_adapter(h,c,inst,auth,values,progress=None):
    from urllib.parse import urlencode
    from capability_openapi import request_parts
    contract=c['contract']
    valid_contract(contract)
    typed(contract['inputs'],values)
    require(not c['external_write'],'通用适配器禁止外部写入。','WRITE_BLOCKED',403)
    if c['adapter']=='catalog':
        if progress: progress('response')
        result=fetch_methods.catalog(h.engine.data_dir)
    elif c['adapter']=='relational':
        result=capability_relational.execute(h,POLICY,contract,values)
        if progress:progress('response')
    else:
        require(c['adapter']=='https','此执行器不支持独立调用。')
        validate_endpoint(inst,c)
        method=contract.get('method','GET')
        require(method in ('GET','POST'),'只支持 GET 或批准的只读 POST。')
        path,query,data=request_parts(contract,values,method)
        if method=='POST':
            require(approved_read(inst['endpoint_ref'],path),'未批准此只读 POST 地址。','ORIGIN_DENIED',403)
        if progress: progress('credential')
        headers=credential(auth)
        payload=None
        if method=='POST':
            payload=_json(data).encode()
            headers['Content-Type']='application/json'
        if query: path+='?'+urlencode(query)
        if progress: progress('connect')
        result=https_json(inst,method,path,headers,payload,progress)
    if progress: progress('mapping')
    require(isinstance(result,dict),'返回内容与契约不符。','CONTRACT_MISMATCH')
    out={name:result.get(contract.get('outputs_map',{}).get(name,name)) for name in contract['outputs']}
    typed(contract['outputs'],out)
    return out

def health(db,iid,binding,auth,code,refresh=False):
    now=_now()
    config=get(db,'policy',iid) or POLICY
    if code in ('UNKNOWN','ORIGIN_DENIED'):
        binding.update(expires=0,health='unknown',reason=code,checked=now)
        put(db,'binding',key(binding['id'],binding['version'],iid),binding)
        return
    failed=code!='OK'
    technical=code.startswith('CONNECT_')
    is_auth=code.startswith('AUTH_')
    if is_auth and auth:
        auth['health']='unhealthy'
        put(db,'auth',auth['id'],auth)
    if not failed and auth:
        auth['health']='healthy'
        put(db,'auth',auth['id'],auth)
    # A received HTTP response breaks a connection failure streak, but does
    # not by itself reopen a tripped circuit. Only a successful check can.
    responded=code.startswith('HTTP_') or code=='AUTH_FAILED'
    if technical or not failed or responded:
        stat=get(db,'health',iid)
        n=stat.get('failures',0)+1 if technical else 0
        state='unhealthy' if n>=config['failure_limit'] else 'degraded' if n else 'healthy'
        if responded and stat.get('state')=='unhealthy': state='unhealthy'
        if stat.get('state')!=state: _audit(db,'health.'+state,'instance',iid,1,code)
        put(db,'health',iid,dict(failures=n,state=state,checked=now))
        db.execute('UPDATE cc_instances SET health=? WHERE id=?',(state,iid))
    if technical and not refresh:
        # A connection refusal never reached the interface. Keep its existing proof until expiry.
        binding.update(checked=now,reason=code)
        put(db,'binding',key(binding['id'],binding['version'],iid),binding)
        return
    binding.update(health='unhealthy' if failed else 'healthy',checked=now,reason=code)
    if failed: binding['expires']=0
    elif refresh: binding['expires']=now+POLICY['evidence_seconds']
    put(db,'binding',key(binding['id'],binding['version'],iid),binding)

def status_for_error(exc):
    import http.client
    if isinstance(exc,ApiError): return exc.code
    if isinstance(exc,ConnectionRefusedError): return 'CONNECT_REFUSED'
    if isinstance(exc,(ValueError,UnicodeError)): return 'CONTRACT_MISMATCH'
    if isinstance(exc,(OSError,http.client.HTTPException)): return 'UNKNOWN'
    return 'UNKNOWN'

def test_capability(h,b,probe=False,progress=None):
    require(not {'status','evidence','expires','health','mode'} & b.keys(),'测试状态和证据只能由服务生成。')
    cid,v=ident(b,'id' if 'id' in b else 'capability_id'),version(b)
    iid=b.get('instance_id') or ''
    tid=uuid.uuid4().hex
    start=time.monotonic()
    with txn(h) as db:
        c=cap(db,cid,v)
        require(c['state']!='disabled' or c['registration']!='builtin','停用版本请先恢复。')
        internal=c['registration']=='builtin'
        write_probe=c['adapter']=='write' and b.get('write_probe') is True and not probe
        if write_probe:require(b.get('confirmed') is True and iid,'请确认只读写入协议检查。')
        static=internal or c['adapter']=='standard' or c['external_write'] and not write_probe
        auth={}
        if not static:
            inst,binding,auth=available(db,c,iid,True)
            if c['adapter'] in ('https','relational'):
                require(probe or b.get('confirmed') is True,'请确认只读联调目标。')
            if not write_probe:typed(c['contract']['inputs'],b.get('inputs',{}))
        mode='probe' if probe else 'static' if static else 'local_read' if iid=='platform' else 'read_only'
        prev=db.execute('SELECT status FROM cc_tests WHERE capability_id=? AND capability_version=? AND instance_id=? ORDER BY rowid DESC LIMIT 1',(cid,v,iid)).fetchone()
        require(not prev or prev[0] not in ('running','unknown'),'先核实未完成测试。','REVIEW_REQUIRED',409)
        evidence=dict(origin='service-v2',session=SESSION,steps=['契约','执行入口'] if static else ['契约','只读调用','输出映射'],done=1,auth_id=auth.get('id'),auth_version=auth.get('revision'))
        db.execute("INSERT INTO cc_tests VALUES(?,?,?,?,?,'running',?,?,NULL)",(tid,cid,v,iid,mode,_json(evidence),_now()))
    code='OK'
    try:
        if internal:
            require(bool(c['adapter']),'无执行器。','NO_ADAPTER')
            if cid=='KNOWLEDGE.OCR':
                from winrt.windows.media.ocr import OcrEngine
                from winrt.windows.globalization import Language
                import brain_config
                require(OcrEngine.try_create_from_language(Language(brain_config.value('knowledge','ocr_language'))),'未安装语言包。','OCR_LANGUAGE')
            elif cid in fetch_methods.BUILTIN:
                require(cid in fetch_methods.ADAPTERS and next(x for x in fetch_methods.catalog(h.engine.data_dir)['items'] if x['code']==cid)['enabled'],'未启用取数方式。','METHOD_DISABLED')
            else:
                for entry in c['adapter'].split(' / '):
                    module,_,fn=entry.partition('.')
                    obj=importlib.import_module(module)
                    require(not fn or callable(getattr(obj,fn,None)),'未找到执行入口。','NO_ADAPTER')
        elif write_probe:
            import automation_io
            evidence['write_policy']=automation_io.probe(c,inst,auth)
        elif static: valid_contract(c['contract'])
        else: execute_adapter(h,c,inst,auth,b.get('inputs',{}),progress)
    except ImportError: code='DEPENDENCY_MISSING'
    except Exception as e: code=status_for_error(e)
    with txn(h) as db:
        if cap(db,cid,v)!=c: code='STALE'
        if not static:
            if get(db,'binding',key(cid,v,iid))!=binding or (auth and get(db,'auth',auth['id'])!=auth):
                code='STALE'
            if code!='STALE':
                binding['test_id']=tid
                health(db,iid,binding,auth,code,True)
        expires=_now()+POLICY['evidence_seconds'] if code=='OK' else None
        if c['adapter']=='standard' and expires:
            put(db,'standard_test',key(cid,v,''),dict(contract=c['contract'],expires=expires))
        status='unknown' if code=='UNKNOWN' else 'passed' if code=='OK' else 'failed'
        evidence.update(code=code,ms=int((time.monotonic()-start)*1000),done=len(evidence['steps']) if status!='unknown' else 1,
                        admission=not static and status=='passed')
        db.execute('UPDATE cc_tests SET status=?,evidence=?,expires=? WHERE id=?',(status,_json(evidence),expires,tid))
        _audit(db,'test.'+status,'capability',cid,v,tid+' '+code)
    return dict(id=tid,status=status,mode=mode,evidence=evidence)

def rotate(h,b):
    aid=ident(b)
    with txn(h) as db:
        old=get(db,'auth',aid)
        require(old and old['enabled'] and b.get('confirmed') is True,'请确认轮换和受影响的绑定。')
        new=dict(old,account=ident(b,'account'),ref=ident(b,'ref'),revision=old['revision']+1)
        require(new['ref']!=old['ref'],'新凭据须使用独立引用。')
        require(new['account']==old['account'] or b.get('account_confirmed') is True,'更换账号须另行确认。')
        bindings=[x for x in records(db,'binding') if x['auth_id']==aid]
        require(bindings,'请先绑定只读能力用于复验。')
        inst=one(db,"SELECT * FROM cc_instances WHERE id=? AND status='active'",old['instance_id'])
        one(db,"SELECT id FROM cc_providers WHERE id=? AND status='active'",inst['provider_id'])
        for x in bindings: prevent_replay(db,x['id'],x['version'],x['instance_id'])
        caps=[cap(db,x['id'],x['version']) for x in bindings]
        require(all(c['adapter']=='https' and c['state']!='disabled' for c in caps),'轮换要求所有绑定支持只读复验。')
        params=b.get('verification_inputs',{})
        require(isinstance(params,dict) and set(params)<={key(c['id'],c['version'],inst['id']) for c in caps},'复验目标已变更，请核对绑定。')
        for c in caps:
            typed(c['contract']['inputs'],params.get(key(c['id'],c['version'],inst['id']),{}))
        # Reserve every target before I/O. A crashed worker leaves reviewable evidence.
        tests=[]
        for c in caps:
            tid=uuid.uuid4().hex
            proof=dict(origin='service-v2',session=SESSION,auth_id=aid,auth_version=new['revision'],code='PENDING')
            db.execute("INSERT INTO cc_tests VALUES(?,?,?,?,'credential_verify','running',?,?,NULL)",
                       (tid,c['id'],c['version'],inst['id'],_json(proof),_now()))
            tests.append((tid,proof))
    failure=None
    for c,(_,proof) in zip(caps,tests):
        if failure:
            proof['code']='SKIPPED'
            continue
        try:
            execute_adapter(h,c,inst,new,params.get(key(c['id'],c['version'],inst['id']),{}))
            proof['code']='OK'
        except Exception as exc:
            failure=proof['code']=status_for_error(exc)
    with txn(h) as db:
        if not failure:
            unchanged=(old==get(db,'auth',aid)
                and bindings==[x for x in records(db,'binding') if x['auth_id']==aid]
                and caps==[cap(db,x['id'],x['version']) for x in bindings]
                and db.execute("SELECT 1 FROM cc_instances i JOIN cc_providers p ON i.provider_id=p.id WHERE i.id=? AND i.status='active' AND p.status='active'",(inst['id'],)).fetchone())
            if not unchanged: failure='STALE'
        for binding,(tid,proof) in zip(bindings,tests):
            status={'UNKNOWN':'unknown','SKIPPED':'skipped','OK':'passed'}.get(proof['code'],'failed')
            proof['admission']=not failure
            expires=None if failure else _now()+POLICY['evidence_seconds']
            db.execute("UPDATE cc_tests SET status=?,evidence=?,expires=? WHERE id=?",(status,_json(proof),expires,tid))
            if not failure:
                binding['test_id']=tid
                health(db,inst['id'],binding,new,'OK',True)
        if failure:
            _audit(db,'auth.rotation_failed','auth',aid,old['revision'],failure)
        else:
            change='账号变更' if old['account']!=new['account'] else '凭据轮换'
            _audit(db,'auth.rotate','auth',aid,new['revision'],change+' r'+str(old['revision'])+' → r'+str(new['revision']))
            for x in bindings:
                _audit(db,'auth.binding','capability',x['id'],x['version'],x['instance_id']+' '+aid+' r'+str(new['revision']))
    if failure:
        msg='结果未知，请核实回执。' if failure=='UNKNOWN' else '复验未通过。'
        raise ApiError(409,'ROTATION_FAILED','原配置未切换。'+msg+'（'+failure+'）')
    return dict(id=aid,version=new['revision'])

def invoke(h,b,flow=None,*,fixed=False,resource=""):
    try:
        return _invoke(h,b,flow,fixed,resource)
    except ApiError as exc:
        if exc.code!='REPLAY':
            def safe_id(k):
                value=b.get(k)
                return value if isinstance(value,str) and SAFE.fullmatch(value) else '-'
            op=safe_id('operation_id')
            with txn(h) as db:
                if not get(db,'call',op):
                    rev=b.get('standard_version',1)
                    _audit(db,'invoke.blocked','capability',safe_id('standard_id'),rev if type(rev) is int and 0<rev<=2147483647 else 0,
                           safe_id('trace_id')+' '+exc.code+' op='+op)
        raise

def _invoke(h,b,flow,fixed,resource):
    clean(b)
    op,trace=ident(b,'operation_id'),ident(b,'trace_id')
    require(b.get('confirmed') is True,'请确认本次只读调用。')
    with txn(h) as db:
        require(not get(db,'call',op) and not any(x['trace_id']==trace for x in records(db,'call')),'操作号或追踪号已使用。','REPLAY',409)
        if flow:
            live=one(db,"SELECT status,config FROM resources WHERE kind=? AND id=? AND version=?",flow.get('owner_kind','cap_flow'),flow['id'],flow['version'])
            require(live['status']=='active' and json.loads(live['config'])['capability_refs']==flow['capability_refs'],'引用或流程状态已更改，请重新确认。')
        require(not cap(db,ident(b,'standard_id'),version(b,'standard_version'))['external_write'],'写入必须由自动化任务逐项确认。','WRITE_BLOCKED',403)
        selection=resolve(db,b)
        if fixed:
            require(selection==b.get('expected'),'固定配置目标已变化，请复验。','STALE_TARGET',409)
        require(selection['code']=='OK','路由未命中或目标不可用。',selection['code'],409)
        if not fixed:
            verify_preview(db,b,selection,flow)
        t=selection['target']
        cid,v,iid=t['capability_id'],t['capability_version'],t['instance_id']
        if resource:
            require(not any(x['status'] in ('running','unknown') and x.get('resource')==resource for x in records(db,'call')),
                    '共享资源仍有未核实调用。','REVIEW_REQUIRED',409)
        c=cap(db,cid,v)
        inst,binding,auth=available(db,c,iid)
        values=b.get('inputs',{})
        typed(c['contract']['inputs'],values)
        route=selection['route']
        attempts=[]
        if selection['status']=='fallback':
            attempts.append(dict(status='blocked',reason=selection['reason'],instance_id=route['instance_id'],capability_id=route['capability_id'],capability_version=route['capability_version']))
        attempts.append(dict(t,status='running'))
        call=dict(operation_id=op,trace_id=trace,resource=resource,session=SESSION,status='running',stamp=_now(),standard_id=selection['standard_id'],
                  standard_version=selection['standard_version'],route_id=route['id'],route_version=route['revision'],
                  attempts=attempts,inputs=list(values),source='Agent 编排' if flow else '能力中心',flow_id=flow and flow['id'],flow_version=flow and flow['version'],contract=signature(c))
        from capability_openapi import fingerprint
        if flow and flow.get('owner_kind')=='automated':
            call.update(source='自动化任务',task_id=flow['id'],task_version=flow['version'],flow_id=None,flow_version=None)
        if flow and flow.get('owner_kind')=='cap_task':
            call.update(source='自动化任务',task_id=flow['id'],task_version=flow['version'],
                        flow_id=flow['derived_flow'],flow_version=flow['derived_version'])
        route_meta={k:value for k,value in route.items() if k!='conditions'}
        call['snapshot']=dict(route=route_meta,target=t,source=dict(id=cid,name=c['name'],version=v,adapter=c['adapter']),
                              instance=dict(id=iid,name=inst['name'],environment=inst['environment']),
                              input_digest=fingerprint(values),params_digest=fingerprint(b.get('params',{})),
                              captured=_now())
        put(db,'call',op,call)
    start=time.monotonic()
    last=start
    code='OK'
    try: out=execute_adapter(h,c,inst,auth,values)
    except Exception as e: code=status_for_error(e)
    if code=='CONNECT_REFUSED' and selection.get('standby'):
        # Connection refused before any request bytes were sent. Never replay timeouts.
        with txn(h) as db:
            attempts[-1].update(status='failed',reason=code,ms=int((time.monotonic()-start)*1000))
            if binding==get(db,'binding',key(cid,v,iid)):
                health(db,iid,binding,auth,code)
                binding=None
            alt=selection['standby']
            try:
                current=next((x for x in routes(db) if x['id']==route['id']),None)
                require(current==route and target(db,route['backup'])==alt,'备用路径已更改。')
                require(cap(db,selection['standard_id'],selection['standard_version'])['state']=='published','标准版本已停用。')
                alt_cap=cap(db,alt['capability_id'],alt['capability_version'])
                alt_config=available(db,alt_cap,alt['instance_id'])
            except ApiError: alt_config=None
            if alt_config:
                c=alt_cap
                inst,binding,auth=alt_config
                cid,v,iid=c['id'],c['version'],inst['id']
                attempts.append(dict(alt,status='running',fallback_reason=code))
                put(db,'call',op,call)
        if alt_config:
            code='OK'
            last=time.monotonic()
            try: out=execute_adapter(h,c,inst,auth,values)
            except Exception as e: code=status_for_error(e)
    with txn(h) as db:
        status='completed' if code=='OK' else 'unknown' if code=='UNKNOWN' else 'failed'
        call.update(status=status,elapsed_ms=int((time.monotonic()-start)*1000))
        attempts[-1].update(status=status,reason=code,ms=int((time.monotonic()-last)*1000))
        if code=='OK':
            call['outputs']=list(out)
            call['snapshot'].update(output_digest=fingerprint(out),actual_target=dict(attempts[-1]))
            attempts[-1]['output_digest']=call['snapshot']['output_digest']
        put(db,'call',op,call)
        if binding and binding==get(db,'binding',key(cid,v,iid)) and (not auth or auth==get(db,'auth',auth['id'])):
            health(db,iid,binding,auth,code)
        _audit(db,'invoke.'+status,'capability',cid,v,trace)
    require(code=='OK','调用未完成，请按追踪号核查 '+trace,code,409)
    return dict(trace_id=trace,output=out)


def snapshot(h):
    init(h)
    with closing(connect(h)) as db:
        db.execute("BEGIN")
        providers=[dict(x) for x in db.execute('SELECT * FROM cc_providers ORDER BY rowid')]
        instances=[dict(x,policy=get(db,'policy',x['id']),default_auth=get(db,'default',x['id']).get('id'),
                        connection=get(db,'health',x['id'])) for x in db.execute('SELECT * FROM cc_instances')]
        caps=[]
        bindings=records(db,'binding')
        for r in db.execute('SELECT * FROM cc_capabilities ORDER BY category,id,version DESC'):
            c=_row_cap(r)
            if c['registration']=='discovery':
                c['origin']=get(db,'discovery_origin',key(c['id'],c['version'],''))
            elif c['registration']=='openapi' and c['adapter']=='https' and c['contract'].get('method')=='POST':
                origin=get(db,'openapi_origin',key(c['id'],c['version'],''))
                if origin: c['origin']=dict(origin,operation=c['id'])
            c['replaced_by']=get(db,'replacement',key(c['id'],c['version'],'')).get('version')
            for x in bindings:
                if x['id']==c['id'] and x['version']==c['version']:
                    try:
                        available(db,c,x['instance_id'])
                        x['ready']=True
                    except ApiError as e:
                        x.update(ready=False,reason=e.message)
            caps.append(c)
        tests=[]
        for row in db.execute('SELECT * FROM cc_tests ORDER BY rowid DESC'):
            item=dict(row)
            e=_decode(item['evidence'])
            item['evidence']=e if e.get('origin')=='service-v2' else dict(code='历史人工记录，不用于准入')
            if item['status']=='running' and e.get('session')!=SESSION: item['status']='unknown'
            if item['status']=='reviewed': item['review']=get(db,'review',item['id'])
            tests.append(item)
        calls=records(db,'call')
        for x in calls:
            if x['status']=='running' and x.get('session')!=SESSION: x['status']='unknown'
        return dict(instance_candidates=records(db,'candidate'),discoveries=records(db,'discovery'),sync=records(db,'sync'),capabilities=caps,providers=providers,instances=instances,routes=routes(db),tests=tests,
                    jobs=[job_state(x) for x in records(db,'job')],bindings=bindings,auth=records(db,'auth'),calls=calls,catalog_contract=CATALOG,
                    audit=[dict(x) for x in db.execute('SELECT * FROM cc_audit ORDER BY rowid DESC')])

def review(db,b):
    uid=ident(b)
    require(b.get('verified') is True,'请先核实原操作。')
    put(db,'review',uid,dict(reference=ident(b,'reference'),verified=_now()))
    if b['kind']=='test':
        row=one(db,'SELECT status,evidence FROM cc_tests WHERE id=?',uid)
        require(row['status']=='unknown' or (row['status']=='running' and _decode(row['evidence']).get('session')!=SESSION),'仅允许核实未知结果。')
        db.execute("UPDATE cc_tests SET status='reviewed' WHERE id=?",(uid,))
        row=one(db,'SELECT * FROM cc_tests WHERE id=?',uid)
        k=key(row['capability_id'],row['capability_version'],row['instance_id'])
        binding=get(db,'binding',k)
        if binding: put(db,'binding',k,dict(binding,expires=0,health='unknown'))
    else:
        call=get(db,'call',uid)
        require(call and (call['status']=='unknown' or (call['status']=='running' and call['session']!=SESSION)),'仅允许核实未知结果。')
        call.update(status='reviewed',review=get(db,'review',uid))
        put(db,'call',uid,call)
    return dict(id=uid,status='reviewed')

def _write(h,action,b):
    require(isinstance(b,dict) and isinstance(action,str),'请提交有效的操作。')
    if action=='credential.save':
        import sap_credentials
        init(h)
        iid,account,ref=ident(b,'instance_id'),ident(b,'account'),ident(b,'ref')
        secret=b.get('value')
        require(isinstance(secret,str) and 0<len(secret)<1200 and all(32<ord(x)<127 for x in secret),'请填写有效令牌。')
        cfg=dict(instance=iid,account=account)
        with txn(h) as db:
            one(db,"SELECT id FROM cc_instances WHERE id=? AND id!='platform'",iid)
            require(not sap_credentials.has('ucc.'+ref,cfg),'引用已存在，请使用新的凭据引用名。')
            sap_credentials.save('ucc.'+ref,cfg,dict(user=account,password=secret))
            _audit(db,'credential.save','instance',iid,1)
        return dict(saved=True)
    clean(b)
    init(h)
    if action in ('test.start','test.progress','test.cancel'): return test_job(h,action,b)
    if action.startswith('sandbox.'): return sandbox(h,action,b)
    if action=='route.preview': return route_preview(h,b)
    if action=='impact': return impact(h,ident(b,'capability_id'),b.get('version'),b.get('instance_id'),b.get('auth_id'))
    if action=='capability.test': return test_capability(h,b)
    if action.startswith('discovery.'): return discovery(h,action,b)
    if action=='auth.rotate': return rotate(h,b)
    if action=='invoke': return invoke(h,b)
    if action=='openapi.preview':
        with closing(connect(h)) as db: return dict(items=openapi_items(b,db))
    with txn(h) as db:
        op=ident(b,'operation_id') if 'operation_id' in b else uuid.uuid4().hex
        require(not get(db,'op',op),'操作已受理，请刷新。','REPLAY',409)
        if action.startswith(('provider.','instance.')): out=provider_action(db,action,b)
        elif action.startswith('auth.'): out=authentication(db,action,b)
        elif action=='capability.register': out=register(db,b)
        elif action=='openapi.import':
            selected=b['selected']
            items=[]
            for x in openapi_items(b,db):
                if x['id'] not in selected: continue
                require(b.get('adapters',{}).get(x['id'],x['adapter'])==x['adapter'],'批准状态变化，请重新预览。')
                items.append(register(db,x,'openapi'))
                if x['adapter']=='https' and x['contract']['method']=='POST':
                    put(db,'openapi_origin',key(x['id'],1,''),dict(instance_id=b['instance_id']))
            require(items and len(items)==len(selected),'请核对勾选的接口。')
            out=dict(id=op,items=items)
            for x in items: _audit(db,action,'capability',x['id'],1,op)
        elif action.startswith('route.'): out=change_route(db,action,b)
        elif action=='review': out=review(db,b)
        elif action.startswith(('capability.','binding.')): out=version_action(db,action,b)
        else: raise ApiError(422,'ACTION','不支持该操作。')
        put(db,'op',op,dict(action=action))
        _audit(db,action,action.split('.')[0],out['id'],out.get('version',1),op)
        return out

def tick(h):
    with closing(connect(h)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='cc_config'").fetchone(): return
        due=[]
        for x in records(db,'binding'):
            iid=x['instance_id']
            policy=get(db,'policy',iid)
            if not policy.get('auto_probe') or _now()-x.get('checked',0)<policy['probe_seconds']: continue
            c=cap(db,x['id'],x['version'])
            if c['adapter']!='https' or c['state']!='published' or c['contract']['inputs']: continue
            due.append(x)
    for iid,rule in POLICY.get('discovery_sources',{}).items():
        interval=rule.get('interval_seconds')
        if type(interval)!=int or interval<POLICY['http_timeout']: continue
        with closing(connect(h)) as db:
            if _now()-get(db,'sync',iid).get('stamp',0)<interval: continue
        try:
            discovery(h,'discovery.sync',dict(instance_id=iid))
        except Exception as exc:
            with txn(h) as db:
                code=status_for_error(exc)
                put(db,'sync',iid,dict(id=iid,stamp=_now(),status='failed',code=code))
                _audit(db,'discovery.failed','instance',iid,1,code)
    for x in due:
        try: test_capability(h,dict(id=x['id'],version=x['version'],instance_id=x['instance_id']),True)
        except ApiError: continue

def service(h,method,path):
    base='/api/capability-center'
    try:
        if method=='GET' and path==base: result=snapshot(h)
        elif method=='GET' and path.startswith(base+'/impact/'): result=impact(h,path.rsplit('/',1)[1])
        elif method=='GET' and path.startswith(base+'/route-preview/'): result=route_preview(h,dict(standard_id=path.rsplit('/',1)[1]))
        elif method=='POST' and path==base:
            b=h._read_json()
            result=_write(h,b.get('action'),b)
        else: raise ApiError(405,'METHOD','不支持此操作。')
        return h.send_json(200,result)
    except (TypeError,ValueError,KeyError,AttributeError,RecursionError,OverflowError):
        raise ApiError(422,'INVALID_INPUT','参数格式不正确，请核对编号、版本和契约。') from None


def job_state(job):
    if job.get('status')=='running' and job['session']!=SESSION:
        job['status']='interrupted'
        for item in job['items']:
            for check in [item]+item.get('checks',[]):
                if check['status']=='running': check.update(status='unknown',reason='服务中断，须核实')
                elif check['status']=='queued': check.update(status='cancelled',reason='未派发')
    from collections import Counter
    counts=Counter(k['status'] for item in job['items'] for k in item.get('checks',[item]))
    job['progress']=dict(counts,total=sum(counts.values()),finished=sum(counts[k] for k in ('passed','failed','skipped','reviewed')))
    return job

def test_job(h,action,b):
    import threading
    if action!='test.start':
        uid=ident(b,'job_id')
        with txn(h) as db:
            job=get(db,'job',uid)
            require(job,'找不到本轮测试。')
            if action=='test.cancel':
                require(job['status']=='running','测试已结束。')
                job['stop']=True
                put(db,'job',uid,job)
                _audit(db,action,'job',uid,job['version'])
            return job_state(job)
    uid=ident(b,'operation_id')
    cid,v=ident(b),version(b)
    targets=b.get('instance_ids')
    require(isinstance(targets,list) and targets and all(isinstance(t,str) for t in targets) and len(set(targets))==len(targets),'请选择实例，不可重复。')
    with txn(h) as db:
        require(not get(db,'job',uid),'请勿重复提交测试。','REPLAY',409)
        c=cap(db,cid,v)
        require(c['adapter'] in ('catalog','relational','https') and b.get('confirmed') is True,'请确认只读测试及目标。')
        for iid in targets:
            require(get(db,'binding',key(cid,v,iid)),'存在未绑定的实例。')
        if b.get('retry_of'):
            prior=get(db,'job',ident(b,'retry_of'))
            require(prior and prior['status']!='running' and (prior['capability_id'],prior['version'])==(cid,v),'原测试任务无效。')
            allowed={x['instance_id'] for x in prior['items'] if x['status']=='failed'}
            require(set(targets)<=allowed,'仅能重试已明确失败的只读检查。')
            for target in targets:
                prevent_replay(db,cid,v,target)
                last=db.execute('SELECT id FROM cc_tests WHERE capability_id=? AND capability_version=? AND instance_id=? ORDER BY rowid DESC LIMIT 1',(cid,v,target)).fetchone()
                require(last and any(x.get('test_id')==last[0] for x in prior['items']),'已有新的复验记录，请查看最新结果。')
        steps=['contract','credential','connect','access','response','mapping'] if c['adapter']=='https' else ['contract','response','mapping']
        job=dict(id=uid,retry_of=b.get('retry_of'),capability_id=cid,version=v,stamp=_now(),session=SESSION,status='running',done=0,total=len(targets),
                 items=[dict(instance_id=x,status='queued',checks=[dict(step=s,status='queued') for s in steps]) for x in targets])
        put(db,'job',uid,job)
        _audit(db,action,'job',uid,v)
    def mark(j,idx,next_step=None,status='passed',reason=''):
        now=time.time()
        for check in j['items'][idx]['checks']:
            if check['status']=='running':
                check.update(status=status,ms=max(0,int(1000*(now-check['start']))),reason=reason)
            if check['step']==next_step: check.update(status='running',start=now)
            elif next_step is None and check['status']=='queued':
                check.update(status='skipped',reason=reason or '未执行')
    def worker():
        for idx,iid in enumerate(targets):
            def progress(step):
                with txn(h) as db:
                    j=get(db,'job',uid)
                    mark(j,idx,step)
                    put(db,'job',uid,j)
            with txn(h) as db:
                j=get(db,'job',uid)
                if j.get('stop'):
                    for n in range(idx,len(targets)):
                        j['items'][n].update(status='cancelled')
                        for check in j['items'][n]['checks']: check.update(status='cancelled',reason='未派发')
                    j.update(status='cancelled')
                    put(db,'job',uid,j)
                    return
                j['items'][idx].update(status='running',start=_now())
                mark(j,idx,'contract')
                put(db,'job',uid,j)
            try:
                r=test_capability(h,dict(id=cid,version=v,instance_id=iid,confirmed=True,inputs=b.get('inputs',{})),progress=progress)
                info=dict(test_id=r['id'],status=r['status'],reason=r['evidence']['code'],ms=r['evidence']['ms'])
            except ApiError as exc:
                info=dict(status='skipped',reason=exc.code)
            except Exception:
                info=dict(status='unknown',reason='REVIEW_REQUIRED')
            with txn(h) as db:
                j=get(db,'job',uid)
                mark(j,idx,status=info['status'],reason=info['reason'])
                j['items'][idx].update(info)
                if info['status']!='unknown': j['done']+=1
                if idx+1==len(targets):
                    states={x['status'] for x in j['items']}
                    j['status']='unknown' if 'unknown' in states else 'passed' if states=={'passed'} else 'partial' if 'passed' in states else 'failed'
                put(db,'job',uid,j)
    threading.Thread(target=worker,daemon=True,name='ucc-test').start()
    return job

def sandbox(h,action,b):
    """Single, reversible sandbox request. Never accept a target URL from the client."""
    import http.client
    uid=ident(b,'operation_id' if action=='sandbox.prepare' else 'test_id')
    with txn(h) as db:
        if action in ('sandbox.cancel','sandbox.reconcile'):
            r=one(db,"SELECT * FROM cc_tests WHERE id=? AND mode='sandbox'",uid)
            e=json.loads(r['evidence'])
            if action=='sandbox.cancel':
                require(r['status']=='waiting','已派发的测试不能取消。')
                status='cancelled'
            else:
                require(r['status'] in ('passed','reviewed') and 'cleanup_ref' not in e,'请先核对回执。')
                e.update(cleanup_ref=ident(b,'cleanup_ref'),reconciliation_ref=ident(b,'reconciliation_ref'))
                status=r['status']
            db.execute('UPDATE cc_tests SET status=?,evidence=? WHERE id=?',(status,_json(e),uid))
            _audit(db,action,'test',uid,r['capability_version'])
            return dict(status=status)
        require(action in ('sandbox.prepare','sandbox.execute'),'不支持的测试方式。')
        cid,v,iid=ident(b),version(b),ident(b,'instance_id')
        c=cap(db,cid,v)
        require(c['adapter']=='write' and c['state']!='disabled','仅限可逆写入测试。')
        inst,binding,auth=available(db,c,iid,True)
        path=validate_endpoint(inst,c)
        require('{' not in path and all(loc=='body' for loc in c['contract'].get('locations',{}).values()),'沙箱仅支持固定路径与 JSON 请求体。')
        rule=POLICY.get('sandbox_operations',{}).get(key(cid,v,iid),{})
        require(inst['environment'] in ('test','sandbox') and rule.get('url')==inst['endpoint_ref']+path
                and rule.get('reversible') is True and rule.get('cleanup') and auth,'未批准可逆沙箱操作，禁止写入。')
        valid_contract(c['contract'])
        require(rule.get('receipt_field') in c['contract']['outputs'],'请在沙箱配置和输出契约中声明回执编号。')
        data=b['inputs']
        typed(c['contract']['inputs'],data)
        require(all(type(v) in (str,int,bool,float) for v in data.values()),'只允许单条测试记录。')
        e=dict(origin='service-v2',environment=inst['environment'],operation_id=uid,cleanup=rule['cleanup'],url=rule['url'],
               digest=hashlib.sha256(_json([c,data]).encode()).hexdigest(),auth_id=auth['id'],auth_version=auth['revision'],count=1)
        if action=='sandbox.prepare':
            require(not db.execute('SELECT id FROM cc_tests WHERE id=?',(uid,)).fetchone(),'请勿重复提交。')
            db.execute("INSERT INTO cc_tests VALUES(?,?,?,?,'sandbox','waiting',?,?,?)",(uid,cid,v,iid,_json(e),_now(),_now()+POLICY['sandbox_confirmation_seconds']))
            _audit(db,action,'test',uid,v)
            return e
        r=one(db,"SELECT * FROM cc_tests WHERE id=? AND mode='sandbox' AND status='waiting'",uid)
        require(b.get('confirmed') is True and r['instance_id']==iid and r['capability_id']==cid and e==json.loads(r['evidence']) and r['expires']>_now(),'确认已过期或内容已变化，请重新准备。')
        headers=credential(auth)
        headers.update({'Content-Type':'application/json','Idempotency-Key':uid})
        e.update(session=SESSION,confirmed=_now())
        db.execute("UPDATE cc_tests SET status='running',evidence=? WHERE id=?",(_json(e),uid))
        _audit(db,action,'test',uid,v)
    e['admission']=False
    start=time.monotonic()
    try:
        origin=urlsplit(inst['endpoint_ref'])
        with closing(http.client.HTTPSConnection(origin.hostname,origin.port,timeout=POLICY['http_timeout'])) as conn:
            conn.request('POST',path,_json(data).encode(),headers)
            with conn.getresponse() as response:
                require(200<=response.status<300,'请核实沙箱回执。')
                raw=response.read(POLICY['response_bytes']+1)
                require(len(raw)<=POLICY['response_bytes'],'返回超限。')
                reply=json.loads(raw)
                typed(c['contract']['outputs'],reply,False)
                e['receipt']=ident(reply,rule['receipt_field'])
        status='passed'
    except Exception:
        status='unknown'
    e.update(code=status,ms=int((time.monotonic()-start)*1000))
    with txn(h) as db:
        db.execute('UPDATE cc_tests SET status=?,evidence=? WHERE id=?',(status,_json(e),uid))
        _audit(db,'sandbox.'+status,'test',uid,v)
    return dict(status=status,evidence=e,mode='sandbox')
