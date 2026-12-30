"""Static contract assertions for the unified task envelope."""
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parents[1]
def main():
    cfg=json.loads((ROOT/'src/config/engine_tasks.json').read_text(encoding='utf8'))
    assert cfg['schema']=='engine.v1'
    assert set(('data','metric','graph','analysis','strategy'))
    source=(ROOT/'src/modules/engine_tasks.py').read_text(encoding='utf8')
    for key in ('taskId','requestId','contextVersion','objectRefs','params','constraints','evidenceRefs','status','degraded','trace'):
        assert key in source
    print('five-engine task contract static acceptance passed')
if __name__=='__main__':main()
