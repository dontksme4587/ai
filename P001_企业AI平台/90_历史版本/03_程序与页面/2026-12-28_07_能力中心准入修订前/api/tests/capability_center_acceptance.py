import json
import sqlite3
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "src" / "modules"))
sys.path.insert(0, str(ROOT / "src" / "modules" / "brain"))

import capability_center


class Engine:
    def __init__(self, directory):
        self.data_dir = Path(directory)


class Handler:
    def __init__(self, directory):
        self.engine = Engine(directory)


def request(handler, action, body):
    return capability_center._write(handler, action, body)


def main():
    with tempfile.TemporaryDirectory() as directory:
        handler = Handler(directory)
        state = capability_center.snapshot(handler)
        assert len(state["capabilities"]) >= 10
        request(handler, "provider.create", {"id": "local.provider", "name": "本地平台", "kind": "platform"})
        request(handler, "instance.create", {"id": "local.instance", "provider_id": "local.provider", "name": "本机实例", "endpoint_ref": "local"})
        request(handler, "instance.activate", {"id": "local.instance"})
        request(handler, "instance.health", {"id": "local.instance", "health": "healthy", "reason": "本地检查"})
        request(handler, "capability.register", {"id": "TEST.DEMO", "name": "测试能力", "category": "测试", "contract": {"version": 1}})
        try:
            request(handler, "capability.register", {"id": "TEST.DEMO", "version": 1, "name": "重复能力"})
        except Exception as exc:
            assert getattr(exc, "code", "") == "DUPLICATE"
        else:
            raise AssertionError("duplicate capability was accepted")
        request(handler, "capability.test", {"capability_id": "TEST.DEMO", "version": 1, "mode": "contract", "status": "passed", "evidence": {"scope": "schema"}})
        request(handler, "capability.publish", {"id": "TEST.DEMO", "version": 1})
        request(handler, "route.create", {"id": "route.demo", "standard_id": "TEST.DEMO", "capability_id": "TEST.DEMO", "capability_version": 1, "instance_id": "local.instance", "priority": 10})
        assert capability_center.route_preview(handler, {"standard_id": "TEST.DEMO"})["status"] == "matched"
        request(handler, "instance.health", {"id": "local.instance", "health": "unhealthy"})
        assert capability_center.route_preview(handler, {"standard_id": "TEST.DEMO"})["code"] == "NO_MATCH"
        impact = capability_center.impact(handler, "TEST.DEMO")
        assert impact["deletable"] is True
        state = capability_center.snapshot(handler)
        assert any(x["action"] == "capability.publish" for x in state["audit"])
    print("capability center acceptance passed")


if __name__ == "__main__":
    main()
