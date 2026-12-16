"""Build optional map planning metadata from local game tables."""
import argparse
from pathlib import Path
import re
from build_previews import level_key, read, write


def clean(text):
    return re.sub(r"<(?:[@$][^>]*|/[^>]*)>", "", text or "").replace("\\n", "\n").strip()


def point(pos):
    return [pos["col"], pos["row"]]


def route_data(route):
    if not route:
        return None
    steps = []
    for step in route.get("checkpoints") or []:
        if not step:
            continue
        kind = step["type"]
        steps.append([kind, point(step["position"]) if kind in ("MOVE", "APPEAR_AT_POS") else step.get("time", 0)])
    return dict(mode=route["motionMode"], start=point(route["startPosition"]),
                end=point(route["endPosition"]), steps=steps, diagonal=route.get("allowDiagonalMove", False))


def extract(level, hard):
    grid = level["mapData"]
    options = level.get("options") or {}
    stats = {key: options[key] for key in ("initialCost", "maxCost", "maxLifePoint", "characterLimit", "costIncreaseTime")
             if isinstance(options.get(key), (float, int))}
    fixed = (level.get("hardPredefines") if hard else None) or level.get("predefines") or {}
    blocked = [point(pos) for pos in level.get("tilesDisallowToLocate") or [] if "col" in pos]
    for group in ("characterInsts", "tokenInsts"):
        blocked.extend(point(unit["position"]) for unit in fixed.get(group) or []
                       if unit.get("position") and not unit.get("hidden"))
    walk = ["".join("1" if grid["tiles"][i].get("passableMask") == "ALL" else "0" for i in row)
            for row in grid["map"]]
    return dict(stats=stats, blocked=blocked, walk=walk, excluded=level.get("excludeCharIdList") or [],
                routes=[route_data(r) for r in level.get("routes") or []])


def generate(data, locales, previews, out):
    out.mkdir(parents=True, exist_ok=False)
    chars = read(data / "excel/character_table.json")
    chars.update(read(data / "excel/char_patch_table.json")["patchChars"])
    ranges = read(data / "excel/range_table.json")
    units = {k:dict(position=v["position"], phases=[p.get("rangeId") for p in v["phases"]])
             for k,v in chars.items() if k.startswith("char_")}
    write(out / "metadata.json", dict(units=units, ranges={
        k:[[p["col"],p["row"]] for p in v["grids"]] for k,v in ranges.items()}))
    notes = {}
    for lang, region in [("zh-CN","cn"),("zh-TW","tw"),("en","en"),("ja","jp"),("ko","kr")]:
        excel = data / "excel" if region == "cn" else locales / region / "gamedata/excel"
        enemies = read(excel / "enemy_handbook_table.json")["enemyData"]
        descriptions = {}
        for key, enemy in enemies.items():
            parts = [clean(item.get("text")) for item in enemy.get("abilityList") or []]
            text = "\n".join(dict.fromkeys(filter(None, parts))) or clean(enemy.get("ability"))
            if text:
                descriptions[key] = text
        write(out / ("stage-abilities-" + lang + ".json"), descriptions)
        for key, stage in read(excel / "stage_table.json")["stages"].items():
            if stage.get("description"):
                notes.setdefault(key, {})[lang] = clean(stage["description"])
    levels = {k:level_key(s["levelId"]) for k,s in read(data / "excel/stage_table.json")["stages"].items()
              if s.get("levelId") and not s.get("isStoryOnly")}
    levels.update({row["id"]:row["levelKey"] for row in read(previews / "metadata.json")
                   if row["preview"] == "level" and row["kind"] != "internal"})
    for key, row in read(data / "excel/story_review_meta_table.json")["trainingCampData"]["stageData"].items():
        levels[row["stageId"]] = level_key(row["levelId"])
    files = {level_key(f.relative_to(data / "levels").as_posix()):f for f in (data / "levels").rglob("level_*.json")}
    count = 0
    for key, path in levels.items():
        if path not in files:
            continue
        level = read(files[path])
        if not level.get("mapData"):
            continue
        doc = extract(level, key.endswith("#f#"))
        doc.update(id=key, notes=notes.get(key, {}))
        write(out / ("stage-" + key + ".json"), doc)
        count += 1
    for f in out.glob("stage-*.json"):
        if f.stat().st_size > 1024*1024:
            raise ValueError(f"Oversized tactical document: {f}")
    print(count, "tactical documents,", len(units), "operator profiles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=Path("../ArknightsGameData/zh_CN/gamedata"))
    parser.add_argument("--locales", type=Path, default=Path("../ArknightsGameData-i18n"))
    parser.add_argument("--previews", type=Path, default=Path("runtime/data/previews-v1"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    generate(args.data, args.locales, args.previews, args.output)
