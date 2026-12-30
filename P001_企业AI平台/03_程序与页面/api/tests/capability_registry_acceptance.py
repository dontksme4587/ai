"""Capability center registration acceptance checks."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "modules"))

from capability_registry import records


def main():
    rows = records()
    ids = {row["capability_id"] for row in rows}
    required = {
        "KNOWLEDGE.PARSE", "KNOWLEDGE.RETRIEVE", "KNOWLEDGE.EXTRACT",
        "QUERY.PLAN", "RULE.VALIDATE", "GRAPH.QUERY", "MODEL.SAMPLING",
        "STRATEGY.EVALUATE", "AI.GUIDED",
    }
    assert required <= ids
    assert len(ids) == len(rows)
    assert all(row["registration"] == "builtin" for row in rows)
    assert all(isinstance(row["implemented"], bool) for row in rows)
    assert all(row["external_write"] is False for row in rows)
    print("capability registry acceptance passed")


if __name__ == "__main__":
    main()
