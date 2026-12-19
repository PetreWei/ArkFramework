"""Check editor limits against the independent local provider checkout."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[2]
plugin = root.parent / "ArkOperation"
ui = (root / "ui/src/operation/squad/capacity.ts").read_text(encoding="utf8")
storage = (plugin / "provider/SquadRepository.h").read_text(encoding="utf8")
model = (plugin / "src/Model.h").read_text(encoding="utf8")


def constant(source, name):
    match = re.search(r"\b" + name + r"\s*=\s*(\d+)", source)
    assert match, name
    return int(match[1])


assert constant(ui, "squadLimit") == constant(storage, "slotLimit") == 26
assert constant(ui, "maxSquadMembers") == constant(model, "maxSquadMembers") == 32
