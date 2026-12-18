"""Inspect x64 build products without loading DLLs or starting the game."""
from pathlib import Path
from struct import unpack_from
import sys


def imports(path):
    data = Path(path).read_bytes()
    def word(at):
        return unpack_from("<H", data, at)[0]
    def dword(at):
        return unpack_from("<I", data, at)[0]

    pe = dword(0x3c)
    opt = pe + 24
    assert data[pe:pe+4] == b"PE\0\0" and word(opt) == 0x20b, path
    table = opt + word(pe + 20)

    def offset(rva):
        for i in range(word(pe + 6)):
            section = table + 40*i
            delta = rva - dword(section + 12)
            if 0 <= delta < dword(section + 16):
                return dword(section + 20) + delta
        raise ValueError(f"{path}: unmapped RVA {rva}")

    # PE32+ data directories 1 (imports) and 13 (delay imports).
    for index, stride, name in [(1, 20, 12), (13, 32, 4)]:
        if index >= dword(opt + 108):
            continue
        rva = dword(opt + 112 + 8*index)
        if rva:
            row = offset(rva)
            while dword(row + name):
                start = offset(dword(row + name))
                yield data[start:data.index(0, start)].decode("ascii").lower()
                row += stride


if __name__ == "__main__":
    root = Path(sys.argv[1])
    runtime = root / "runtime" if (root / "runtime").is_dir() else root
    targets = [root / "ArkFramework.exe", runtime / "ArkFramework.dll",
               runtime / "ArkBootstrap.dll"]
    if (runtime / "plugins/ArkAnalytics.dll").exists():
        targets.append(runtime / "plugins/ArkAnalytics.dll")
    if (runtime / "plugins/ArkOperation.dll").exists():
        targets.append(runtime / "plugins/ArkOperation.dll")
    if (root / "ArkWorkspace.dll").exists():
        targets.append(root / "ArkWorkspace.dll")
    for path in targets:
        libraries = set(imports(path))
        # A host-local VC runtime can predate the compiler used for this release.
        dynamic_crt = sorted(lib for lib in libraries if lib.startswith(("msvcp1", "vcruntime1")))
        if dynamic_crt:
            raise SystemExit(f"{path.name} requires a shared MSVC runtime: {dynamic_crt}")
        if path.name == "ArkFramework.exe":
            assert "arkworkspace.dll" not in libraries, "Host must run without a provider"
        assert libraries and not libraries.intersection({"arkimgui.dll", "workspace.dll"}), (path, libraries)
        print(path.name, len(libraries), "dependencies checked")
    assert not (runtime / "ArkImGui.dll").exists()
    assert not (runtime / "plugins/workspace.dll").exists()
