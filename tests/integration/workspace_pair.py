"""Exercise the staged host and provider without opening an installed database."""
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile

host, provider, data = map(Path, sys.argv[1:])
# Resolve the same external game tables as the local integration fixtures.
with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[2]) as folder:
    base = Path(folder)
    target = base / "runtime/data"
    target.mkdir(parents=True)
    exe = base / "ArkFramework.exe"
    shutil.copyfile(host, exe)
    shutil.copyfile(provider, base / "ArkWorkspace.dll")
    for name in ("resource-index.tsv", "enemy-index.json"):
        shutil.copyfile(data / name, target / name)
    subprocess.run([exe, "--check-workspace"], check=True, timeout=30)
    db = target.parent / "workspace.db"
    assert db.is_file()
    con = sqlite3.connect(db)
    try:
        assert con.execute("pragma user_version").fetchone() == (3,)
        assert con.execute("select count(*) from squads").fetchone() == (0,)
    finally:
        con.close()
    assert subprocess.run([exe, "--check-workspace"], timeout=10).returncode == 2
