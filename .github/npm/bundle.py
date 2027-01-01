"""Package the approved GitHub host payload as an installable DSH profile bundle."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory

BASE = Path(__file__).resolve().parent
RUNTIME = (
    "admin.js", "channel.js", "devices.js", "history.js", "host-config.js", "lan.js", "manage.js",
    "peers.js", "plugin.js", "dist/plugin-ui.js", "scripts/cli.js", "scripts/provision.js", "ui/config.js",
)
DOCS = ("LICENSE", "SECURITY.md", "SECURITY.zh-CN.md", "THIRD_PARTY_NOTICES.txt")


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode()


def read_files(bundle):
    with tarfile.open(bundle, "r:gz") as tar:
        rows = tar.getmembers()
        require(all(f.isfile() and f.name.startswith("package/")
                    and ".." not in Path(f.name).parts and not f.linkname for f in rows),
                "Invalid package entries")
        require(len(rows) == len({f.name for f in rows}), "Duplicate package entries")
        return {f.name[8:]: tar.extractfile(f).read() for f in rows}


def build(repo, tag, assets, output):
    require(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9-]*/dsh-connect", repo), "Invalid repository")
    require(re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag), "Expected a stable version")
    version = tag[1:]
    url = "https://github.com/" + repo
    scope = repo.split("/")[0].lower()
    name = "@" + scope + "/dsh-connect"
    source = assets / f"dsh-connect-{version}.tgz"
    digest = sha256(source.read_bytes()).hexdigest()
    checks = (assets / "SHA256SUMS").read_text().splitlines()
    require(checks.count(f"{digest}  {source.name}") == 1, "Release tarball verification failed")
    raw = read_files(source)
    pkg = json.loads(raw["package.json"])
    require(pkg["name"] == "dsh-connect" and pkg["version"] == version
            and pkg["license"] == "MIT" and pkg["type"] == "module", "Unexpected release metadata")
    engines = pkg.get("engines", {})
    require(isinstance(engines.get("dsh"), str) and engines["dsh"].strip(),
            "Missing DSH compatibility range")
    # The outer scope identifies the npm publisher. DSH discovers the nested
    # module from its relative patch path, retaining the existing Web ID.
    manifest = {
        "name": name,
        "version": version,
        "description": pkg["description"],
        "keywords": ["dsh", "dsh-plugin", *pkg["keywords"]],
        "type": "module",
        "license": pkg["license"],
        "repository": {"type": "git", "url": "git+" + url + ".git"},
        "homepage": url + "#readme",
        "bugs": {"url": url + "/issues"},
        "engines": engines,
        "main": "./plugin/entry.js",
        "exports": {
            ".": "./plugin/entry.js", "./package.json": "./package.json",
            "./locale/*.json": "./locale/*.json",
        },
        "dsh": {"bundle": {"patch": "./cordis.patch.yml"}},
        "dependencies": pkg["dependencies"],
        "publishConfig": {"access": "public"},
    }
    files = {
        "package.json": encode(manifest),
        "locale/en.json": encode({"meta": {
            "title": "DSH Connect",
            "description": "Connect to another DSH host or share this computer with trusted devices. Direct and relay connections are end-to-end encrypted.",
        }}),
        "locale/zh.json": encode({"meta": {
            "title": "DSH Connect",
            "description": "连接其他 DSH 主机，或与可信设备共享这台电脑。直连和中继均使用端到端加密。",
        }}),
        "plugin/package.json": encode({
            "name": pkg["name"], "version": version, "private": True,
            "type": "module", "main": "./entry.js",
            "exports": {**pkg["exports"], ".": "./entry.js"},
            "dsh": {"client": pkg["dsh"]["client"]},
        }),
        "cordis.patch.yml": (BASE / "cordis.patch.yml").read_bytes(),
        "plugin/entry.js": (BASE / "entry.js").read_bytes(),
        "manage.js": (BASE / "manage.js").read_bytes(),
        **{"plugin/" + key: raw[key] for key in RUNTIME},
        **{key: raw[key] for key in DOCS},
    }
    # Keep DSH's registration ID stable while binding Plugin Manager's
    # settings and activation slots to the actual scoped package name.
    client = "plugin/dist/plugin-ui.js"
    marker = b'"__DSH_CONNECT_NPM_PACKAGE__"'
    require(files[client].count(marker) == 1, "Missing or ambiguous npm slot marker")
    files[client] = files[client].replace(marker, json.dumps(name).encode())
    manage = '${DSH_HOME:-$HOME/.dsh}/profiles/web/node_modules/' + name + '/manage.js'
    for filename in ("README.md", "README.zh-CN.md"):
        doc = (BASE / (filename + ".in")).read_text(encoding="utf-8")
        for key, value in {"REPO": url, "PACKAGE": name, "TAG": tag,
                           "MANAGE": manage, "VERSION_SUFFIX": "@" + version}.items():
            doc = doc.replace("@@" + key + "@@", value)
        require("@@" not in doc, "Unresolved documentation variable")
        files[filename] = doc.encode()
    output.mkdir()
    with TemporaryDirectory() as tmp:
        for key, data in files.items():
            path = Path(tmp) / key
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            path.chmod(0o644)
        subprocess.run(["npm", "pack", "--ignore-scripts", "--silent",
                        "--pack-destination", str(output.resolve())], cwd=tmp, check=True)
    result = output / f"{scope}-dsh-connect-{version}.tgz"
    require(read_files(result) == files, "Unexpected npm tarball contents")
    checksum = sha256(result.read_bytes()).hexdigest()
    (output / "SHA256SUMS").write_text(f"{checksum}  {result.name}\n", encoding="ascii")
    print(f"Verified {name}@{version} with {len(files)} files and SHA-256 {checksum}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("repo")
    parser.add_argument("tag")
    parser.add_argument("assets", type=Path)
    parser.add_argument("output", type=Path)
    opts = parser.parse_args()
    build(opts.repo, opts.tag, opts.assets, opts.output)
