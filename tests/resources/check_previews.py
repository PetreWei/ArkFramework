"""Validate every supplemental document, including reference integrity."""
from pathlib import Path
import json
import sys


def verify(root):
    rows = json.loads((root / "metadata.json").read_bytes())
    report = json.loads((root / "coverage.json").read_bytes())
    assert len(rows) == len({r["id"] for r in rows}) == report["added"]
    assert report["files"] == (report["baseLevels"] + report["levels"] +
                               report["training"] + len(report["unassigned"]))
    for row in rows:
        key = row["id"]
        path = root / ("stage-" + key + ".json")
        if row["preview"] == "record":
            assert not path.exists() and key in report["missing"], key
            continue
        assert path.stat().st_size <= 1024 * 1024, key
        data = json.loads(path.read_bytes())
        cells = data["cells"]
        assert data["id"] == key and cells and cells[0], key
        assert all(len(line) == len(cells[0]) for line in cells), key
        if row["preview"] == "map":
            assert not (data["events"] or data["enemies"] or data["routes"]), key
        for event in data["events"]:
            assert 0 <= event["enemy"] < len(data["enemies"]), key
            assert -1 <= event["route"] < len(data["routes"]), key
    print(f"Verified {len(rows)} supplemental records")


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
