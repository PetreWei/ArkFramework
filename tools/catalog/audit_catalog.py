"""Compare a built catalog with its local source snapshot. Never contact a game service."""
import argparse
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import re
import sys

from build_previews import identity, level_key, read, record_kind, sources
from build_resource_index import records
from build_stage_order import event_category, family_id, generate

UI = Path(__file__).resolve().parents[2] / "ui/src"


def audit(data, index, previews, sequence_path=UI / "operation/stage/stageSequence.ts"):
    table = read(data / "excel/stage_table.json")["stages"]
    rows = read(previews / "metadata.json")
    coverage = read(previews / "coverage.json")
    header, *lines = index.read_text(encoding="utf-8-sig").splitlines()
    base = [line.split("\t")[1] for line in lines if line.startswith("S\t")]
    native = set(base)
    expected = {row[1] for row in records(data) if row[0] == "S"}
    ids = [row["id"] for row in rows]
    known = native | set(ids)
    errors = defaultdict(list)
    if len(base) != int(header.split("\t")[1]):
        errors["wrongIndexCount"].append(len(base))
    for key, count in Counter(base + ids).items():
        if count > 1:
            errors["duplicateIds"].append(key)
    stories = {k for k, v in table.items() if v.get("isStoryOnly")}
    activities = read(data / "excel/activity_table.json")["basicInfo"]
    supplemental = {}
    levels = {key:level_key(stage.get("levelId") or "") for key,stage in table.items()}
    for cat, _, _, stage in sources(data):
        key = identity(stage)
        supplemental[key] = cat
        levels[key] = level_key(stage.get("levelId") or "")
        for path in stage.get("levelReplaceIds") or []:
            levels["map_" + Path(path).stem] = level_key(path)
    required = set(table).difference(stories) | set(supplemental)
    for reason, keys in [
        ("missingNative", expected-native), ("staleNative", native-expected),
        ("missingOperations", required-known), ("storyLeak", stories & known),
    ]:
        if keys:
            errors[reason].extend(sorted(keys))

    with TemporaryDirectory() as tmp:
        generated = Path(tmp) / "sequence.ts"
        generate(data, generated)
        sequence = generated.read_text(encoding="utf8")
        if sequence != sequence_path.read_text(encoding="utf8"):
            errors["staleSequence"].append("Run build_stage_order.py")
    modes = {key: cat for cat, group in re.findall(r'^  \["(\w+)","([^"]+)"', sequence, re.M)
             for key in group.split()}
    categories = set(re.findall(r"^  (\w+): \[", (UI / "i18n/i18n.ts").read_text(encoding="utf8"), re.M))
    files = {level_key(p.relative_to(data / "levels").as_posix())
             for p in (data / "levels").rglob("level_*.json")}
    resources = defaultdict(list)
    families = set()
    status = Counter()
    for key in sorted(native & expected):
        stage = table[key]
        if modes.get(key) not in categories | {"GUIDE"}:
            errors["unclassified"].append(key)
        resources[level_key(stage["levelId"])].append(key)
        families.add(family_id(key, native))
        status["unsupported" if modes.get(key) == "DUEL" else
               "presetCandidate" if stage.get("isPredefined") else "customCandidate"] += 1

    missing = []
    for row in rows:
        key, cat, path = row["id"], row["category"], row["levelKey"]
        expected_category = supplemental.get(key)
        if key in table:
            event = key.split("_")[0]
            act = activities.get(event, {})
            expected_category = "MAIN" if event == "easy" else event_category(event, act.get("type"), act.get("displayType"))
        if cat not in categories or (expected_category and cat != expected_category):
            errors["wrongCategory"].append(key)
        if key in levels and path != levels[key]:
            errors["wrongResource"].append(key)
        if row.get("fileOnly") and key != "map_" + row["zone"] + "_" + Path(path).stem.removeprefix("level_"):
            errors["wrongResource"].append(key)
        if key not in required and not (row.get("fileOnly") or (row.get("sourceId") and key in levels)):
            errors["obsolete"].append(key)
        for field in ("parent", "family", "sourceId"):
            if row.get(field) and row[field] not in known:
                errors["orphan"].append([key, field])
        if row.get("parent") and modes.get(row["parent"]) != cat:
            errors["wrongParentMode"].append(key)
        kind = record_kind(cat, key, row.get("fileOnly"))
        if row.get("kind") != kind:
            errors["wrongKind"].append(key)
        if row["preview"] == "level":
            resources[path].append(key)
            if path not in files:
                errors["missingLevel"].append(key)
        elif row["preview"] == "record":
            missing.append(key)
        if kind in ("asset", "internal"):
            status[kind] += 1
        else:
            parent = row.get("parent")
            families.add(family_id(parent, native) if parent else (cat, row["zone"], row.get("family") or key))
            status["unsupported" if row["preview"] == "record" else "preview"] += 1
    training = {p for p in files if re.fullmatch(r"obt/training/level_mechanism_[1-7]", p)}
    unused = sorted(files - resources.keys() - training)
    if len(training) != 7:
        errors["missingTraining"].append(len(training))
    if coverage["baseRecords"] != len(native) or coverage["files"] != len(files):
        errors["staleCoverage"].append("Incorrect base or file count")
    if unused != coverage["unassigned"] or missing != coverage["missing"] or len(rows) != coverage["added"]:
        errors["staleCoverage"].append("Rebuild previews")
    expected_docs = {"stage-" + r["id"] + ".json" for r in rows if r["preview"] != "record"}
    actual_docs = {p.name for p in previews.glob("stage-*.json")}
    if expected_docs != actual_docs:
        errors["staleDocuments"].extend(sorted(expected_docs ^ actual_docs))
    return dict(native=len(native), supplemental=len(rows), families=len(families), training=len(training),
                excludedStories=len(stories), status=dict(status), missingLevels=missing, unassigned=unused,
                sharedLevels={k:v for k,v in resources.items() if len(v)>1}, errors=dict(errors))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("../ArknightsGameData/zh_CN/gamedata"))
    parser.add_argument("--index", type=Path, default=Path("runtime/data/resource-index.tsv"))
    parser.add_argument("--previews", type=Path, default=Path("runtime/data/previews-v1"))
    parser.add_argument("--report", type=Path, default=Path("build/catalog-audit.json"))
    args = parser.parse_args()
    report = audit(args.data, args.index, args.previews)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf8")
    print({k:len(v) if isinstance(v,list) or k=="sharedLevels" else v for k,v in report.items()})
    sys.exit(bool(report["errors"]))
