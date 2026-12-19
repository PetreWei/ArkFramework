"""Offline-only test with no installed game or user data."""
import json
from pathlib import Path
import sys
import tempfile

from web_host import fixture, run

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/catalog"))
from build_offline_catalog import detail


def sample():
    action = dict(actionType="SPAWN", key="unit", count=2, routeIndex=0, preDelay=1, interval=2)
    point = dict(col=0, row=0)
    level = dict(
        mapData=dict(tiles=[dict(tileKey="tile_start", buildableType="NONE")], map=[[0]]),
        routes=[dict(startPosition=point, endPosition=point), None],
        waves=[dict(preDelay=3, fragments=[dict(actions=[action])])],
        branches={"trigger": dict(phases=[dict(actions=[dict(action, key="unknown")])])},
        enemyDbRefs=[dict(id="unit", level=1)])
    hp = dict(m_defined=True, m_value=50)
    db = {"unit": [dict(level=0, enemyData=dict(attributes=dict(maxHp=hp))),
                   dict(level=1, enemyData=dict(attributes={}))]}
    doc = detail("main", level, db)
    assert doc["enemies"][0]["hp"] == "50" and doc["enemies"][1]["name"] == "unknown"
    assert doc["branchCount"] == doc["conditional"] == 2
    assert [e["route"] for e in doc["events"]] == [0, -1]
    return json.dumps(doc)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        fixture(root)
        folder = root / "data/catalog-v1"
        folder.mkdir()
        (folder/"metadata.json").write_text('{"ops":{},"filters":{}}')
        for name in ("main", "unindexed"):
            (folder/f"stage-{name}.json").write_text(sample())
        run(sys.argv[1], root, False, offline=True)
        assert not (root/"workspace.db").exists()
