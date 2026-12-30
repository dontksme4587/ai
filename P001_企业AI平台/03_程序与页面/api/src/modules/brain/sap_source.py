"""Local SAP connector. Credentials are stored separately in Windows."""
import capability_runtime as runtime
import json
import logging
from pathlib import Path
import re
import subprocess
import sys

from engine import ApiError, new_id, now_str
from source_domains import require_assignment, source
import sap_credentials
import brain_config
import secrets
import hmac
import time
from threading import Lock

_tests = {}
_lock = Lock()
_import_lock = Lock()

MESSAGES = {
    'LOGIN':'连接或登录失败，请检查网络、账号、密码及客户端，避免连续重试。',
    'IDENTITY':'登录系统与所填系统标识、实例或客户端 不一致，已停止读取。',
    'FUNCTION':'无法调用 Z_AI_DYNAMIC_QUERY，请确认 SAP 已部署、激活并授权该函数及接口参数。未回退读表。',
    'DENIED':'SAP 端拒绝访问，请核对表访问策略、函数版本和账号显示权限。',
    'SCHEMA':'SAP 字典表、字段或主键不可用，请核对活动定义。',
    'PLAN':'源端不支持本次查询计划，请核对关联、条件和字段。',
    'PROTOCOL':'Z_AI_DYNAMIC_QUERY 返回结构与协议 v1 不一致。',
    'EXECUTE':'SAP 源端查询失败，请核对函数权限、字段类型及关联条件。',
    'LIMIT':'查询超过源端安全上限，未使用截断结果。',
    'SDK':'本机 SAP RFC 运行库不可用或返回格式异常。',
}


def connection(data):
    if not isinstance(data, dict):
        raise ApiError(400,'SAP_CONFIG','缺少连接参数，请从企业业务系统重新配置来源。')
    def field(key, pattern, hint):
        value = data.get(key,'')
        if not isinstance(value,str) or not re.fullmatch(pattern,value.strip()):
            raise ApiError(400,'SAP_CONFIG',hint)
        return value.strip()
    host = field('ashost',r'[A-Za-z0-9.-]{1,253}','请填写服务器 IP 或域名，不含协议和端口。')
    if not all(re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?',part) for part in host.split('.')):
        raise ApiError(400,'SAP_CONFIG','应用服务器地址格式无效。')
    if re.fullmatch(r'[0-9.]+',host):
        import ipaddress
        try:
            ipaddress.IPv4Address(host)
        except ValueError:
            raise ApiError(400,'SAP_CONFIG','应用服务器 IPv4 地址无效。') from None
    return dict(ashost=host,
                sysnr=field('sysnr',r'[0-9]{2}','实例编号须为两位数字。'),
                sid=field('sid',r'[A-Za-z][A-Za-z0-9]{2}','系统标识须为三位字母或数字，以字母开头。').upper(),
                client=field('client',r'[0-9]{3}','客户端须为三位数字。'),
                lang=field('lang',r'[A-Za-z]{2}','请输入两位登录语言代码。').upper(),
                saprouter=field('saprouter',r'(?i)(?:/H/[a-z0-9.-]+(?:/S/[a-z0-9_-]+)?)*',
                                'SAProuter 仅支持 /H/主机/S/服务 形式，不接受含口令的路由。'))


def identifier(value):
    if not isinstance(value,str) or not re.fullmatch(r'[A-Z0-9_][A-Z0-9_]{0,29}',value):
        raise ApiError(400,'SAP_NAME','请输入有效的 SAP 表名或字段名。')
    return value


def check_table(value):
    name = identifier(value)
    patterns = brain_config.value('sap', 'blocked_tables')
    if not isinstance(patterns, list) or any(
            not isinstance(p, str) or not re.fullmatch(r'[A-Z0-9_]{1,30}[*]?', p)
            for p in patterns):
        raise ApiError(503, 'SAP_POLICY', 'SAP 黑名单配置缺失或格式错误，请检查配置。')
    if any(name.startswith(p[:-1]) if p.endswith('*') else name == p for p in patterns):
        raise ApiError(403, 'SAP_TABLE_DENIED', f'SAP 表 {name} 在平台黑名单中，禁止访问。')
    return name


def invoke(action, body, selection=None, *, deadline=None):
    fn=runtime.governed('D04.RFC')(_invoke) if action in ('fields','query') else _invoke
    return fn(action,body,selection,deadline=deadline)


def _invoke(action, body, selection=None, *, deadline=None):
    user, password = body.get('user'), body.get('password')
    if not all(isinstance(x,str) and 0<len(x)<=128 and '\0' not in x for x in (user,password)):
        raise ApiError(400,'SAP_LOGIN','请输入 SAP 账号和密码。')
    req = dict(action=action,user=user,password=password,connection=connection(body.get('connection')))
    if action=='fields':
        req['plan']=dict(protocol=1,operation='fields',tables=[dict(tab=check_table(selection['table']))])
        if selection.get('profile'):
            req['profile_limit']=brain_config.number('query_planner','sample_root_keys')
    elif action=='query':
        tables=(selection or {}).get('tables')
        if not isinstance(tables,list) or not tables:
            raise ApiError(400,'SAP_PLAN','查询计划缺少源表。')
        for table in tables:
            check_table(table.get('tab') if isinstance(table,dict) else None)
        req['plan']=selection
    elif action!='ping':
        raise ApiError(400,'SAP_ACTION','只支持连接测试、字典和受控查询。')
    timeout=brain_config.number('sap','worker_timeout_seconds')
    if deadline is not None:
        timeout=min(timeout,deadline-time.monotonic())
    if timeout<=0:
        raise ApiError(504,'SAP_TIMEOUT','取数时限已到，未发起下一次 SAP 调用。')
    try:
        run = subprocess.run([sys.executable,'-I','-B','-X','utf8',str(Path(__file__).with_name('sap_worker.py'))],
                             input=json.dumps(req).encode(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             timeout=timeout, creationflags=subprocess.CREATE_NO_WINDOW)
        result = json.loads(run.stdout)
    except subprocess.TimeoutExpired:
        raise ApiError(504,'SAP_TIMEOUT','SAP 响应超时，未保存数据。') from None
    except (ValueError,OSError):
        raise ApiError(502,'SAP_SDK',MESSAGES['SDK']) from None
    if result.get('error'):
        code = result['error']
        raise ApiError(502,'SAP_'+code,MESSAGES.get(code,MESSAGES['SDK']))
    result.pop('error',None)
    if action=='fields' and not result.get('fields'):
        raise ApiError(502,'SAP_PROTOCOL',MESSAGES['PROTOCOL'])
    return result


def handle(engine, action, body):
    if not isinstance(body,dict):
        raise ApiError(400,'SAP_INPUT','请求格式错误。')
    if action=='edit':
        src = source(engine,body.get('source_id'))
        if src['kind']!='SAP': raise ApiError(400,'SAP_SOURCE','请选择 SAP 来源。')
        config = connection(body.get('connection'))
        user,password=body.get('user'),body.get('password')
        if not isinstance(user,str): user=''
        if not isinstance(password,str): password=''
        if not user.strip() or not password:
            try:
                saved_auth = sap_credentials.load(src['id'], config)
                user = user.strip() or saved_auth['user']
                password = password or saved_auth['password']
            except ApiError:
                raise ApiError(400,'SAP_LOGIN','首次编辑必须填写 SAP 账号和密码。')
        result=invoke('ping',dict(body,connection=config))
        import datetime
        name=str(body.get('label') or '').strip()[:60] or f"SAP {config['sid']} · {config['client']}"
        saved=engine.store.update_source(src['id'],{'name':name,'description':json.dumps({'connection':config},ensure_ascii=False),'updated_at':now_str()})
        if not saved: raise ApiError(404,'SOURCE','数据源不存在。')
        sap_credentials.save(src['id'],config,{'user':user.strip(),'password':password})
        engine.store.update_sap_selections(src['id'],config)
        return dict(result,source={'id':src['id'],'name':name},notice='数据源和本机凭据已更新。')
    if action=='authorize':
        src = source(engine,body.get('source_id'))
        if src['kind']!='SAP':
            raise ApiError(400,'SAP_SOURCE','请选择 SAP 来源。')
        config = connection(json.loads(src['description']).get('connection'))
        result = invoke('ping',dict(body,connection=config))
        sap_credentials.save(src['id'],config,body)
        return result
    if action=='ping':
        config = connection(body.get('connection'))
        result = invoke('ping',body)
        token = secrets.token_urlsafe(32)
        proof = hmac.digest(token.encode(),json.dumps([body['user'],body['password']]).encode(),'sha256')
        with _lock:
            for key, (expires, _, _) in list(_tests.items()):
                if expires <= time.monotonic():
                    del _tests[key]
            _tests[token] = (time.monotonic()+600,config,proof)
        return dict(result, ticket=token)
    if action=='save':
        config = connection(body.get('connection'))
        label = str(body.get('label') or '').strip()[:60] or f"SAP {config['sid']} · {config['client']}"
        with _lock:
            token = str(body.get('ticket',''))
            expires, tested, proof = _tests.get(token,(0,None,None))
            actual = hmac.digest(token.encode(),json.dumps([body.get('user'),body.get('password')]).encode(),'sha256')
            if tested!=config or expires<=time.monotonic() or not hmac.compare_digest(proof,actual):
                raise ApiError(409,'SAP_TEST','连接未通过测试、已变更或已超时，请重新测试。')
            for saved in engine.store.list_sources():
                if saved['kind']=='SAP' and json.loads(saved['description']).get('connection')==config:
                    sap_credentials.save(saved['id'],config,body)
                    del _tests[token]
                    return dict(source=dict(id=saved['id']),notice='此连接已保存，已定位到原数据源。')
            now = now_str()
            sid = new_id('s')
            sap_credentials.save(sid,config,body)
            engine.store.insert_source(dict(id=sid,name=label,kind='SAP',
                description=json.dumps(dict(connection=config)),created_at=now,updated_at=now))
            del _tests[token]
        return dict(source=dict(id=sid),notice='已保存系统连接。点击「业务域」指定源表。')
    if action not in ('fields','metadata'):
        raise ApiError(400,'SAP_ACTION','仅支持配置字段元数据，请刷新页面。')
    src = source(engine,body.get('source_id'))
    if src['kind'] != 'SAP':
        raise ApiError(400,'SAP_SOURCE','请选择 SAP 数据源。')
    config = connection(json.loads(src['description']).get('connection'))
    table = check_table(body.get('table'))
    domain = body.get('domain')
    require_assignment(engine,src['id'],domain,table)
    names = body.get('fields')
    if action == 'metadata' and (not isinstance(names,list) or not names or
            not all(isinstance(n,str) for n in names) or len(set(names)) != len(names)):
        raise ApiError(400,'SAP_FIELDS','请至少选择一个字段，且不能重复。')
    auth = sap_credentials.load(src['id'],config)
    existing=next((t for t in engine.store.list_tables() if t['source_id']==src['id'] and t['table_name']==table),None)
    result = invoke('fields',dict(auth,connection=config),dict(table=table,profile=action=='fields' and not existing))
    if action == 'fields':
        keys=(result.get('meta') or [{}])[0].get('keys',[])
        before={m['raw']:m for m in existing['mapping']} if existing else {}
        after={x['name']:x for x in result['fields']}
        if not existing:
            logging.getLogger(__name__).info(
                'SAP 字段推荐 table=%s fields=%d rows=%s selected=%d skipped=%d error=%s',
                table, len(after), result.get('sample_count'), len(result.get('recommended', [])),
                len(result.get('profile_skipped', [])), result.get('profile_error', ''))
        if result.get('profile_error'):
            code=result.pop('profile_error')
            result['profile_notice']='未自动选择字段，可手动移入。'+MESSAGES.get(code,MESSAGES['PROTOCOL'])
        result['configured']=list(before)
        result['changes']=[]
        for name,old in before.items():
            if name not in after:
                result['changes'].append(name+' 已从源端移除')
            elif any(old.get(k) is not None and old[k]!=after[name].get(k) for k in ('length','datatype','decimals')):
                result['changes'].append(name+' 长度、类型或精度有变化')
        if existing and any(m.get('source_keys') and m['source_keys']!=keys for m in existing['mapping']):
            result['changes'].append('源表主键或顺序已改变')
        result['key_fields']=keys
        return result
    columns = {f['name']:f for f in result['fields']}
    if not set(names).issubset(columns):
        raise ApiError(409,'SAP_FIELDS','源表结构已变化，请重新读取字段。')
    from reuse import canonical
    mapping = []
    for i, name in enumerate(names):
        col = columns[name]
        label = col['text'].strip() or name
        mapping.append(dict(pos=i,raw=name,label=label,status='auto',manual=False,
                            role="普通属性",note='',length=col['length'],datatype=col.get('datatype'),
                            decimals=col.get('decimals'),source_keys=(result.get('meta') or [{}])[0].get('keys',[])))
    with _import_lock:
        require_assignment(engine,src['id'],domain,table)
        if source(engine,src['id'])['description'] != src['description']:
            raise ApiError(409,'SOURCE_CHANGED','连接已改变，请重新读取字段。')
        for t in engine.store.list_tables():
            if t['source_id']==src['id'] and t['table_name']==table:
                if t['file_format']=='sap_metadata' and [m['raw'] for m in t['mapping']]==names:
                    return dict(source=dict(id=src['id']),tables=[engine._summary(t,src['name'])],notice='字段配置已存在。')
                raise ApiError(409,'SAP_EXISTS','该表已有不同配置，请刷新并查看源表详情。')
        tid, now = new_id('t'), now_str()
        common = dict(file_name=table,sheet_name=table,sheet_index=0,header_row=0,
                      mapping_version='m1',created_at=now)
        entry = dict(common,id=tid,source_id=src['id'],table_name=table,
                     origin=f"{src['name']} / {domain} / {table}",file_format='sap_metadata',
                     enabled=1,mapping=mapping,mapping_status='complete',current_version='v1',
                     range_mode='仅元数据',sync_mode='不适用',updated_at=now,
                     sap_selection=dict(table=table,domain=domain,fields=names,connection=config))
        version = dict(common,id=new_id('v'),table_id=tid,version_no=1,version_label='v1',
                       status='usable',raw_sha256='',content_sha256='',
                       structure_sha256=canonical.structure_signature(0,names),columns=names,
                       mapping_snapshot=mapping,total_rows=0,valid_rows=0,bad_rows=0,
                       duplicate_rows=0,conflict_rows=0,alerts=[],rows_path='',note='仅字段元数据')
        engine.store.register_metadata(entry,version)
        return dict(source=dict(id=src['id']),tables=[engine._summary(entry,src['name'])],
                    notice=f'{table} 已保存 {len(names)} 个字段，可用于数据对象建模。')
