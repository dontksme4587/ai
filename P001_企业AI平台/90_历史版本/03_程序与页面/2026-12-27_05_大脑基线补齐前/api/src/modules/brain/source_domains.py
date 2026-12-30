"""Use the same model_groups directory as 配置管理, without copying its contents."""
import json
import sqlite3
from contextlib import closing
from engine import ApiError
from models_engine import _ensure


def source(engine, sid):
    row = engine.store.get_source(sid) if isinstance(sid,str) else None
    if not row:
        raise ApiError(404,'SOURCE','请先选择已保存的数据源。')
    return row


def selections(db, sid):
    return {name:json.loads(keys) for name,keys in db.execute(
        'SELECT domain,table_keys FROM source_domains WHERE source_id=?',(sid,))}


def require_assignment(engine, sid, name, table):
    with closing(sqlite3.connect(engine.data_dir/'models.sqlite')) as db:
        _ensure(db)
        if not isinstance(name,str) or table not in selections(db,sid).get(name,[]):
            raise ApiError(409,'DOMAIN','请先保存业务域与源表的关联，配置变更后请重新打开。')


def handle(engine, body):
    if not isinstance(body,dict):
        raise ApiError(400,'INPUT','请求格式错误。')
    sid = body.get('source_id')
    src = source(engine,sid)
    tables = [t for t in engine.store.list_tables() if t['source_id']==sid]
    with closing(sqlite3.connect(engine.data_dir/'models.sqlite',timeout=10)) as db:
        _ensure(db)
        db.execute('BEGIN IMMEDIATE' if 'domain' in body else 'BEGIN')
        names = [row[0] for row in db.execute('SELECT name FROM model_groups ORDER BY ord,id')]
        links = selections(db,sid)
        if 'domain' in body:
            name, keys = body['domain'],body.get('tables')
            if name not in names or body.get('previous') != links.get(name):
                raise ApiError(409,'DOMAIN_CHANGED','配置已变化，请重新打开业务域。')
            if body.get('unlink') is True:
                db.execute('DELETE FROM source_domains WHERE source_id=? AND domain=?',(sid,name))
                links.pop(name,None)
            else:
                if not isinstance(keys,list) or len(keys)>500 or not all(isinstance(k,str) for k in keys):
                    raise ApiError(400,'TABLES','请检查源表清单，单域最多 500 张。')
                if src['kind']=='SAP':
                    from sap_source import identifier
                    keys = [identifier(k.strip().upper()) for k in keys]
                elif not set(keys).issubset({t['id'] for t in tables}):
                    raise ApiError(400,'TABLES','仅可关联当前来源下的源表。')
                links[name] = list(dict.fromkeys(keys))
                db.execute('INSERT OR REPLACE INTO source_domains VALUES(?,?,?)',
                           (sid,name,json.dumps(links[name],ensure_ascii=False)))
            db.commit()
    return dict(groups=[dict(name=n,tables=links.get(n)) for n in names],
                tables=[dict(id=t['id'],name=t['table_name']) for t in tables])
