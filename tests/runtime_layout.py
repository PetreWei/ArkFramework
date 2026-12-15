"""Test a real Windows directory junction inside an isolated checkout."""
from pathlib import Path
import _winapi
import subprocess
import sys
import tempfile

with tempfile.TemporaryDirectory() as folder:
    base = Path(folder)
    old = base / "package/ArkFramework-Web/runtime"
    tools = base / ".tools"
    (old / "config").mkdir(parents=True)
    tools.mkdir()
    root = base / "runtime"
    _winapi.CreateJunction(str(old),str(root))
    def run():
        return subprocess.run([sys.argv[1],base],timeout=10).returncode
    for name in ("ArkFramework.dll","ArkBootstrap.dll","web-editor-request.json","web-draft.json","native-battle.log"):
        (old/name).write_text(name)
    assert run()==1 and root.samefile(old)
    (tools/"consolidate-runtime").touch()
    (old/"config/web-draft.json").write_text("conflict")
    assert run()==1 and root.samefile(old)
    (old/"config/web-draft.json").unlink()
    assert run()==0 and not root.samefile(old)
    assert (root/"config/web-draft.json").read_text()=="web-draft.json"
    assert (root/"logs/native-battle.log").read_text()=="native-battle.log"
    assert (tools/"runtime-8.2-link").samefile(old)
    assert not (root/"web-editor-request.json").exists()
    assert run()==1
