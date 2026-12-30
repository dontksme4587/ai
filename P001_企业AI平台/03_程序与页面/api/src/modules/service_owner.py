"""Local development database owner. OS releases the lock when its process exits."""
import os,time,sys

_locks={}

def acquire(directory,standby=False):
    import json
    from pathlib import Path
    CFG=json.loads((Path(__file__).resolve().parents[1]/'config/automation.json').read_text('utf8'))
    path=(directory/'.platform-owner.lock').resolve()
    if path in _locks:return
    f=path.open('a+b')
    if not f.tell():f.write(b'\0');f.flush()
    while True:
        try:
            f.seek(0)
            if os.name=='nt':
                import msvcrt
                msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
            else:
                import fcntl
                fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            break
        except (BlockingIOError,PermissionError):
            if not standby:
                f.close()
                raise SystemExit('运行目录已被另一服务占用，未启动重复调度。')
            time.sleep(CFG['standby_seconds'])
    _locks[path]=f
    if standby:print('备用进程已取得本机运行目录锁。',file=sys.stderr,flush=True)

