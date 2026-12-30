"""Isolated HTTP acceptance against read-only backups of the operator's real configuration."""
from pathlib import Path
from contextlib import closing, contextmanager
import sys, os, sqlite3, tempfile, threading, json, uuid, urllib.request, urllib.error

ROOT=Path(__file__).resolve().parents[2]
MODULES=ROOT/'api/src/modules'
sys.path[:0]=[str(MODULES/'brain'),str(MODULES),str(MODULES.parent)]
import app, models_engine, knowledge, coordination

def uid():
    return str(uuid.uuid4())

def require(ok, message):
    if not ok:
        raise AssertionError(message)

@contextmanager
def isolated():
    source=Path(os.environ.get('P001_DATA_DIR') or Path(os.environ['LOCALAPPDATA'])/'P001/development-02')
    temp=ROOT.parent/'99_临时文件'
    temp.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=temp) as d:
        path=Path(d)
        for file in ('ingest.db','models.sqlite','coordination.sqlite','model_calls.sqlite'):
            with closing(sqlite3.connect((source/file).resolve().as_uri()+'?mode=ro',uri=True)) as src, closing(sqlite3.connect(path/file)) as dst:
                src.backup(dst)
                require(dst.execute('pragma quick_check').fetchone()==('ok',),file+' 未通过检查')
        class Handler(app.Handler):
            model_db=path/'models.sqlite'
            engine=app.Engine(app.Store(d),d,str(ROOT/'web/src/pages'),'isolated-live')
            objengine=app.ObjectsEngine(engine.store,d,engine.build)
            bizengine=app.BizEngine(engine.store,objengine,engine.build)
        Handler.knowledge=knowledge.KnowledgeEngine(d, Handler.engine.store)
        Handler.knowledge.handler=Handler
        coordination.capability_center.init(Handler)
        # Wait for scope() to commit capability receipts before disposing the copy.
        class AcceptanceServer(app.DevelopmentServer):
            daemon_threads=False
        with AcceptanceServer(('127.0.0.1',0),Handler) as server:
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            origin='http://127.0.0.1:'+str(server.server_port)
            def api(route,body=None,method=None,expect=None):
                req=urllib.request.Request(origin+'/api/'+route,None if body is None else json.dumps(body).encode(),
                    {'Content-Type':'application/json','Origin':origin},method=method)
                try:
                    with urllib.request.urlopen(req,timeout=180) as resp:
                        result=json.load(resp)
                        print(req.method if method else req.get_method(),route,resp.status,result.get('trace_id',''),flush=True)
                except urllib.error.HTTPError as e:
                    error=json.load(e)['error']
                    print(route,e.code,error['code'],error['message'],flush=True)
                    if expect==error['code']: return error
                    raise
                require(not expect,'expected rejection '+str(expect))
                return result
            api.origin=origin
            try:
                yield Handler,api
            finally:
                server.shutdown()
                thread.join()
