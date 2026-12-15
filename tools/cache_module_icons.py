"""Cache PRTS module type icons for the offline workbench."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess


def fetch(folder, key, url=None):
    path = folder / (key + ".png")
    if path.exists():
        return
    try:
        url = url or "https://torappu.prts.wiki/assets/uniequip_type/" + path.name
        data = subprocess.check_output(["curl", "-fsS", "--max-time", "15", "--max-filesize", "65536", url])
        if len(data) > 65536 or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid icon")
        path.write_bytes(data)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(key, error)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("table", type=Path, help="Path to uniequip_table.json")
    parser.add_argument("output", type=Path, help="Path to runtime/data/module-icons")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    rows = json.loads(args.table.read_text("utf-8-sig"))["equipDict"]
    keys = {row["typeIcon"].lower() for row in rows.values() if row["type"] == "ADVANCED"}
    if not all(re.fullmatch(r"[a-z0-9]+-[a-z0-9]+", key) for key in keys):
        raise ValueError("Unexpected module type")
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda key: fetch(args.output, key), sorted(keys)))
    print(sum((args.output / (k + ".png")).is_file() for k in keys), "of", len(keys), "icons available")
