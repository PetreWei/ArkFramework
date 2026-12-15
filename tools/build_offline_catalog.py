"""Generate optional offline workbench data from a local zh_CN/gamedata checkout."""
import argparse
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from build_resource_index import generate


def gate(cond):
    return [int(cond["phase"].split("_")[-1]), cond["level"]]


def training(chars, equipment, teams):
    branches = equipment["subProfDict"]
    result = {}
    for key, op in chars.items():
        if not key.startswith("char_") or op.get("isNotObtainable"):
            continue
        ranks = [gate(r["unlockCond"]) for r in op.get("allSkillLvlup") or []]
        skills = []
        for skill in op.get("skills") or []:
            mastery = [gate(r["unlockCond"]) for r in skill.get("levelUpCostCond") or []]
            skills.append(dict(gate=gate(skill["unlockCond"]), ranks=ranks + mastery))
        result[key] = dict(levels=[p["maxLevel"] for p in op["phases"]], skills=skills, modules=[],
                           branch=branches.get(op.get("subProfessionId"), {}).get("subProfessionName"), position=op.get("position"),
                           factions=[teams.get(op[k], {}).get("powerName") or op[k] for k in ("nationId", "groupId", "teamId") if op.get(k)])
    for key, module in equipment["equipDict"].items():
        target = module.get("tmplId") or module["charId"]
        if target not in result or module["type"] != "ADVANCED":
            continue
        result[target]["modules"].append(dict(
            id=key, name=module["uniEquipName"], code="-".join(filter(None, (
                module.get("typeName1"), module.get("typeName2")))),
            gate=gate(dict(phase=module["unlockEvolvePhase"], level=module["unlockLevel"])),
            max=len(module.get("itemCost") or {}) or 1))
    return result


def grouping(key, stage, zones, activities, archives, names):
    zone = stage["zoneId"]
    event = zone.split("_")[0]
    if event not in activities and event not in archives:
        event = key.split("_")[0]
    entry = zones.get(zone, {})
    title = " ".join(filter(None, [entry.get("zoneNameFirst"), entry.get("zoneNameSecond")]))
    category = stage["stageType"]
    chapter = re.match(r"(?:main|sub|tough)_(1[5-9])-", key)
    if chapter and category in ("MAIN", "SUB") and entry.get("zoneNameSecond"):
        number = int(chapter[1])
        zone = f"main_{number}"
        title = "第十" + "零一二三四五六七八九"[number % 10] + "章 " + entry["zoneNameSecond"]
    variant = ("突袭" if key.endswith("#f#") else "六星" if key.endswith("#s#") else
               "磨难" if key.startswith("tough_") else "普通")
    row = dict(zone=zone, area=names.get(zone) or title or zone, preset=bool(stage.get("isPredefined")),
               category="MAIN" if category == "SUB" else category, variant=variant)
    if stage["stageType"] == "ACTIVITY":
        if event in archives:
            archive = archives[event]
            row.update(zone=archive["retroId"], area=archive["name"],
                       category="INTERMEZZI" if archive["type"] == "BRANCHLINE" else "SIDE")
        elif event in activities:
            act = activities[event]
            row.update(zone=event, area=act["name"].removesuffix("·复刻"))
            if act["displayType"] in ("SIDESTORY", "BRANCHLINE", "MINISTORY"):
                row["category"] = {"SIDESTORY":"SIDE", "BRANCHLINE":"INTERMEZZI",
                                   "MINISTORY":"VIGNETTE"}[act["displayType"]]
    return row


def enemy(ref, database):
    key, level = ref["id"], ref.get("level", 0)
    layers = []
    if ref.get("useDb", True):
        layers = [item["enemyData"] for item in database.get(key, []) if item["level"] <= level]
    if ref.get("overwrittenData"):
        layers.append(ref["overwrittenData"])

    def field(name, default="—", attr=True):
        for data in reversed(layers):
            item = ((data.get("attributes") or {}) if attr else data).get(name)
            if item and item.get("m_defined") and item.get("m_value") is not None:
                return str(item["m_value"])
        return default

    return dict(id=key, level=level, name=field("name", key, False), rank=field("levelType", "", False),
                hp=field("maxHp"), attack=field("atk"), defense=field("def"),
                resist=field("magicResistance"), speed=field("moveSpeed"),
                modified=bool(ref.get("overwrittenData")), count=0, branchCount=0)


def route_points(route):
    points = [route["startPosition"]]
    points.extend(c["position"] for c in route.get("checkpoints") or [] if c and c["type"] == "MOVE")
    points.append(route["endPosition"])
    return [[p["col"], p["row"]] for p in points]


def detail(key, level, database):
    grid = level["mapData"]
    tiles = [dict(key=t["tileKey"], terrain=t["buildableType"]) for t in grid["tiles"]]
    cells = [[tiles[i] for i in row] for row in grid["map"]]
    routes = [route_points(r) if r else [] for r in level.get("routes") or []]
    enemies, indexes, events = [], {}, []

    def register(ref):
        if ref["id"] not in indexes:
            indexes[ref["id"]] = len(enemies)
            enemies.append(enemy(ref, database))
        return indexes[ref["id"]]

    for ref in level.get("enemyDbRefs") or []:
        register(ref)

    def collect(fragments, wave, delay, branch=""):
        for number, fragment in enumerate(fragments or [], 1):
            for action in fragment.get("actions") or []:
                if action["actionType"] != "SPAWN" or not action.get("key"):
                    continue
                index = register(dict(id=action["key"]))
                count = action["count"]
                route = action.get("routeIndex", -1)
                conditional = bool(branch or action.get("hiddenGroup") or action.get("randomSpawnGroupKey")
                                   or action.get("randomSpawnGroupPackKey") or not action.get("managedByScheduler", True)
                                   or action.get("randomType", "ALWAYS") != "ALWAYS"
                                   or action.get("refreshType", "ALWAYS") != "ALWAYS")
                enemies[index]["branchCount" if branch else "count"] += count
                events.append(dict(wave=wave, fragment=number, branch=branch, count=count, enemy=index,
                                   route=route if not branch and 0 <= route < len(routes) else -1,
                                   waveDelay=delay, fragmentDelay=fragment.get("preDelay", 0),
                                   delay=action["preDelay"], interval=action["interval"], conditional=conditional))

    waves = level.get("waves") or []
    for number, wave in enumerate(waves, 1):
        collect(wave.get("fragments"), number, wave["preDelay"])
    for name, branch in (level.get("branches") or {}).items():
        collect(branch.get("phases"), 0, 0, name)
    return dict(id=key, cells=cells, routes=routes, waves=len(waves), enemies=enemies, events=events,
                total=sum(e["count"] for e in enemies), branchCount=sum(e["branchCount"] for e in enemies),
                conditional=sum(e["count"] for e in events if e["conditional"]))


def build(data, output):
    def read(name):
        return json.loads((data / (name + ".json")).read_bytes())

    def write(path, obj):
        path.write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf8")

    chars = read("excel/character_table")
    chars.update(read("excel/char_patch_table")["patchChars"])
    ops = training(chars, read("excel/uniequip_table"), read("excel/handbook_team_table"))
    zones = read("excel/zone_table")["zones"]
    stages = read("excel/stage_table")["stages"]
    names = {k: v["name"] for k, v in read("excel/campaign_table")["campaignZones"].items()}
    # Some retired towers only retain their localized names in achievement text.
    for medal in read("excel/medal_table")["medalList"]:
        if medal["template"] == "PassTower" and medal.get("unlockParam"):
            match = re.search("【([^】]+)】", medal.get("getMethod") or "")
            if match:
                names.setdefault(medal["unlockParam"][0], match[1])
    for tower in read("excel/climb_tower_table")["towers"].values():
        for level in (tower.get("levels") or []) + (tower.get("hardLevels") or []):
            if level in stages:
                names[stages[level]["zoneId"]] = tower["name"]
    acts = read("excel/activity_table")["basicInfo"]
    archives = {key: item for item in read("excel/retro_table")["retroActList"].values()
                for key in item["linkedActId"]}
    enemies = {e["Key"]: sorted(e["Value"], key=lambda x: x["level"])
               for e in read("levels/enemydata/enemy_database")["enemies"]}
    filters = {}
    generate(data, output / "resource-index.tsv")
    folder = output / "catalog-v1"
    folder.mkdir()
    for line in (output / "resource-index.tsv").read_text(encoding="utf8").splitlines():
        if not line.startswith("S\t"):
            continue
        key = line.split("\t")[1]
        if not re.fullmatch(r"[A-Za-z0-9_#-]+", key):
            raise ValueError(f"Invalid stage id: {key!r}")
        stage = stages[key]
        filters[key] = grouping(key, stage, zones, acts, archives, names)
        level = read("levels/" + stage["levelId"])
        write(folder / f"stage-{key}.json", detail(key, level, enemies))
    write(folder / "metadata.json", dict(ops=ops, filters=filters))
    return len(filters), len(ops)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="New data directory")
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose an unused directory to preserve the existing catalog")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as temp:
        staging = Path(temp) / "data"
        maps, profiles = build(args.data, staging)
        staging.rename(args.output)
    print(f"{maps} maps, {profiles} training profiles -> {args.output}")
