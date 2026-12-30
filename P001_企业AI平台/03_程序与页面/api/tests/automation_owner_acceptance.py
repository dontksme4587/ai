"""Single-owner failover and duplicate dispatch, isolated loopback processes only."""
import concurrent.futures, json, socket, subprocess, sys, tempfile, time
from urllib.request import Request,urlopen
from pathlib import Path

def verify():
    root=Path(__file__).resolve().parents[2]
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with tempfile.TemporaryDirectory() as directory:
        args=[sys.executable,'-B','api/src/modules/brain/app.py','--data-dir',directory,'--port',str(port),'--site-dir',str(root/'web/src/pages')]
        procs=[]
        def launch(*opts):
            p=subprocess.Popen(args+list(opts),cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            procs.append(p)
            return p
        def call(action,**fields):
            payload=dict(action=action,confirmed=True,operation_id=action,reason='隔离进程测试',**fields)
            req=Request(f'http://127.0.0.1:{port}/api/automation/workspace',json.dumps(payload).encode(),{'Content-Type':'application/json'})
            with urlopen(req,timeout=10) as result:return json.load(result)
        def wait(p):
            for _ in range(120):
                assert p.poll() is None,'server exited'
                try:return call('read')
                except OSError:time.sleep(.2)
            raise AssertionError('server not ready')
        try:
            primary=launch()
            wait(primary)
            other=launch()
            assert other.wait(timeout=15)!=0
            spare=launch('--standby')
            t=call('task',name='目录核对',target=dict(kind='catalog'),inputs=dict(methods=['D07.FILE']),triggers=[dict(kind='manual')])
            call('enable',**t)
            with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
                results=list(pool.map(lambda _:call('run',key='0',**t),range(24)))
            assert len({x['id'] for x in results})==1 and sum(not x.get('replayed') for x in results)==1
            for _ in range(60):
                records=call('read')['jobs']
                if records[0]['state']=='completed':break
                time.sleep(.5)
            assert len(records)==1 and records[0]['state']=='completed'
            assert spare.poll() is None
            primary.terminate()
            primary.wait(timeout=10)
            restored=wait(spare)
            assert restored['jobs']==records and call('run',key='0',**t)['replayed']
            print('PASS 24 concurrent deliveries / one job / second owner denied / local standby recovery')
        finally:
            for p in reversed(procs):
                if p.poll() is None:p.terminate()
                p.wait(timeout=10)

if __name__=='__main__':verify()
