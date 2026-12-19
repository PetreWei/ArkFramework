"""Build an optional, read-only workspace index from a local gamedata directory."""
import argparse
import json
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def field(value):
    return " ".join(str(value if value is not None else "").split())


def difficulty(stage):
    if stage["difficulty"] != "NORMAL":
        return {"FOUR_STAR": "突袭", "SIX_STAR": "六星"}.get(stage["difficulty"], stage["difficulty"])
    return {"EASY": "剧情", "NORMAL": "标准", "TOUGH": "磨难"}.get(stage.get("diffGroup"), "普通")


def spawns(level, names):
    for wi, wave in enumerate(level.get("waves") or [], 1):
        for fi, fragment in enumerate(wave.get("fragments") or [], 1):
            for action in fragment.get("actions") or []:
                if action.get("actionType") != "SPAWN":
                    continue
                key = action.get("key") or "?"
                conditional = (action.get("randomSpawnGroupKey") or action.get("hiddenGroup")
                               or action.get("randomType") not in (None, "ALWAYS")
                               or action.get("refreshType") not in (None, "ALWAYS"))
                yield ("A", wi, fi, action["preDelay"], action["count"], action["interval"],
                       action["routeIndex"], key, names.get(key, {}).get("name") or key,
                       int(bool(conditional)))


def build(root, output):
    stages = read(root / "excel/stage_table.json")["stages"]
    enemies = read(root / "excel/enemy_handbook_table.json")["enemyData"]
    levels = root / "levels"
    paths = {p.relative_to(levels).with_suffix("").as_posix().lower(): p for p in levels.rglob("*.json")}
    total = actions = missing = empty = 0
    tmp = output.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as stream:
        def emit(*fields):
            print(*(field(f) for f in fields), sep="\t", file=stream)
        emit("ARK_WAVES_2")
        for key, stage in stages.items():
            file = paths.get((stage.get("levelId") or "").lower())
            if not file:
                missing += 1
                continue
            level = read(file)
            rows = list(spawns(level, enemies))
            if not rows:
                empty += 1
                continue
            emit("S", key, stage.get("code") or key, stage.get("name") or "-", difficulty(stage),
                 int(bool(level.get("branches"))), stage["levelId"])
            for row in rows:
                emit(*row)
            total += 1
            actions += len(rows)
    if not total:
        raise ValueError("No indexed stages")
    tmp.replace(output)
    print(f"{total} stages, {actions} spawn records, {missing} missing levels, {empty} without main spawns")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gamedata", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.gamedata, args.output)
