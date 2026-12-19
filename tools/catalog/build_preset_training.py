"""Extract read-only operator builds from local CN stage data."""
import argparse
from bisect import bisect_right
from pathlib import Path

from build_previews import identity, read, sources, write


def build(root):
    excel = root / "excel"
    frames = [f["data"] for f in read(excel / "favor_table.json")["favorFrames"]]
    thresholds = [f["favorPoint"] for f in frames]

    def member(unit):
        inst = unit["inst"]
        equipment = (unit.get("uniEquipIds") or [{}])[0]
        if equipment.get("key", "").startswith("uniequip_001_"):
            equipment = {}
        skill = unit.get("skillIndex", -1) + 1
        points = inst.get("favorPoint", 0)
        trust = frames[max(0, bisect_right(thresholds, points) - 1)]["percent"]
        return dict(id=inst["characterKey"], elite=int(str(inst["phase"]).split("_")[-1]),
                    level=inst["level"], potential=inst.get("potentialRank", 0) + 1,
                    trust=trust, skill=skill, skillLevel=unit.get("mainSkillLvl", 1) if skill else 0,
                    module=equipment.get("key", ""), moduleLevel=equipment.get("level", 0))

    rows = {}
    def collect(key, stage, hard=False):
        if not stage.get("levelId"):
            return
        path = root / "levels" / (stage["levelId"].lower().removesuffix(".json") + ".json")
        if not path.is_file():
            return
        level = read(path)
        fixed = level.get("hardPredefines") if hard else None
        if not isinstance(fixed, dict):
            fixed = level.get("predefines") or {}
        builds = [member(unit) for group in ("characterInsts", "characterCards")
                  for unit in fixed.get(group) or [] if (unit.get("inst") or {}).get("characterKey")]
        if builds:
            rows.setdefault(key, builds)

    for key, stage in read(excel / "stage_table.json")["stages"].items():
        code = stage.get("code") or ""
        if stage.get("isPredefined") or code.startswith("TR-") or "-TR-" in code:
            collect(key, stage, stage.get("difficulty") == "FOUR_STAR")
    for category, _, _, stage in sources(root):
        if category == "STORY" or stage.get("isPredefined"):
            collect(identity(stage), stage)
    lessons = read(excel / "story_review_meta_table.json")["trainingCampData"]["stageData"]
    for key, stage in lessons.items():
        collect(key, stage)
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("../ArknightsGameData/zh_CN/gamedata"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    rows = build(args.data)
    args.output.mkdir(parents=True, exist_ok=True)
    write(args.output / "metadata.json", rows)
    print(len(rows), "formations,", sum(map(len, rows.values())), "operator builds")
