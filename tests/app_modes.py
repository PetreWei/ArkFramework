"""Exercise only the EXE file preflight. Never start a loader or a browser."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def check(exe, expected):
    result = subprocess.run([exe, "--check"], timeout=5, cwd=exe.parent)
    assert result.returncode == expected, (result.returncode, expected)


with tempfile.TemporaryDirectory() as folder:
    base = Path(folder)
    exe = base / "ArkFramework.exe"
    shutil.copyfile(sys.argv[1], exe)
    root = base / "runtime"
    (root / "plugins").mkdir(parents=True)
    config = root / "workspace.ini"
    core = ("ArkFramework.dll", "ArkBootstrap.dll")
    assert subprocess.run([exe, "--desktop"], timeout=5, cwd=base).returncode == 1
    # Headless broker modes require the host's stop event; without it they exit
    # immediately instead of prompting or showing a dialog.
    assert subprocess.run([exe, "--broker"], timeout=5, cwd=base).returncode == 6
    assert subprocess.run([exe, "--loader", "--managed"], timeout=5, cwd=base).returncode == 6
    for name in core:
        (root / name).touch()
    check(exe, 0)
    config.write_text("[ui]\nbrowser=1\n")
    check(exe, 0)
    for name in core:
        (root / name).unlink()
        check(exe, 2)
        (root / name).touch()
    config.write_text("[ui]\nbrowser=0\n")
    check(exe, 0)
    (root / "plugins/workspace.dll").touch()
    check(exe, 0)
