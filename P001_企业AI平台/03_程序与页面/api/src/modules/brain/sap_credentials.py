"""Per-source generic credentials, local to the current Windows login."""
import ctypes as c
from ctypes import wintypes as w
import hashlib
import json
from engine import ApiError


class Credential(c.Structure):
    _fields_ = [('flags',w.DWORD),('type',w.DWORD),('target',w.LPWSTR),
                ('comment',w.LPWSTR),('modified',w.FILETIME),('size',w.DWORD),
                ('blob',c.c_void_p),('persist',w.DWORD),('count',w.DWORD),
                ('attributes',c.c_void_p),('alias',w.LPWSTR),('user',w.LPWSTR)]


def target(sid, config):
    key = json.dumps(config,sort_keys=True).encode()
    return ('P001/Model/' if sid=='brain-openai' else 'P001/Capability/' if sid.startswith('ucc.') and 'instance' in config else 'P001/SAP/')+sid+'/'+hashlib.sha256(key).hexdigest()


def save(sid, config, body):
    data = body['password'].encode('utf-16-le')
    buf = c.create_string_buffer(data)
    item = Credential(type=1,target=target(sid,config),user=body['user'],
                      size=len(data),blob=c.cast(buf,c.c_void_p),persist=2)
    try:
        if not c.windll.advapi32.CredWriteW(c.byref(item),0):
            raise ApiError(500,'CREDENTIAL_SAVE','Windows 凭据管理器保存失败，请检查本机权限。')
    finally:
        c.memset(buf,0,len(data))


def has(sid, config):
    item = c.POINTER(Credential)()
    ok = bool(c.windll.advapi32.CredReadW(c.c_wchar_p(target(sid,config)),1,0,c.byref(item)))
    if ok: c.windll.advapi32.CredFree(item)
    return ok


def load(sid, config):
    item = c.POINTER(Credential)()
    if not c.windll.advapi32.CredReadW(c.c_wchar_p(target(sid,config)),1,0,c.byref(item)):
        raise ApiError(409,'CREDENTIAL_REQUIRED','请先在数据来源处点击「更新授权」，完成一次 SAP 登录。')
    try:
        return dict(user=item.contents.user,
                    password=c.string_at(item.contents.blob,item.contents.size).decode('utf-16-le'))
    finally:
        c.windll.advapi32.CredFree(item)

