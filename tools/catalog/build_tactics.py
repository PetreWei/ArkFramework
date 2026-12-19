"""Build optional map planning metadata from local game tables."""
import argparse
from pathlib import Path
import re
from briefing import Briefings
from inspection import generate_inspection
from build_previews import level_key, read, write


def clean(text):
    return re.sub(r"<(?:[@$][^>]*|/[^>]*)>", "", text or "").replace("\\n", "\n").strip()


def point(pos):
    return [pos["col"], pos["row"]]


CHECKPOINTS = ("MOVE", "WAIT_FOR_SECONDS", "WAIT_FOR_PLAY_TIME", "WAIT_CURRENT_FRAGMENT_TIME",
               "WAIT_CURRENT_WAVE_TIME", "DISAPPEAR", "APPEAR_AT_POS", "ALERT", "PATROL_MOVE",
               "WAIT_BOSSRUSH_WAVE")


def fixed_offset(vec):
    return [vec.get("x", 0), vec.get("y", 0)] if vec else [0, 0]


def route_data(route):
    if not route:
        return None
    steps = []
    for step in route.get("checkpoints") or []:
        if not step:
            continue
        kind = step["type"]
        if isinstance(kind, int) and 0 <= kind < len(CHECKPOINTS):
            kind = CHECKPOINTS[kind]
        spatial = kind in ("MOVE", "APPEAR_AT_POS", "PATROL_MOVE", "MAP_OFFSET_MOVE")
        steps.append([kind, point(step["position"]) if spatial and step.get("position") else step.get("time", 0)])
        offset = fixed_offset(step.get("reachOffset"))
        if spatial and any(offset) and not step.get("randomizeReachOffset"):
            steps[-1].append(offset)
    spawn = fixed_offset(route.get("spawnOffset"))
    return dict(**({"spawnOffset": spawn} if any(spawn) else {}), mode={0: "WALK", 1: "FLY"}.get(route["motionMode"], route["motionMode"]), start=point(route["startPosition"]),
                end=point(route["endPosition"]), steps=steps, diagonal=route.get("allowDiagonalMove", False))


def enemy_details(ref, database):
    layers = [r["enemyData"] for r in database.get(ref["id"], [])
              if r["level"] <= ref.get("level", 0)] if ref.get("useDb", True) else []
    base, changes = {}, {}
    fields = ("massLevel", "baseAttackTime", "attackSpeed", "blockVolume", "maxHp", "atk",
              "def", "magicResistance", "moveSpeed", "lifePointReduce", "rangeRadius", "viewRadius",
              "applyWay", "motion", "notCountInTotal")
    for layer in [*layers, ref.get("overwrittenData") or {}]:
        for key, item in {**layer, **(layer.get("attributes") or {})}.items():
            if key not in fields and not key.endswith("Immune"):
                continue
            if isinstance(item, dict) and item.get("m_defined") and item.get("m_value") is not None:
                value = item["m_value"]
                if layer is ref.get("overwrittenData") and key in base and base[key] != value:
                    changes[key] = [base[key], value]
                base[key] = value
    profile = {key:base.pop(key) for key in ("applyWay", "motion", "notCountInTotal") if key in base}
    return dict(**profile, values={k:v for k,v in base.items() if k in fields},
                immune=[k for k,v in base.items() if k.endswith("Immune") and v], changes=changes)


def timeline_data(level):
    """Nominal clock in seconds. Unknown clear waits are separate from delays."""
    result = {}
    cursor = 0
    gates = 0
    for wi, wave in enumerate(level.get("waves") or [], 1):
        cursor += wave.get("preDelay") or 0
        wave_start, wave_gates = cursor, gates
        pending = False
        for fi, fragment in enumerate(wave.get("fragments") or [], 1):
            cursor += fragment.get("preDelay") or 0
            span = 0
            barrier = False
            groups = []
            for action in fragment.get("actions") or []:
                if not action or not action.get("managedByScheduler", True):
                    continue
                kind = action.get("actionType")
                delay = action.get("preDelay") or 0
                duration = 0
                if kind in ("SPAWN", 0):
                    duration = max(0, action.get("count", 1) - 1) * (action.get("interval") or 0)
                    pending |= not action.get("dontBlockWave", False)
                    group = action.get("randomSpawnGroupKey")
                    pack = action.get("randomSpawnGroupPackKey")
                    hidden = action.get("hiddenGroup")
                    if group or pack or hidden:
                        groups.append([action.get("key"), action.get("routeIndex"), delay,
                                       group, pack, action.get("weight"), hidden])
                elif kind in ("PREVIEW_CURSOR", 1):
                    duration = 0.3
                span = max(span, delay + duration)
                barrier |= bool(action.get("blockFragment"))
            item = dict(start=round(cursor, 3), gates=gates)
            if gates == wave_gates:
                item["waveOffset"] = round(cursor - wave_start, 3)
            if groups:
                item["groups"] = groups
            if barrier:
                item["barrier"] = True
                gates += 1
            result[f"{wi}:{fi}"] = item
            cursor += span
        cursor += wave.get("postDelay") or 0
        limit = wave.get("maxTimeWaitingForNextWave", -1)
        if pending and limit != 0 and wi < len(level["waves"]):
            item["clear"] = limit
            gates += 1
    return result


def map_rules(level, difficulty, stats, blocked):
    grid = level["mapData"]
    params = {}
    rows = grid["map"]
    for y, row in enumerate(reversed(rows)):
        for x, index in enumerate(row):
            tile = grid["tiles"][index]
            if tile.get("isNonebuildableLike"):
                blocked.append([x, y])
            fields = {b["key"]: b.get("valueStr") or b.get("value")
                      for b in tile.get("blackboard") or [] if b and b.get("key")}
            if fields:
                params[f"{x},{y}"] = fields
    rules = []
    for rune in level.get("runes") or []:
        if not rune or not rune.get("key"):
            continue
        mask = rune.get("difficultyMask")
        if mask not in ("ALL", difficulty):
            continue
        key = rune["key"]
        args = {b["key"]: b.get("valueStr") or b.get("value")
                for b in rune.get("blackboard") or [] if b and b.get("key")}
        rules.append([key, args])
        if key == "global_forbid_location":
            # Rune locations use (row,column), unlike the public (x,y) coordinates.
            for a, b in re.findall(r"\(\s*(\d+)\s*,\s*(\d+)\s*\)", str(args.get("location", ""))):
                x, y = int(b), int(a)
                if y < len(rows) and x < len(rows[-1-y]) and [x, y] not in blocked:
                    blocked.append([x, y])
        stat = {"global_initial_cost_add": "initialCost",
                "global_placable_char_num_add": "characterLimit"}.get(key)
        value = args.get("value")
        if isinstance(value, (int, float)) and float(value).is_integer():
            if stat in stats:
                stats[stat] = max(0, stats[stat] + int(value))
            elif key in ("global_lifepoint", "gbuff_lifepoint") and value > 0:
                stats["maxLifePoint"] = int(value)
    return rules, params


def extract(level, hard, database, difficulty=None):
    grid = level["mapData"]
    options = level.get("options") or {}
    stats = {key: options[key] for key in ("initialCost", "maxCost", "maxLifePoint", "characterLimit", "costIncreaseTime", "moveMultiplier")
             if isinstance(options.get(key), (float, int))}
    fixed = (level.get("hardPredefines") if hard else None) or level.get("predefines") or {}
    blocked = [point(pos) for pos in level.get("tilesDisallowToLocate") or [] if "col" in pos]
    devices = {}
    for group in ("characterInsts", "tokenInsts"):
        for unit in fixed.get(group) or []:
            if unit.get("position") and not unit.get("hidden"):
                x, y = point(unit["position"])
                devices[f"{x},{y}"] = (unit.get("inst") or {}).get("characterKey")
                blocked.append([x, y])
    # Deployment, elevation and movement are independent tile attributes.
    def masks(field, names):
        codes = {name: str(i) for i, name in enumerate(names)}
        codes.update({i: str(i) for i in range(len(names))})
        return ["".join(codes.get(grid["tiles"][i].get(field), "?") for i in row)
                for row in grid["map"]]

    deployment = masks("buildableType", ("NONE", "MELEE", "RANGED", "ALL"))
    mobility = masks("passableMask", ("NONE", "WALK_ONLY", "FLY_ONLY", "ALL"))
    walk = ["".join("1" if code in "13" else "0" for code in row) for row in mobility]
    heights = ["".join("1" if grid["tiles"][i]["heightType"] in ("HIGHLAND", 1) else "0" for i in row)
               for row in grid["map"]]
    enemies = {r["id"]:enemy_details(r, database) for r in level.get("enemyDbRefs") or [] if r and r.get("id")}
    rules, params = map_rules(level, difficulty or ("FOUR_STAR" if hard else "NORMAL"), stats, blocked)
    return dict(runes=rules, tileParams=params, timeline=timeline_data(level), heights=heights, deployment=deployment, mobility=mobility, devices=devices, enemies=enemies, stats=stats,
                blocked=blocked, walk=walk, excluded=level.get("excludeCharIdList") or [],
                extraRoutes=[route_data(r) for r in level.get("extraRoutes") or []],
                routes=[route_data(r) for r in level.get("routes") or []])


def timing_metadata(data, chars, skills):
    def timing(rank):
        sp = rank.get("spData") or {}
        if rank.get("skillType") == "PASSIVE" or not sp.get("spCost"):
            return None
        return [sp.get("initSp"), sp["spCost"], sp.get("spType"), sp.get("increment"),
                rank.get("duration"), rank.get("skillType"), sp.get("maxChargeTime")]

    def bonuses(rows):
        result = []
        for row in rows:
            values = {x["key"]: x.get("value") for x in row.get("blackboard") or []}
            if "sp" not in values:
                continue
            gate = row["unlockCondition"]
            result.append([int(str(gate["phase"]).split("_")[-1]), gate["level"],
                           row["requiredPotentialRank"] + 1, values["sp"], values.get("bpipe_e_2[locate].sp", 0)])
        return result

    source = "char_222_bpipe"
    bagpipe = chars.get(source, {})
    base = bonuses([r for talent in bagpipe.get("talents") or [] for r in talent.get("candidates") or []
                    if r.get("prefabKey") == "2"])
    equipment = read(data / "excel/battle_equip_table.json")
    ids = read(data / "excel/uniequip_table.json")["charEquip"].get(source, [])
    upgrades = {mid:[bonuses([r for part in phase["parts"] if not part.get("isToken")
                              for r in (part.get("addOrOverrideTalentDataBundle") or {}).get("candidates") or []
                              if r.get("talentIndex") == 1])
                     for phase in equipment.get(mid, {}).get("phases", [])] for mid in ids}
    tokens = {}
    for key, char in chars.items():
        if not key.startswith("char_"):
            continue
        shared = set(char.get("displayTokenDict") or {})
        overrides = [s.get("overrideTokenKey") for s in char.get("skills") or []]
        shared.difference_update(overrides)
        if shared or any(overrides):
            tokens[key] = [sorted(shared), overrides]
    return dict(source=source, base=base, upgrades=upgrades, tokens=tokens, skills={
        key:[[timing(rank) for rank in skills.get(s["skillId"], {}).get("levels", [])]
             for s in char.get("skills") or []] for key, char in chars.items() if key.startswith("char_")})


def generate(data, locales, previews, out):
    out.mkdir(parents=True, exist_ok=False)
    chars = read(data / "excel/character_table.json")
    chars.update(read(data / "excel/char_patch_table.json")["patchChars"])
    ranges = read(data / "excel/range_table.json")
    database = {e["Key"]: sorted(e["Value"], key=lambda r: r["level"])
                for e in read(data / "levels/enemydata/enemy_database.json")["enemies"]}
    skills = read(data / "excel/skill_table.json")
    units = {k:dict(position=v["position"],
                    skills=[[rank.get("rangeId") for rank in skills.get(s["skillId"], {}).get("levels", [])]
                            for s in v.get("skills") or []], phases=[p.get("rangeId") for p in v["phases"]])
             for k,v in chars.items() if k.startswith("char_")}
    write(out / "metadata.json", dict(units=units, timing=timing_metadata(data, chars, skills), ranges={
        k:[[p["col"],p["row"]] for p in v["grids"]] for k,v in ranges.items()}))
    handbook = read(data / "excel/enemy_handbook_table.json")["enemyData"]
    briefings = Briefings(data, out)
    notes = {}
    for lang, region in [("zh-CN","cn"),("zh-TW","tw"),("en","en"),("ja","jp"),("ko","kr")]:
        excel = data / "excel" if region == "cn" else locales / region / "gamedata/excel"
        briefings.locale(lang, excel)
        generate_inspection(excel, lang, out)
        descriptions = {k:v["name"] for k,v in read(excel / "character_table.json").items() if k.startswith("trap_")}
        enemies = read(excel / "enemy_handbook_table.json")["enemyData"]
        for key, enemy in enemies.items():
            parts = [clean(item.get("text")) for item in enemy.get("abilityList") or []]
            text = "\n".join(dict.fromkeys(filter(None, parts))) or clean(enemy.get("ability"))
            if text:
                descriptions[key] = text
        write(out / ("stage-abilities-" + lang + ".json"), descriptions)
        for key, stage in read(excel / "stage_table.json")["stages"].items():
            if stage.get("description"):
                notes.setdefault(key, {})[lang] = clean(stage["description"])
    stages = read(data / "excel/stage_table.json")["stages"]
    levels = {k:level_key(s["levelId"]) for k,s in stages.items()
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
        stage = stages.get(key, {})
        difficulty = "EASY" if stage.get("diffGroup") == "EASY" else stage.get("difficulty")
        doc = extract(level, key.endswith("#f#"), database, difficulty)
        for enemy_id, profile in doc["enemies"].items():
            damage = handbook.get(enemy_id, {}).get("damageType")
            if damage:
                profile["damage"] = damage
        if entries := briefings.stage(key, level):
            doc['briefings'] = entries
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
