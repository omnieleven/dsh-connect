"""Create deterministic public assets from a clean, checked tag and its build."""
import hashlib
import json
from pathlib import Path
import re
import stat
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
from datetime import datetime, timezone
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def git(*args):
    return subprocess.check_output(["git", *args])


def regular(path):
    require(stat.S_ISREG(path.lstat().st_mode), "Expected a regular file")
    require(path.resolve().is_relative_to(Path.cwd()), "Unexpected file outside checkout")
    return path.read_bytes()


def archive(path, files, stamp):
    with ZipFile(path, "x") as z:
        for name, (data, mode) in sorted(files.items()):
            entry = ZipInfo(name, stamp)
            entry.create_system = 3
            entry.external_attr = mode << 16
            z.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(path) as z:
        require(z.namelist() == sorted(files), "Unexpected ZIP entries")
        for name, (data, mode) in files.items():
            info = z.getinfo(name)
            require(z.read(name) == data and info.external_attr >> 16 == mode,
                    "ZIP validation failed")


def main(tag, dest):
    pkg = json.loads(regular(Path("package.json")))
    version = pkg["version"]
    require(re.fullmatch(r"v\d+\.\d+\.\d+", tag) and tag == "v" + version,
            "Tag differs from package version")
    require(pkg["name"] == "dsh-connect" and pkg["license"] == "MIT", "Unexpected package")
    require(not git("status", "--porcelain", "--untracked-files=no"), "Dirty checkout")
    dest.mkdir()
    # All files use the UTC date of the commit, independent of runner locale.
    date = datetime.fromtimestamp(int(git("show", "-s", "--format=%ct", "HEAD")), timezone.utc)
    stamp = (date.year, date.month, date.day, 0, 0, 0)
    source = {}
    for row in git("ls-files", "--stage", "-z").decode().rstrip("\0").split("\0"):
        meta, filename = row.split("\t", 1)
        mode, blob, stage = meta.split()
        require(mode in ("100644", "100755") and stage == "0", "Unexpected Git mode")
        require(git("hash-object", "--no-filters", "--", filename).decode().strip() == blob,
                "Tracked bytes differ from Git")
        source["dsh-connect/" + filename] = regular(Path(filename)), int(mode, 8)
    web = {p.name: (regular(p), 0o100644) for p in Path("dist/public").iterdir()}
    require({"index.html", "connect-sw.js", "licenses.txt", "_headers", ".nojekyll"} <= web.keys(),
            "Incomplete static site")
    archive(dest / f"dsh-connect-{version}.zip", source, stamp)
    archive(dest / f"dsh-connect-web-{version}.zip", web, stamp)
    # npm pack preserves filesystem permissions. Stage only the advertised
    # files with a fixed mode, including the generated client entry point.
    plugin = dest / f"dsh-connect-{version}.tgz"
    names = pkg["files"] + ["package.json", "README.md", "LICENSE"]
    expected = {"package/" + name for name in names}
    with TemporaryDirectory() as tmp:
        for name in names:
            require(not Path(name).is_absolute() and ".." not in Path(name).parts, "Invalid file path")
            path = Path(tmp) / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(regular(Path(name)))
            path.chmod(0o644)
        subprocess.run(["npm", "pack", "--ignore-scripts", "--silent",
                        "--pack-destination", str(dest.resolve())], cwd=tmp, check=True)
    with tarfile.open(plugin) as tar:
        for f in tar:
            require(f.isfile() and f.mode == 0o644 and f.name in expected and not f.linkname and not f.pax_headers
                    and not f.uid and not f.gid and not f.uname and not f.gname,
                    "Unexpected tar entry")
            expected.remove(f.name)
            require(tar.extractfile(f).read() == regular(Path(f.name[8:])), "Tar content mismatch")
    require(not expected, "Incomplete plugin package")
    files = sorted(dest.iterdir())
    require(len(files) == 3, "Unexpected package output")
    (dest / "SHA256SUMS").write_text("".join(
        f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n" for f in files
    ), encoding="ascii")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
