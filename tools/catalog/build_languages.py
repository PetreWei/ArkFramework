"""Generate compact workbench labels from a local ArknightsGameData-i18n checkout."""
import argparse
import json
import re
from pathlib import Path

from opencc import OpenCC


# Only fill absent regional entries. The official tables always take precedence.
# https://arknights.wiki.gg/wiki/Operator/List
# https://arknights.wikiru.jp/ (operator list)
# Namu Wiki (Makoto Yuki, Arknights)
SUPPLEMENT = {
    "en": {"char_4245_alga": "Olga", "char_4244_tocka": "Toska"},
    "ja": {"char_4217_makoto": "結城理", "char_4219_yukari": "岳羽ゆかり",
           "char_4220_kormr": "コロマル", "char_4218_aigis": "アイギス",
           "char_4234_pedro": "ペドロ", "char_393_toledo": "デ・トレド"},
    "ko": {"char_4217_makoto": "유키 마코토", "char_4219_yukari": "타케바 유카리",
           "char_4220_kormr": "코로마루", "char_4218_aigis": "아이기스"},
}


def table(root, name):
    return json.loads((root / (name + ".json")).read_text("utf-8-sig"))


def names(rows, key="name"):
    return {k: v[key] for k, v in rows.items() if isinstance(v, dict) and v.get(key)}


def build(root, cn, icons, aliases, skill_ids):
    characters = table(root, "character_table")
    characters.update(table(root, "char_patch_table")["patchChars"])
    skills = table(root, "skill_table")
    skill_names = {key: skills[sid]["levels"][0]["name"] for key, sid in skill_ids.items()
                   if skills.get(sid, {}).get("levels") and skills[sid]["levels"][0].get("name")}
    stages = table(root, "stage_table")["stages"]
    equipment = table(root, "uniequip_table")
    zones = table(root, "zone_table")["zones"]
    areas = {k: " ".join(filter(None, (v.get("zoneNameFirst"), v.get("zoneNameSecond"))))
             for k, v in zones.items()}
    for row in stages.values():
        zone = row.get("zoneId") or ""
        if zone.startswith("camp_zone_") and row.get("code"):
            areas[zone] = row["code"]
    areas.update(names(table(root, "activity_table")["basicInfo"]))
    areas.update(names(table(root, "retro_table")["retroActList"]))
    # Retired S.S.S. missions survive in completion medals after leaving the tower table.
    for medal in table(root, "medal_table")["medalList"]:
        params = medal.get("unlockParam")
        if medal.get("template") != "PassTower" or not params:
            continue
        match = re.search(r"[【\[]([^】\]]+)[】\]]", medal.get("getMethod") or "")
        if match and not areas.get(params[0]):
            areas[params[0]] = match[1].strip()
    areas.update({key: value.strip() for key, value in names(table(root, "climb_tower_table")["towers"]).items()})
    areas.update(names(table(root, "roguelike_topic_table")["topics"]))
    # Later chapters use activity titles. Reuse the previous chapter's localized numbering.
    heading = zones["main_14"]["zoneNameFirst"]
    for number, numeral in enumerate(("十五", "十六", "十七"), start=15):
        activity = f"act{number-13}mainss"
        if activity in areas:
            prefix = heading.replace("14", str(number)).replace("十四", numeral)
            title = areas[activity].strip()
            areas[f"main_{number}"] = title if title.startswith(prefix) else f"{prefix} {title}"
    # Older catalogs expose already translated class and faction labels.
    branches = names(equipment["subProfDict"], "subProfessionName")
    factions = names(table(root, "handbook_team_table"), "powerName")
    filters = {cn.get(k, k): v for k, v in (branches | factions).items()}
    filters.update(branches | factions)
    return {
        "areas": areas,
        "stages": names(stages),
        "codes": names(stages, "code"),
        "icons": icons,
        "skills": skill_names,
        "ops": aliases | names(characters),
        "modules": names(equipment["equipDict"], "uniEquipName"),
        "enemies": names(table(root, "enemy_handbook_table")["enemyData"]),
        "filters": filters,
    }


def reclamation(root, locale, data, source):
    areas, stages = data["areas"], data["stages"]
    if areas.get("act1sandbox"):
        areas["act1sandbox"] = re.split(r"\s+-\s+|[:：]", areas["act1sandbox"], maxsplit=1)[-1].strip()
    # Current regional exports reverted the retired event to Chinese. Restore names from
    # Kengxxiao/ArknightsGameData_YoStar@0d714c5426d7f3d947607122eab688fa72d5f4eb, sandbox_table.
    archive = json.loads(Path(__file__).with_name("sandbox_archive.json").read_text("utf8"))
    first = table(root, "sandbox_table")["sandboxActTables"]["act1sandbox"]["stageDatas"]
    for key, title in names(first).items():
        if locale in archive and re.search(r"[\u3400-\u9fff]", title):
            title = archive[locale].get(key)
        if title and locale != "zh-TW":
            stages[key] = title

    sandbox = table(root, "sandbox_perm_table")
    areas.update(names(sandbox["basicInfo"], "topicName"))
    details = sandbox["detail"]
    stages.update(names(details["SANDBOX_V2"]["sandbox_1"]["stageData"]))
    anchor = details.get("SANDBOX_V3", {}).get("sandbox_2")
    if not anchor:
        anchor = table(source, "sandbox_perm_table")["detail"]["SANDBOX_V3"]["sandbox_2"]
        # Working translations pending the regional stage table. Keys follow the parent IDs.
        titles = dict(enumerate([
            "Starting Point", "Full Load", "Unity", "Helping Hand", "Protection", "Beginning",
            "Differences", "Attempt", "Habit", "Celebration", "Depletion", "Concern",
            "Turning Point", "Renewal", "Reunion", "Sprint", "Reinforcements", "Reward",
            "The Final Result",
        ], 1))
        titles.update(enumerate(["Testing the Waters", "Contest", "Passion", "Undying",
                                 "Sharp Edge", "Resound"], 24))
        parents = {f"sandbox_2_{number:02}": name for number, name in titles.items()} if locale == "en" else {}
    else:
        parents = names(anchor["stageData"])
    # PRTS Relaunch Anchor — one operation can have several playable layouts.
    for key, row in anchor["storyStageData"].items():
        if key not in parents:
            continue
        for index, layout in enumerate(sorted(filter(None, row["subStageIdList"])), 1):
            stages[layout] = f"{parents[key]} · {index}"
            data["codes"][layout] = anchor["stageData"][key]["code"]
    # Shared random layouts have no unique parent. Keep their stable layout numbers.
    label = {"zh-CN": "随机区块", "zh-TW": "隨機區塊", "ja": "ランダム区画", "ko": "무작위 구역"}.get(locale, "Random layout")
    fixed = {key for row in anchor["storyStageData"].values() for key in row["subStageIdList"]}
    for pool in anchor["randomMapPool"].values():
        for layout in sorted(pool["elements"].keys() - fixed):
            stages.setdefault(layout, f"{label} {layout.rsplit('_', 1)[-1]}")


def complete_traditional(tw, cn):
    """Use Taiwan spellings for missing names without changing IDs or asset paths."""
    convert = OpenCC("s2tw").convert
    han = re.compile(r"[\u3400-\u9fff]")
    for group in ("ops", "skills", "modules", "enemies", "stages", "codes", "areas", "filters"):
        for key, source in cn[group].items():
            if not source.strip():
                continue
            current = tw[group].get(key, "").strip()
            if not current or (han.search(source) and not han.search(current)):
                tw[group][key] = convert(source)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cn = args.source / "cn/gamedata/excel"
    archives = table(cn, "retro_table")["retroActList"]
    filters = names(table(cn, "uniequip_table")["subProfDict"], "subProfessionName")
    filters.update(names(table(cn, "handbook_team_table"), "powerName"))
    characters = table(cn, "character_table")
    skills = table(cn, "skill_table")
    characters.update(table(cn, "char_patch_table")["patchChars"])
    branch_ids = {key: op["subProfessionId"] for key, op in characters.items()
                  if key.startswith("char_") and op.get("subProfessionId")}
    icons = {}
    skill_ids = {}
    for key, op in characters.items():
        for i, skill in enumerate(op.get("skills") or [], 1):
            sid = skill.get("skillId")
            if sid:
                skill_ids[f"{key}/{i}"] = sid
                icons[f"{key}/{i}"] = "skill_icon_" + (skills.get(sid, {}).get("iconId") or sid)
    for locale, region in [("zh-CN","cn"),("zh-TW","tw"),("en","en"),("ja","jp"),("ko","kr")]:
        aliases = names(characters, "appellation") if locale == "en" else {}
        aliases.update(SUPPLEMENT.get(locale, {}))
        data = build(args.source / region / "gamedata/excel", filters, icons, aliases, skill_ids)
        reclamation(args.source / region / "gamedata/excel", locale, data, args.source / "cn/gamedata/excel")
        data["branchIds"] = branch_ids
        if locale == "zh-CN":
            simplified = data
        elif locale == "zh-TW":
            complete_traditional(data, simplified)
        # https://arknights.wiki.gg/wiki/Operation/Annihilation
        # Korean Annihilation rotation list on Namu Wiki.
        if locale == "en":
            # https://arknights.wiki.gg/wiki/Event/Side_Story
            # https://arknights.wiki.gg/wiki/Bol%C3%ADvar_Diagnosed
            areas = data["areas"]
            for event, title in {
                "act53side": "Till the Lands Become an Orange",
                "act54side": "Sur le lac lune vivante",
                "act52side": "Yet Another Wave",
                "act55side": "Vremya, v Put'!",
                "act56side": "Stars Don't Sleep",
                "act21mini": "Bolívar Diagnosed",
            }.items():
                if not areas.get(event):
                    areas[event] = title
            # CN archives can precede their regional releases by several months.
            for key, archive in archives.items():
                if key.startswith("permanent_sidestory_") and not areas.get(key):
                    for event in archive["linkedActId"]:
                        if areas.get(event):
                            areas[key] = areas[event]
                            break
            for rerun, original in (("act1r6sre", "act17d0"), ("act24sre", "act24side")):
                if areas.get(original):
                    areas[rerun] = areas[original]
            # Terra Wiki supplements for regions ahead of the English data export.
            # https://arknights.wiki.gg/wiki/Stationary_Security_Service/Missions
            # https://arknights.wiki.gg/wiki/The_Black_Flow_of_the_Drowning_Seekers
            for zone, title in (("tower_n_21", "Zhoanov Industrial Park"),
                                ("rogue_6", "The Black Flow of the Drowning Seekers")):
                if not data["areas"].get(zone):
                    data["areas"][zone] = title
            data["stages"].setdefault("camp_r_33", "Capella Orationis Tacitae")
            data["stages"].setdefault("camp_r_34", "The Greystone Amphitheater")
        if locale == "ko":
            data["stages"].setdefault("camp_r_34", "그레이스톤 원형극장")
        if locale in ("en", "ja", "ko"):
            minos = {"en": "Minos", "ja": "ミノス", "ko": "미노스"}[locale]
            data["areas"].setdefault("camp_zone_16", minos)
            for stage, zone in [("camp_r_33", "camp_zone_11"), ("camp_r_34", "camp_zone_16")]:
                if data["areas"].get(zone):
                    data["codes"].setdefault(stage, data["areas"][zone])
        out = args.output / (locale + ".json")
        temp = out.with_suffix(".tmp")
        temp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
        temp.replace(out)
        print(locale, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
