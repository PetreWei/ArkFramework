"""Check manifests without launching any binaries or using an installed release."""
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile

script = Path(__file__).resolve().parents[1] / "cmake/verify-release.cmake"
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp) / "test release"
    names = ["ArkFramework.exe", "LICENSE", "licenses/MinHook.txt", "licenses/VUE-LICENSE.txt",
             "licenses/cpp-httplib.txt", "runtime/ArkBootstrap.dll", "runtime/ArkFramework.dll",
             "runtime/plugins/damage_meter.dll"]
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
    for name in ["runtime/workspace.db", "runtime/workspace.db-wal", "runtime/plugins/local_battle.dll",
                 "runtime/private.json", "debug.pdb"]:
        extra = root / name
        extra.touch()
        check(False)
        extra.unlink()
    (root / "LICENSE").write_bytes(b"tamper")
    check(False)
    assert sums.read_bytes() == original
    (root / "LICENSE").unlink()
    check(False)
