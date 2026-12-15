"""Package only the files verified by cmake/package.cmake, never the runtime tree."""
import hashlib
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED


def archive(root, files):
    target = root.with_name(root.name + ".zip")
    checksum = target.with_name(target.name + ".sha256")
    if checksum.exists() or checksum.is_symlink():
        raise FileExistsError(checksum)
    manifest = (root / "SHA256SUMS").read_bytes()
    # Use the allowlist supplied by CMake. New runtime files must never enter the archive.
    stream = target.open("xb")
    try:
        with stream, ZipFile(stream, "w", compression=ZIP_DEFLATED) as bundle:
            for folder in ("data", "config", "logs", "cache"):
                bundle.writestr(f"runtime/{folder}/", b"")
            for name in files:
                bundle.write(root / name, name)
            bundle.writestr("SHA256SUMS", manifest)
        with ZipFile(target) as bundle:
            actual = "".join(f"{hashlib.sha256(bundle.read(n)).hexdigest()}  {n}\n"
                             for n in sorted(files)).encode()
            if bundle.read("SHA256SUMS").replace(b"\r\n", b"\n") != actual:
                raise ValueError("Archive contents differ from the release manifest")
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        with checksum.open("xb") as out:
            out.write(f"{digest}  {target.name}\n".encode())
    except Exception:
        target.unlink()
        raise


if __name__ == "__main__":
    archive(Path(sys.argv[1]), sys.argv[2:])
