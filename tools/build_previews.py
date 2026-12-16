"""Build local, read-only operation previews and a coverage report."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re

from build_offline_catalog import detail
from build_resource_index import records
from build_stage_order import event_category


def read(path):
    return json.loads(path.read_bytes())


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf8")


def level_key(path):
    return path.lower().removesuffix(".json")


def sources(root):
    def table(name):
        return read(root / "excel" / (name + "_table.json"))

    for r in table("handbook_info")["handbookStageData"].values():
        yield "STORY", "memory", "", r
    events = table("activity")
    for r in (events.get("actFunData") or {}).get("stages", {}).values():
        if r.get("levelId") and not r.get("isStoryOnly"):
            event = r["stageId"].split("_")[0]
            year = str(2019 + int(event[3:-3]))
            yield "APRIL", "april_" + year, year, dict(r, isPredefined=True)
    design = events["activity"].get("TYPE_ACT42D0", {}).get("act42d0", {})
    for group in ("stageInfoData", "challengeInfoData"):
        for r in design.get(group, {}).values():
            yield "DESIGN", "act42d0", events["basicInfo"]["act42d0"]["name"], r
    for r in table("roguelike")["stages"].values():
        yield "ROGUELIKE", "act12d6", events["basicInfo"]["act12d6"]["name"], r
    topics = table("roguelike_topic")
    for key, info in topics["details"].items():
        for r in info["stages"].values():
            yield "ROGUELIKE", key, topics["topics"][key]["name"], r
    for key, info in table("sandbox")["sandboxActTables"].items():
        for r in info["stageDatas"].values():
            yield "SANDBOX", key, events["basicInfo"][key]["name"], r
    if (root / "excel/crisis_v2_table.json").is_file():
        for season in table("crisis_v2").get("recalRuneData", {}).get("seasons", {}).values():
            for r in season["stages"].values():
                yield "HOLO", season["seasonId"], "#" + season["seasonCode"], dict(
                    r, code=r["levelCode"], name=r["levelName"].lstrip("#"))
    perm = table("sandbox_perm") if (root / "excel/sandbox_perm_table.json").exists() else {"detail":{}}
    for series in perm["detail"].values():
        for key, info in series.items():
            for r in info["stageData"].values():
                if r.get("levelId"):
                    yield "SANDBOX", key, perm["basicInfo"][key].get("topicName", key), r
            for r in info.get("subStageData", {}).values():
                yield "SANDBOX", key, perm["basicInfo"][key]["topicName"], dict(
                    r, stageId=r["subStageId"], code=r["subStageId"])


def identity(row):
    return row.get("stageId") or row["id"]


def record_kind(category, key, file_only):
    if key.endswith("_autochess_enemy_data"):
        return "internal"
    if file_only and category in {"COOP", "AUTOCHESS"}:
        return "asset"
    if key.startswith("s2_") or file_only or key.startswith("map_level_"):
        return "layout"
    return "operation"


def build(root, out, resources, locales):
    out.mkdir(parents=True, exist_ok=False)
    stages = read(root / "excel/stage_table.json")["stages"]
    base = {r[1] for r in records(root) if r[0] == "S"}
    base_paths = {level_key(stages[i]["levelId"]) for i in base}
    files = {level_key(f.relative_to(root / "levels").as_posix()): f
             for f in (root / "levels").rglob("level_*.json")}
    db = {e["Key"]: sorted(e["Value"], key=lambda x: x["level"])
          for e in read(root / "levels/enemydata/enemy_database.json")["enemies"]}
    rows, covered = {}, set()
    areas = read(root / "excel/activity_table.json")["basicInfo"]

    def add(key, cat, zone, area, r, **extra):
        if key in base:
            return
        if key in rows or not re.fullmatch(r"[a-zA-Z0-9_#-]+", key):
            raise ValueError(key)
        path = level_key(r.get("levelId") or "")
        item = dict(id=key, category=cat, zone=zone, area=area or zone,
                    name=r.get("name") or "", code=r.get("code") or key,
                    levelKey=path, kind=record_kind(cat, key, extra.get("fileOnly")),
                    preview="record", **extra)
        if path in files:
            level = read(files[path])
            if level.get("mapData"):
                intel = detail(key, level, db)
                write(out / ("stage-" + key + ".json"), intel)
                covered.add(path)
                item["preview"] = "level"
                if cat == "STORY" or r.get("isPredefined"):
                    fixed = level.get("predefines") or {}
                    item["presetRoster"] = [unit["inst"]["characterKey"]
                        for group in ("characterInsts", "characterCards")
                        for unit in fixed.get(group) or [] if (unit.get("inst") or {}).get("characterKey")]
                    item["preset"] = True
        rows[key] = item

    for key, r in stages.items():
        if key in base or r.get("isStoryOnly"):
            continue
        event = key.split("_")[0]
        if event == "easy":
            parent = key[5:] if key[5:] in base else "main_" + key[5:]
            if parent in base:
                add(key, "MAIN", stages[parent]["zoneId"], "", r, parent=parent, variant="easy")
                continue
        if r["stageType"] != "ACTIVITY" or event not in areas:
            raise ValueError(f"Unclassified supplemental stage: {key}")
        cat = event_category(event, areas[event].get("type"), areas[event].get("displayType"))
        add(key, cat, event, areas.get(event, {}).get("name"), r,
            family=key.split("#")[0], variant=r.get("difficulty", "NORMAL"))

    if resources and resources.is_file():
        for r in read(resources):
            key = r.get("stageId")
            if key not in rows or rows[key].get("variant") != "easy" or rows[key]["preview"] != "record":
                continue
            if level_key(r["levelId"]) != level_key(stages[key]["levelId"]):
                continue
            cells = [[dict(key=t["tileKey"], terrain={0:"NONE",1:"MELEE",2:"RANGED",3:"ALL"}.get(t["buildableType"], "NONE"))
                      for t in line] for line in r["tiles"]]
            write(out / ("stage-" + key + ".json"), dict(id=key, cells=cells, routes=[], enemies=[], events=[],
                  waves=0, total=0, branchCount=0, conditional=0))
            rows[key]["preview"] = "map"

    replacements = set()
    for cat, zone, area, r in sources(root):
        key = identity(r)
        add(key, cat, zone, area, r, operator=r.get("charId"), family=r.get("linkedStageId") or key,
            variant="emergency" if r.get("isElite") else "NORMAL")

        for index, path in enumerate(r.get("levelReplaceIds") or [], 1):
            if level_key(path) in replacements or level_key(path) not in files:
                continue
            replacements.add(level_key(path))
            add("map_" + Path(path).stem, cat, zone, area, dict(r, levelId=path),
                family=r.get("linkedStageId") or key, variant="R" + str(index), sourceId=key)

    # File-only maps have no canonical operation codes. Preserve their local identifiers.
    folders = {"obt/rune":"CRISIS", "obt/crisis":"CRISIS",
               "activities/act17d1":"MULTI", "activities/act5d1":"CRISIS", "activities/act38rune":"CRISIS",
               "activities/act2multi":"COOP"}
    for path in sorted(set(files) - covered - base_paths):
        folder = "/".join(path.split("/")[:2])
        zone = folder.split("/")[1]
        cat = folders.get(folder)
        if "autochess" in zone:
            cat = "AUTOCHESS"
        if not cat:
            continue
        code = path.split("/")[-1].removeprefix("level_")
        if not read(files[path]).get("mapData"):
            continue
        add("map_" + zone + "_" + code, cat, zone, areas.get(zone, {}).get("name") or zone,
            dict(levelId=path, code=code, name=""), fileOnly=True)

    for locale, region in [("zh-TW","tw"),("en","en"),("ja","jp"),("ko","kr")]:
        local = locales / region / "gamedata"
        if not local.is_dir():
            continue
        local_events = read(local / "excel/activity_table.json")["basicInfo"]
        local_stages = read(local / "excel/stage_table.json")["stages"]
        for key, item in rows.items():
            zone = item["zone"]
            if zone in local_events and local_events[zone].get("name"):
                item.setdefault("areas", {})[locale] = local_events[zone]["name"]
            if key in local_stages and local_stages[key].get("name"):
                item.setdefault("names", {})[locale] = local_stages[key]["name"]
        for cat, zone, area, r in sources(local):
            item = rows.get(identity(r))
            if item and r.get("name"):
                item.setdefault("names", {})[locale] = r["name"]
                if area:
                    item.setdefault("areas", {})[locale] = area
    for item in rows.values():
        if "sourceId" in item:
            parent = rows[item["sourceId"]]
            for k in ("names", "areas"):
                if k in parent:
                    item[k] = parent[k]
    training = {p for p in files if re.fullmatch(r"obt/training/level_mechanism_[1-7]", p)}
    write(out / "metadata.json", list(rows.values()))
    report = dict(baseRecords=len(base), baseLevels=len(base_paths), files=len(files),
                  added=len(rows), levels=len(covered), byCategory=dict(Counter(r["category"] for r in rows.values())),
                  byKind=dict(Counter(r["kind"] for r in rows.values())),
                  byCoverage=dict(Counter(r["preview"] for r in rows.values())),
                  missing=[k for k,r in rows.items() if r["preview"]=="record"],
                  training=len(training), unassigned=sorted(set(files)-base_paths-covered-training))
    write(out / "coverage.json", report)
    print({k:v if not isinstance(v,list) else len(v) for k,v in report.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("../ArknightsGameData/zh_CN/gamedata"))
    parser.add_argument("--resources", type=Path, default=Path("../ArknightsGameResource/levels.json"))
    parser.add_argument("--locales", type=Path, default=Path("../ArknightsGameData-i18n"))
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    build(args.data, args.output, args.resources, args.locales)
