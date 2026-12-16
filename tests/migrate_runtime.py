"""Verify flat and structured installs without reading any user data."""
from pathlib import Path
from subprocess import run
import sys
import tempfile

script = Path(__file__).resolve().parents[1] / "cmake/migrate-runtime.cmake"
with tempfile.TemporaryDirectory() as temp:
    old, new = Path(temp) / "old runtime", Path(temp) / "new runtime"
    for folder in (old, new):
        (folder / "data").mkdir(parents=True)
        (folder / "ArkFramework.dll").touch()
    (old / "workspace.ini").write_bytes(b"first")
    (old / "web-editor-request.json").write_bytes(b"stale")
    (old / "config").mkdir()
    (old / "config/web-draft.json").write_bytes(b"second")
    (old / "config/native-battle-draft.json.bak").write_bytes(b"backup")
    (old / "native-battle.log").write_bytes(b"log")
    (old / "resource-index.tsv").write_bytes(b"old")
    (new / "data/resource-index.tsv").write_bytes(b"new")
    command = [sys.argv[1], f"-Dsource={old}", f"-Dtarget={new}", "-P", str(script)]
    (old / "workspace.db").write_bytes(b"offline fixture")
    journal = old / "workspace.db-journal"
    journal.touch()
    assert run(command, capture_output=True).returncode != 0
    assert not (new / "workspace.db").exists()
    journal.unlink()
    (new / "config").mkdir()
    late = new / "config/web-draft.json"
    late.write_bytes(b"conflict")
    assert run(command, capture_output=True).returncode != 0
    assert late.read_bytes() == b"conflict"
    assert not (new / "workspace.db").exists()
    assert not (new / "config/workspace.ini").exists()
    late.unlink()
    for _ in range(2):
        run(command, check=True)
    assert (new / "workspace.db").read_bytes() == b"offline fixture"
    assert (new / "data/resource-index.tsv").read_bytes() == b"new"
    assert (new / "config/web-draft.json").read_bytes() == b"second"
    assert not list(new.rglob("web-editor-request.json"))
    assert not (new / "config/native-battle-draft.json.bak").exists()
    assert (new / "logs/native-battle.log").read_bytes() == b"log"
    settings = new / "config/workspace.ini"
    assert settings.read_bytes() == b"first"
    settings.write_bytes(b"changed")
    conflict = run(command, capture_output=True)
    assert conflict.returncode != 0 and b"Conflict" in conflict.stderr
    assert settings.read_bytes() == b"changed"
    assert (old / "workspace.ini").read_bytes() == b"first"
