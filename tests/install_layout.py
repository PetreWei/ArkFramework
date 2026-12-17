"""Check the actual Web component and full install in isolated directories."""
from pathlib import Path
import subprocess
import sys
import tempfile


cmake, build, config, analytics = sys.argv[1:]
web = {"ArkFramework.exe", "LICENSE", "licenses/VUE-LICENSE.txt", "licenses/cpp-httplib.txt"}
full = web | {"licenses/MinHook.txt", "runtime/ArkBootstrap.dll", "runtime/ArkFramework.dll"}
if analytics == "1":
    full.add("runtime/plugins/damage_meter.dll")

for component, expected in [("Web", web), ("", full)]:
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        command = [cmake, "--install", build, "--prefix", directory]
        if config:
            command.extend(["--config", config])
        if component:
            command.extend(["--component", component])
        subprocess.run(command, check=True)
        files = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
        assert files == expected, (component, files ^ expected)
        if not component:
            for name in ("config", "logs", "cache", "data"):
                path = root / "runtime" / name
                assert path.is_dir() and not any(path.iterdir()), path
