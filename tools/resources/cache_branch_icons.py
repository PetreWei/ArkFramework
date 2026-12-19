"""Cache PRTS profession branch icons by game ID."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import quote

from cache_module_icons import fetch


def icon_url(name):
    filename = "\u804c\u4e1a\u5206\u652f\u56fe\u6807_" + name + ".png"
    digest = hashlib.md5(filename.encode(), usedforsecurity=False).hexdigest()
    return f"https://media.prts.wiki/{digest[0]}/{digest[:2]}/{quote(filename)}"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("table", type=Path, help="CN uniequip_table.json")
    parser.add_argument("output", type=Path, help="Path to runtime/data/branch-icons")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    rows = json.loads(args.table.read_text("utf-8-sig"))["subProfDict"]
    urls = {key: icon_url(row["subProfessionName"]) for key, row in rows.items()
            if re.fullmatch("[a-z]+", key)}
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda k: fetch(args.output, k, urls[k]), urls))
    missing = [k for k in urls if not (args.output / (k + ".png")).is_file()]
    print(len(urls) - len(missing), "of", len(urls), "icons available")
    if missing:
        print("Missing:", *missing)
