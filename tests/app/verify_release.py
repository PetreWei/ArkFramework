"""Check manifests without launching any binaries or using an installed release."""
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

script = Path(__file__).resolve().parents[2] / "cmake/verify-release.cmake"
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp) / "test release"
    names = ["ArkFramework.exe", "LICENSE", "licenses/MinHook.txt", "licenses/VUE-LICENSE.txt",
             "licenses/cpp-httplib.txt", "runtime/ArkBootstrap.dll", "runtime/ArkFramework.dll",
             "runtime/plugins/ArkAnalytics.dll"]
    for name in names:
        file = root / name
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_bytes(name.encode())
    sums = root / "SHA256SUMS"
    command = [sys.argv[1], "-Doutput=test release", "-P", str(script)]

    def check(ok):
        result = subprocess.run(command, cwd=temp, capture_output=True)
        assert (result.returncode == 0) == ok, result.stderr

    check(False)
    assert not sums.exists()
    original = "".join(f"{hashlib.sha256(n.encode()).hexdigest()}  {n}\n" for n in sorted(names)).encode()
    sums.write_bytes(original)
    check(True)
    archive = [sys.executable, str(script.parents[1] / "tools/release/archive_release.py"), str(root), *names]
    extra = root / "runtime/workspace.db"
    extra.touch()
    subprocess.run(archive, check=True)
    extra.unlink()
    target = Path(str(root) + ".zip")
    checksum = Path(str(target) + ".sha256")
    with ZipFile(target) as bundle:
        assert sorted(n for n in bundle.namelist() if not n.endswith("/")) == sorted(names + ["SHA256SUMS"])
        assert bundle.read("SHA256SUMS") == original
        assert "runtime/data/" in bundle.namelist()
    assert checksum.read_text().split("  ")[0] == hashlib.sha256(target.read_bytes()).hexdigest()
    assert subprocess.run(archive, capture_output=True).returncode != 0
    checksum.unlink()
    assert subprocess.run(archive, capture_output=True).returncode != 0
    target.unlink()
    windows = original.replace(b"\n", b"\r\n")
    sums.write_bytes(windows)
    subprocess.run(archive, check=True)
    with ZipFile(target) as bundle:
        assert bundle.read("SHA256SUMS") == windows
    target.unlink()
    checksum.unlink()
    sums.write_bytes(original)
    for name in ["ArkWorkspace.dll", "runtime/workspace.db", "runtime/workspace.db-wal", "runtime/plugins/ArkOperation.dll",
                 "runtime/private.json", "debug.pdb"]:
        extra = root / name
        extra.touch()
        check(False)
        extra.unlink()
    (root / "LICENSE").write_bytes(b"tamper")
    assert subprocess.run(archive, capture_output=True).returncode != 0
    assert not target.exists() and not checksum.exists()
    check(False)
    assert sums.read_bytes() == original
    (root / "LICENSE").unlink()
    check(False)
