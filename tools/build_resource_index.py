"""Build the workspace's small UTF-8 resource index without embedding any artwork."""

import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


def records(data):
    excel = data / "excel"
    stages = json.loads((excel / "stage_table.json").read_bytes())["stages"]
    for key, row in sorted(stages.items()):
        level = row.get("levelId")
        if not level or not row.get("code") or row.get("isStoryOnly"):
            continue
        if not (data / "levels" / (level + ".json")).is_file():
            continue
        yield ("S", key, row.get("name"), row["code"], row.get("stageType"), "0")

    chars = json.loads((excel / "character_table.json").read_bytes())
    chars.update(json.loads((excel / "char_patch_table.json").read_bytes())["patchChars"])
    for key, row in sorted(chars.items()):
        if key.startswith("char_") and not row.get("isNotObtainable"):
            stars = str(row["rarity"]).removeprefix("TIER_")
            yield ("C", key, row.get("name"), row.get("displayNumber"), row.get("profession"), stars)


def generate(data, output):
    rows = list(records(data))
    stages = sum(row[0] == "S" for row in rows)
    chars = len(rows) - stages
    if not stages or not chars:
        raise ValueError("Missing stages or characters. Check the local gamedata directory.")
    lines = [f"ark-resources-v1\t{stages}\t{chars}"]
    for row in rows:
        fields = [value or "" for value in row]
        for field, limit in zip(fields, (2, 128, 256, 128, 64, 2)):
            if len(field.encode()) >= limit or any(char in field for char in "\r\n\t\x00"):
                raise ValueError(f"Invalid field in {row[1]}: {field!r}")
        if not fields[-1].isdigit() or int(fields[-1]) > 6:
            raise ValueError(f"Bad rarity in {row[1]}")
        lines.append("\t".join(fields))
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = NamedTemporaryFile(dir=output.parent, delete=False)
    try:
        with temp:
            temp.write(("\n".join(lines) + "\n").encode())
        Path(temp.name).replace(output)
    finally:
        Path(temp.name).unlink(missing_ok=True)
    return stages, chars


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path, help="zh_CN/gamedata directory")
    parser.add_argument("--output", required=True, type=Path, help="workspace/resource-index.tsv")
    args = parser.parse_args()
    stages, chars = generate(args.data, args.output)
    print(f"{stages} stages, {chars} operators -> {args.output}")
