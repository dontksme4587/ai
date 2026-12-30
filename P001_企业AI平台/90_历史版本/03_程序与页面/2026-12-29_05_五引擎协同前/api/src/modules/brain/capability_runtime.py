"""Gate internal entry points and collect metadata outside caller transactions."""
from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps
import time
import uuid

_current=ContextVar('capability_execution',default=None)


@contextmanager
def scope(handler,source):
    if _current.get() is not None:
        yield
        return
    state=dict(handler=handler,source=source,root=uuid.uuid4().hex,stack=[],calls=[])
    token=_current.set(state)
    try:
        yield
    finally:
        _current.reset(token)
        if state['calls']:
            import capability_center as cc
            with cc.txn(handler) as db:
                for call in state['calls']:
                    cc.put(db,'call',call['operation_id'],call)


def link(trace,**links):
    state=_current.get()
    if state is not None:
        state['root']=trace
        state.update(links)


def governed(cid):
    def wrap(fn):
        @wraps(fn)
        def run(*args,**kwargs):
            state=_current.get()
            if state is None:
                return fn(*args,**kwargs)
            import capability_center as cc
            trace=uuid.uuid4().hex
            started=time.monotonic()
            stack=state['stack']
            entry=fn.__module__+'.'+fn.__qualname__
            if cid=='D04.RFC' and args and args[0] in ('query','fields'):
                entry+='.'+args[0]
            item=dict(capability_id=cid,capability_version=1,instance_id='platform')
            call=dict(trace_id=trace,session=cc.SESSION,operation_id='local.'+trace,stamp=cc._now(),
                      parent_trace=stack[-1] if stack else state['root'],root_trace=state['root'],
                      source=state['source'],standard_id=cid,standard_version=1,attempts=[item],
                      snapshot=dict(entry=entry,capability_id=cid,version=1))
            for k in ('task_id','task_version','flow_id','flow_version','strategy_id','strategy_version'):
                if state.get(k) is not None: call[k]=state[k]
            stack.append(trace)
            status,code='blocked','NOT_ADMITTED'
            try:
                cc.check_builtin(state['handler'],cid)
                status='failed'
                result=fn(*args,**kwargs)
                status,code='completed','OK'
                return result
            except Exception as exc:
                code=getattr(exc,'code',type(exc).__name__)
                if isinstance(exc,TimeoutError) or str(code).endswith('_TIMEOUT'):
                    status='unknown'
                raise
            finally:
                stack.pop()
                ms=int((time.monotonic()-started)*1000)
                item.update(status=status,reason=code,ms=ms)
                call.update(status=status,elapsed_ms=ms)
                state['calls'].append(call)
        return run
    return wrap

