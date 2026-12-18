"""Pack local reference text for the workbench's on-demand inspection panels."""
import json
import re
from collections import defaultdict


def describe(row, field="description"):
    values = {item["key"].lower(): item.get("value") for item in row.get("blackboard") or []}

    def replace(match):
        sign, key, fmt = match.groups()
        value = values.get(key.lower())
        if not isinstance(value, (float, int)):
            return "—"
        if sign:
            value = -value
        return f"{value * 100:g}%" if "%" in (fmt or "") else f"{value:g}"

    text = re.sub(r"<(?:[@$][^>]*|/[^>]*)>", "", row.get(field) or "")
    return re.sub(r"\{(-?)([^{}:]+)(?::([^{}]*))?\}", replace, text).replace("\\n", "\n").strip()


def candidates(group, field=None):
    result = []
    for row in (group or {}).get("candidates") or []:
        if row.get("isHideTalent") or row.get("tokenKey"):
            continue
        gate = row.get("unlockCondition") or {}
        text = "\n".join(filter(None, [describe(row, field) for field in
                         ("description", "overrideDescripton", "additionalDescription")])) or describe(row, "upgradeDescription")
        if text:
            meta = {}
            if field == "overrideTraitDataBundle":
                meta["trait"] = "replace" if row.get("overrideDescripton") else "append"
            if field == "addOrOverrideTalentDataBundle" and row.get("talentIndex", -1) >= 0:
                meta["talent"] = row["talentIndex"]
            if row.get("rangeId"):
                meta["range"] = row["rangeId"]
            result.append(dict(**meta, elite=int(str(gate.get("phase", 0)).split("_")[-1]),
                               level=gate.get("level", 1), potential=row.get("requiredPotentialRank", 0)+1,
                               name=row.get("name"), text=text))
    return result


def skill(row):
    sp = row.get("spData") or {}
    return dict(name=row.get("name"), text=describe(row), sp=sp.get("spCost"),
                initial=sp.get("initSp"), duration=row.get("duration"), mode=row.get("skillType"),
                recovery=sp.get("spType"), charges=sp.get("maxChargeTime"))


def generate_inspection(excel, lang, out):
    def table(name):
        return json.loads((excel / (name + ".json")).read_bytes())

    chars = table("character_table")
    if (excel / "char_patch_table.json").exists():
        chars.update(table("char_patch_table").get("patchChars") or {})
    skills = table("skill_table")
    modules = table("battle_equip_table")
    equip = table("uniequip_table")["charEquip"]
    buckets = defaultdict(dict)

    def add(key, value):
        buckets[sum(map(ord, key)) % 128][key] = value

    for key, char in chars.items():
        if not key.startswith(("char_", "trap_")):
            continue
        levels = [[skill(rank) for rank in skills.get(s.get("skillId"), {}).get("levels", [])]
                  for s in char.get("skills") or []]
        if key.startswith("trap_"):
            add(key, dict(name=char["name"], text=describe(char), skills=[s[0] for s in levels if s]))
            continue
        ranks = {}
        for mid in equip.get(key) or []:
            ranks[mid] = [[rows for part in phase.get("parts") or [] if not part.get("isToken")
                           for field in ("overrideTraitDataBundle", "addOrOverrideTalentDataBundle")
                           if (rows := candidates(part.get(field), field))]
                          for phase in modules.get(mid, {}).get("phases", [])]
        add(key, dict(text=describe(char), traits=candidates(char.get("trait")),
                      talents=[candidates(t) for t in char.get("talents") or []],
                      skills=levels, modules=ranks))
    for key, enemy in table("enemy_handbook_table")["enemyData"].items():
        parts = [dict(title=item.get("textFormat") == "TITLE", text=describe(item, "text"))
                 for item in enemy.get("abilityList") or [] if item.get("text")]
        add(key, dict(text=describe(enemy), parts=parts))
    for index, rows in buckets.items():
        body = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()
        if len(body) > 1024*1024:
            raise ValueError("Inspection document exceeds host limit")
        (out / f"stage-inspect-{lang}-{index}.json").write_bytes(body)
