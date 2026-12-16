"""Verify runtime selection through the packaged executable without starting services."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


with tempfile.TemporaryDirectory() as folder:
    base = Path(folder)
    exe = base / "ArkFramework.exe"
    shutil.copyfile(sys.argv[1], exe)

    def check(expected):
        result = subprocess.run([exe, "--check"], cwd=base, timeout=10)
        assert result.returncode == expected, (result.returncode, expected)

    def populate(root):
        (root / "plugins").mkdir(parents=True, exist_ok=True)
        for name in ("ArkFramework.dll", "ArkBootstrap.dll"):
            (root / name).touch()

    # A stale developer workspace must never satisfy a missing runtime.
    legacy = base / ".tools/live-workspace"
    populate(legacy)
    check(2)
    populate(base)
    check(0)

    # An installed runtime takes precedence even when it is incomplete.
    runtime = base / "runtime"
    runtime.mkdir()
    check(2)
    populate(runtime)
    (base / "ArkFramework.dll").unlink()
    check(0)
