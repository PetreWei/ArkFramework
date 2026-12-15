"""Cache the eight game profession icons for the offline workbench."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from cache_module_icons import fetch

SOURCE = "https://raw.githubusercontent.com/Aceship/Arknight-Images/0b28f9562fcadbd644c6225f8f8aefbb500b4d22/classes/"
CLASSES = {
    "pioneer": "vanguard", "warrior": "guard", "tank": "defender", "sniper": "sniper",
    "caster": "caster", "medic": "medic", "support": "supporter", "special": "specialist",
}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path to runtime/data/class-icons")
    folder = parser.parse_args().output
    folder.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda k: fetch(folder, k, SOURCE + "class_" + CLASSES[k] + ".png"), CLASSES))
    if not all((folder / (k + ".png")).is_file() for k in CLASSES):
        raise SystemExit("Incomplete class icon cache")
