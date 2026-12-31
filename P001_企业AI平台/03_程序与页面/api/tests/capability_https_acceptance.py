"""Isolated TLS transport check using the actual local fetch method catalog.

Only this test needs cryptography to issue an ephemeral localhost certificate.
No machine trust store, account credential, business data or global config changes.
"""
import json
import os
import ssl
import sys
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlsplit
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

base=Path(__file__).resolve().parents[1]/'src/modules'
sys.path[:0]=[str(base),str(base/'brain')]
import capability_center as cc
import fetch_methods


def server_tls(directory):
    now=datetime.now(timezone.utc)
    name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'localhost')])
    private=ec.generate_private_key(ec.SECP256R1())
    cert=(x509.CertificateBuilder().issuer_name(name).subject_name(name).public_key(private.public_key())
          .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(minutes=1))
          .not_valid_after(now+timedelta(hours=1))
          .add_extension(x509.BasicConstraints(ca=True,path_length=None),critical=True)
          .add_extension(x509.SubjectAlternativeName([x509.DNSName('localhost')]),critical=False)
          .sign(private,hashes.SHA256()))
    pem=directory/'cert.pem'
    pem.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    key=directory/'key.pem'
    key.write_bytes(private.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(pem,key)
    return context,pem


class Catalog(BaseHTTPRequestHandler):
    def reply(self,obj):
        data=json.dumps(obj).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path=='/openapi.json':
            fields={k:dict(type=t) for k,t in cc.CATALOG['outputs'].items()}
            op=dict(operationId='readMethods',responses={'200':{'content':{'application/json':{
                'schema':{'type':'object','properties':fields}}}}})
            self.reply(dict(openapi='3.0.3',paths={'/methods':dict(get=op)}))
        elif urlsplit(self.path).path=='/methods':
            self.reply(fetch_methods.catalog(self.server.directory))
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path!='/methods': return self.send_error(405)
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        result=fetch_methods.catalog(self.server.directory)
        result['items']=[x for x in result['items'] if x['code']==data['code']]
        self.reply(result)


def verify(directory,origin):
    h=SimpleNamespace(engine=SimpleNamespace(data_dir=directory))
    def run(action,**args): return cc._write(h,action,args)
    run('provider.create',id='directory',name='本机目录',kind='https')
    run('instance.create',id='local',provider_id='directory',environment='test',name='本机测试',endpoint_ref=origin)
    run('instance.activate',id='local')
    cc.tick(h)
    item=cc.snapshot(h)['discoveries'][0]
    assert item['operation']=='readMethods' and item['status']=='pending'
    cid=item['item']['id']
    run('discovery.accept',id=cid,digest=item['digest'],confirmed=True)
    run('capability.update',id=cid,name='本机方式',contract=dict(cc.CATALOG,path='/methods',method='GET'))
    run('binding.create',id=cid,instance_id='local')
    job=run('test.start',id=cid,operation_id='check',confirmed=True,instance_ids=['local'])
    for _ in range(200):
        job=run('test.progress',job_id=job['id'])
        if job['status']!='running': break
        time.sleep(.05)
    assert job['status']=='passed' and job['progress']['passed']==6,job
    run('capability.publish',id=cid,confirmed=True)
    args=dict(standard_id=cid,standard_version=1,instance_id='local')
    selected=run('route.preview',**args,operation_id='catalog_read',trace_id='read_trace')
    result=run('invoke',**args,expected=selected,operation_id='catalog_read',trace_id='read_trace',confirmed=True)
    catalog=fetch_methods.catalog(directory)
    assert result['output']=={k:catalog[k] for k in cc.CATALOG['outputs']}
    inst=dict(endpoint_ref=origin)
    c=dict(adapter='https',external_write=False,contract=dict(cc.CATALOG,path='/methods',method='POST',inputs={'code':'string'}))
    code=next(iter(fetch_methods.BUILTIN))
    params=dict(code=code)
    try:
        cc.execute_adapter(h,c,inst,{},params)
    except cc.ApiError as exc:
        assert exc.code=='ORIGIN_DENIED'
    else: raise AssertionError('unapproved POST')
    with patch.dict(cc.POLICY,read_post_urls=[origin+'/methods']):
        assert [x['code'] for x in cc.execute_adapter(h,c,inst,{},params)['items']]==[code]
    print('PASS loopback TLS: discovery, six checks, GET catalog, POST denial and approved read')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as temp,ThreadingHTTPServer(('127.0.0.1',0),Catalog) as server:
        server.directory=Path(temp)
        context,cert=server_tls(server.directory)
        server.socket=context.wrap_socket(server.socket,server_side=True)
        origin='https://localhost:'+str(server.server_port)
        rule=dict(origin=origin,path='/openapi.json',interval_seconds=300)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with patch.dict(os.environ,SSL_CERT_FILE=str(cert)), patch.dict(cc.POLICY,approved_origins=[origin],
                      discovery_sources={'local':rule},read_post_urls=[]):
                verify(server.directory,origin)
        finally:
            server.shutdown()
