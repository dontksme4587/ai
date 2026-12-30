"""Agent orchestration acceptance checks for the guided strategy co-build bridge."""
import json
import sqlite3
import tempfile
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1] / "src"
BRAIN = ROOT / "modules" / "brain"
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(BRAIN))
import guided


def main():
    with tempfile.TemporaryDirectory() as td:
        db = sqlite3.connect(Path(td) / "guided.sqlite")
        db.row_factory = sqlite3.Row
        guided.setup(db)
        plan = {
            "task": "a" * 32,
            "rev": 1,
            "goal": "制定销售计划调整策略",
            "source": "source-1",
            "sourceName": "S4H",
            "domain": "MM业务域",
            "direction": "forward",
            "ready": ["table-1", "data-1"],
            "items": {
                "table-1": {"id": "table-1", "kind": "table", "name": "VBAK", "selected": True, "deps": []},
                "data-1": {"id": "data-1", "kind": "data", "name": "销售订单", "selected": True, "deps": ["table-1"]},
            },
        }
        db.execute("INSERT INTO plans VALUES(?,?,?,?,?)", (plan["task"], 1, "tester", "2026-12-28T00:00:00", json.dumps(plan, ensure_ascii=False)))
        db.commit()
        original = guided.results
        guided.results = lambda _h, _db, _p: {
            "table-1": {"state": "done", "note": "完成"},
            "data-1": {"state": "ready", "note": "等待上游"},
        }
        try:
            out = guided.overview(object(), db)
        finally:
            guided.results = original
        assert len(out["plans"]) == 1
        row = out["plans"][0]
        assert row["task"] == plan["task"]
        assert row["counts"]["done"] == 1
        assert row["counts"]["ready"] == 1
        assert row["status"] == "awaiting_execution"
        db.close()
    print("agent orchestration acceptance passed")


if __name__ == "__main__":
    main()


