"""Stage a matched set of web catalog artifacts without overwriting the installed workspace."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

from audit_catalog import audit
from build_previews import build as previews, write
from build_preset_training import build as presets
from build_resource_index import generate as index
from build_stage_order import generate as sequence
from build_training_grounds import generate as training
from build_tactics import generate as tactics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("../ArknightsGameData/zh_CN/gamedata"))
    parser.add_argument("--resources", type=Path, default=Path("../ArknightsGameResource/levels.json"))
    parser.add_argument("--locales", type=Path, default=Path("../ArknightsGameData-i18n"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    out = args.output
    out.mkdir(parents=True, exist_ok=False)
    ui, data = out / "ui", out / "data"
    ui.mkdir()
    data.mkdir()
    sequence(args.data, ui / "stageSequence.ts")
    training(args.data, args.locales, ui / "trainingGrounds.ts")
    index(args.data, data / "resource-index.tsv")
    subprocess.run([sys.executable, root / "tools/catalog/build_languages.py", args.locales, data / "i18n"], check=True)
    (data / "presets-v1").mkdir()
    write(data / "presets-v1/metadata.json", presets(args.data))
    pack = data / "previews-v1"
    previews(args.data, pack, args.resources, args.locales)
    tactics(args.data, args.locales, pack, data / "tactics-v1")
    report = audit(args.data, data / "resource-index.tsv", pack, ui / "stageSequence.ts")
    (out / "audit.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    if report["errors"]:
        raise SystemExit(f"Catalog failed validation. See {out / 'audit.json'}")
    subprocess.run([sys.executable, root / "tests/resources/check_previews.py", pack], check=True)
    print("Validated catalog at", out)


if __name__ == "__main__":
    main()
