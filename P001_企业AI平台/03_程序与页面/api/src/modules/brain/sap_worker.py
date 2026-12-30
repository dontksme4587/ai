"""One isolated SAP NW RFC session per request. Credentials travel only on stdin."""
import ctypes as c
import json
import re
import sys

P, W, U = c.c_void_p, c.c_wchar_p, c.c_uint
MAX_RESPONSE = 16_000_000


class Parameter(c.Structure):
    _fields_ = [('name', W), ('value', W)]


class Attributes(c.Structure):
    # RFC_ATTRIBUTES prefix plus room for remaining SDK fields.
    _fields_ = [(k, c.c_wchar * n) for k, n in (
        ('dest',65), ('host',101), ('partner',101), ('number',3),
        ('sid',9), ('client',4), ('tail',4096))]


class Failure(Exception):
    pass


class Session:
    def __init__(self):
        self.lib = c.WinDLL('sapnwrfc.dll', winmode=0x800)  # System32
        self.err = c.create_string_buffer(16384)
        self.stage = 'LOGIN'
        for name, args in {
            'OpenConnection': [P,U], 'Ping':[P], 'GetConnectionAttributes':[P,P],
            'CloseConnection':[P], 'GetFunctionDesc':[P,W], 'CreateFunction':[P],
            'DestroyFunction':[P], 'Invoke':[P,P], 'SetString':[P,W,W,U],
            'GetStringLength':[P,W,P], 'GetString':[P,W,P,U,P],
        }.items():
            fn = getattr(self.lib, 'Rfc'+name)
            fn.argtypes = args + [P]
            fn.restype = P if name in ('OpenConnection','GetFunctionDesc','CreateFunction') else c.c_int

    def call(self, name, *args):
        fn = getattr(self.lib, 'Rfc'+name)
        result = fn(*args, self.err)
        if (not result if fn.restype == P else result != 0):
            raise Failure(self.stage)
        return result

    def query(self, plan):
        self.stage = 'FUNCTION'
        desc = self.call('GetFunctionDesc', self.conn, 'Z_AI_DYNAMIC_QUERY')
        func = self.call('CreateFunction', desc)
        try:
            payload = json.dumps(plan, ensure_ascii=True, separators=(',', ':'))
            self.call('SetString',func,'IV_REQUEST',payload,len(payload))
            self.stage = 'EXECUTE'
            self.call('Invoke',self.conn,func)
            self.stage = 'PROTOCOL'
            size = U()
            self.call('GetStringLength',func,'EV_RESPONSE',c.byref(size))
            if not 0 < size.value <= MAX_RESPONSE:
                raise Failure('LIMIT')
            buf = c.create_unicode_buffer(size.value+1)
            self.call('GetString',func,'EV_RESPONSE',buf,len(buf),c.byref(size))
            result = json.loads(buf.value)
            if not isinstance(result,dict) or result.get('protocol') != 1:
                raise Failure('PROTOCOL')
            if result.get('error'):
                raise Failure(result['error'] if result['error'] in
                              ('DENIED','SCHEMA','LIMIT','PLAN','EXECUTE') else 'PROTOCOL')
            if result.get('operation') != plan['operation']:
                raise Failure('PROTOCOL')
            return result
        finally:
            self.lib.RfcDestroyFunction(func,self.err)

    def field_defaults(self, result, table, limit):
        # Keep sample values inside this short-lived RFC worker.
        fields = result.get('fields') or []
        meta = result.get('meta') or []
        if not fields or len(meta) != 1 or meta[0].get('tab') != table or not meta[0].get('keys'):
            raise Failure('SCHEMA')
        # Skip unsupported columns individually, retaining the full dictionary.
        supported = [f for f in fields if re.fullmatch('[A-Z0-9_]{1,30}', f['name'])
                     and f.get('datatype') not in ('RAW', 'RAWSTRING', 'LRAW', 'LCHR')]
        columns = [f['name'] for f in supported]
        result['profile_skipped'] = [f['name'] for f in fields if f not in supported]
        if not columns or not set(meta[0]['keys']).issubset(columns):
            raise Failure('SCHEMA')
        sample = self.query(dict(protocol=1, operation='sample',
            tables=[dict(tab=table, kind='ROOT', cols=columns)], links=[], filters=[]))
        rows = sample.get('records')
        width = len(columns) + len(meta[0]['keys'])
        if (sample.get('meta') != meta or not isinstance(rows, list) or limit <= 0 or
                any(not isinstance(row, list) or len(row) != width or
                    not all(isinstance(v, str) for v in row) for row in rows)):
            raise Failure('PROTOCOL')
        rows = rows[:limit]
        def populated(value, datatype):
            value = value.strip()
            return bool(value) and not (datatype == 'DATS' and value == '00000000')
        result['recommended'] = [col['name'] for i, col in enumerate(supported)
            if any(populated(row[i], col.get('datatype')) for row in rows)]
        result['sample_count'] = len(rows)

    def run(self, req):
        config = req['connection']
        params = {k:config[k] for k in ('ashost','sysnr','client','lang','saprouter') if config[k]}
        params.update(user=req['user'], passwd=req['password'], trace='0')
        values = (Parameter*len(params))(*(Parameter(k,v) for k,v in params.items()))
        self.conn = self.call('OpenConnection',values,len(values))
        try:
            self.call('Ping',self.conn)
            attr = Attributes()
            self.call('GetConnectionAttributes', self.conn, c.byref(attr))
            if (attr.sid.strip(),attr.client.strip(),attr.number.strip())!=(config['sid'],config['client'],config['sysnr']):
                raise Failure('IDENTITY')
            if req['action']=='ping':
                return dict(system=attr.sid.strip(),client=attr.client.strip(),instance=attr.number.strip())
            result = self.query(req['plan'])
            if req['action'] == 'fields':
                result.pop('records', None)
                if 'profile_limit' in req:
                    try:
                        self.field_defaults(result, req['plan']['tables'][0]['tab'], req['profile_limit'])
                    except Failure as exc:
                        result['profile_error'] = str(exc)
            return result
        finally:
            self.lib.RfcCloseConnection(self.conn,self.err)


if __name__ == '__main__':
    try:
        output = Session().run(json.load(sys.stdin))
    except Failure as exc:
        output = dict(error=str(exc))
    except Exception:
        output = dict(error='SDK')
    print(json.dumps(output))
