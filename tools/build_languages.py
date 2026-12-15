"""Generate compact workbench labels from a local ArknightsGameData-i18n checkout."""
import argparse
import json
from pathlib import Path


def table(root, name):
    return json.loads((root / (name + ".json")).read_text("utf-8-sig"))


def names(rows, key="name"):
    return {k: v[key] for k, v in rows.items() if isinstance(v, dict) and v.get(key)}


def build(root, cn):
    equipment = table(root, "uniequip_table")
    zones = table(root, "zone_table")["zones"]
    areas = {k: " ".join(filter(None, (v.get("zoneNameFirst"), v.get("zoneNameSecond"))))
             for k, v in zones.items()}
    areas.update(names(table(root, "activity_table")["basicInfo"]))
    areas.update(names(table(root, "retro_table")["retroActList"]))
    for number in range(15, 18):
        activity = f"act{number-13}mainss"
        if activity in areas:
            areas[f"main_{number}"] = areas[activity]
    # Older catalogs expose already translated class and faction labels.
    branches = names(equipment["subProfDict"], "subProfessionName")
    factions = names(table(root, "handbook_team_table"), "powerName")
    filters = {cn.get(k, k): v for k, v in (branches | factions).items()}
    filters.update(branches | factions)
    return {
        "areas": areas,
        "stages": names(table(root, "stage_table")["stages"]),
        "ops": names(table(root, "character_table")),
        "modules": names(equipment["equipDict"], "uniEquipName"),
        "enemies": names(table(root, "enemy_handbook_table")["enemyData"]),
        "filters": filters,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cn = args.source / "cn/gamedata/excel"
    filters = names(table(cn, "uniequip_table")["subProfDict"], "subProfessionName")
    filters.update(names(table(cn, "handbook_team_table"), "powerName"))
    for locale, region in [("zh-CN","cn"),("zh-TW","tw"),("en","en"),("ja","jp"),("ko","kr")]:
        data = build(args.source / region / "gamedata/excel", filters)
        out = args.output / (locale + ".json")
        temp = out.with_suffix(".tmp")
        temp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
        temp.replace(out)
        print(locale, out.stat().st_size, data["stages"].get("main_00-01"), data["ops"].get("char_222_bpipe"))


if __name__ == "__main__":
    main()
