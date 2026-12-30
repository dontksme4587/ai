"""OpenAPI metadata only. Never follow document references to another server."""
import hashlib
import json
import re
from urllib.parse import quote
from engine import ApiError


def check(ok, message):
    if not ok:
        raise ApiError(422,'OPENAPI_INVALID',message)


def parse(doc):
    check(isinstance(doc,dict) and str(doc.get('openapi','')).startswith('3.') and isinstance(doc.get('paths'),dict),'请提供 OpenAPI 3 JSON。')
    def resolve(node,seen=()):
        check(isinstance(node,dict),'接口定义缺少对象。')
        ptr=node.get('$ref')
        if not ptr:
            return node
        check(isinstance(ptr,str) and ptr.startswith('#/') and ptr not in seen,'仅支持无循环的文档内引用。')
        target=doc
        for part in ptr[2:].split('/'):
            name=part.replace('~1','/').replace('~0','~')
            check(isinstance(target,dict) and name in target,'接口引用目标不存在。')
            target=target[name]
        return resolve(target,seen+(ptr,))

    def fields(schema,seen=()):
        obj=resolve(schema)
        check(id(obj) not in seen,'组合结构包含循环引用。')
        result={}
        for parent in obj.get('allOf',[]):
            result.update(fields(parent,seen+(id(obj),)))
        for k,v in obj.get('properties',{}).items():
            t=resolve(v).get('type')
            result[k]=t if isinstance(t,str) else '待补充'
        return result

    def body(obj):
        return resolve(obj).get('content',{}).get('application/json',{}).get('schema',{})

    rows=[]
    for path,raw in doc['paths'].items():
        ops=resolve(raw)
        for verb,op in ops.items():
            if verb not in ('get','post'): continue
            check(isinstance(op,dict),'操作定义无效。')
            code=op.get('operationId') or 'api.'+hashlib.sha256((verb+path).encode()).hexdigest()[:16]
            ins={}
            locations={}
            unsupported=False
            for param in ops.get('parameters',[])+op.get('parameters',[]):
                param=resolve(param)
                location=param.get('in')
                if location not in ('query','path'):
                    unsupported|=bool(param.get('required'))
                    continue
                name=param['name']
                check(locations.get(name,location)==location,'同名参数来自多个位置，请拆分。')
                ins[name]=resolve(param.get('schema',{})).get('type','待补充')
                locations[name]=location
            if unsupported or (verb=='get' and op.get('requestBody')): continue
            if verb=='post':
                content=fields(body(op.get('requestBody',{})))
                check(not set(ins)&set(content),'请求体与路径或查询参数重名。')
                ins.update(content)
                locations.update(dict.fromkeys(content,'body'))
            responses=op.get('responses',{})
            out=next((fields(body(v)) for k,v in responses.items() if k.startswith('2')), {})
            contract=dict(inputs=ins,outputs=out,locations=locations,method=verb.upper(),
                          errors=[x for x in responses if not x.startswith('2')],path=path,
                          meaning='',unit='',scope='',version=1)
            rows.append(dict(id=code,name=op.get('summary') or code,adapter='https' if verb=='get' else 'write',
                             description=verb.upper()+' '+path,contract=contract))
    check(len({r['id'] for r in rows})==len(rows),'操作编号重复。')
    return rows


def request_parts(contract,values,method):
    path=contract['path']
    query,body={},{}
    remaining=set(re.findall(r'\{([\w.-]+)\}',path))
    for k,value in values.items():
        field=contract.get('inputs_map',{}).get(k,k)
        loc=contract.get('locations',{}).get(field,'query' if method=='GET' else 'body')
        if loc=='path':
            check(field in remaining and re.fullmatch(r'[\w.-]+',str(value)) and str(value) not in ('.','..'),'路径参数不合法。')
            path=path.replace('{'+field+'}',quote(str(value),safe=''))
            remaining.remove(field)
        elif loc=='query':
            check(type(value) in (str,int,bool,float),'查询参数仅支持简单值。')
            query[field]=value
        else:
            check(method=='POST' and loc=='body','请核对参数位置。')
            body[field]=value
    check(not remaining and re.fullmatch(r'/[\w./%\-]*',path) and not path.startswith('//') and '..' not in path,'路径参数不完整或不符合约定。')
    return path,query,body


def fingerprint(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()

