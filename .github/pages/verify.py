"""Prepare and audit the public Web client with the Python standard library."""
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZipFile
import json
import re
import subprocess
import sys

# A fixed allowlist also bounds the set of URLs an auditor will fetch.
PUBLIC = frozenset("""
index.html client.js dsh.js shell.js dsh.css connect-sw.js licenses.txt
manifest.webmanifest favicon.svg favicon-dark.svg apple-touch-icon.png
icon-192.png icon-512.png icon-maskable-512.png
""".split())
ARCHIVE = PUBLIC | {".nojekyll", "_headers", "health", "welcome.html"}
LIMIT = 16 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def digest(data):
    return sha256(data).hexdigest()


def prepare(tag, assets, destination):
    require(re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag), "Expected a release tag")
    require(tag == "v" + json.loads(Path("package.json").read_bytes())["version"],
            "Source version differs from tag")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    require(not subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"]),
            "Use a clean release checkout")
    require(subprocess.check_output(["git", "rev-parse", "refs/tags/" + tag + "^{commit}"],
                                    text=True).strip() == commit, "Tag does not match checkout")
    name = "dsh-connect-web-" + tag[1:] + ".zip"
    archive = assets / name
    require(archive.stat().st_size <= LIMIT, "Unexpected archive size")
    checksum = digest(archive.read_bytes())
    lines = (assets / "SHA256SUMS").read_text(encoding="ascii").splitlines()
    require([line for line in lines if line.endswith("  " + name)] == [checksum + "  " + name],
            "Web archive differs from SHA256SUMS")
    build = Path("dist/public")
    require({p.name for p in build.iterdir()} == ARCHIVE, "Review the static file list")
    files = {}
    with ZipFile(archive) as bundle:
        require(sorted(bundle.namelist()) == sorted(ARCHIVE), "Unexpected or duplicate ZIP entry")
        require(sum(f.file_size for f in bundle.infolist()) <= LIMIT, "ZIP contents too large")
        for entry in bundle.infolist():
            p = build / entry.filename
            require(entry.external_attr >> 16 == 0o100644 and p.is_file() and not p.is_symlink(),
                    "Expected regular files")
            data = bundle.read(entry)
            require(data == p.read_bytes(), "Tagged build differs from archive: " + p.name)
            if p.name == "welcome.html":
                files["index.html"] = data
            elif p.name in PUBLIC and p.name != "index.html":
                files[p.name] = data
    # Older ZIPs use root-only assets and must never replace the Pages site.
    html = files["index.html"]
    require(b'src="./client.js?v=' in html and b'http-equiv="Content-Security-Policy"' in html
            and b'<template id="welcome-resources">' in html,
            "This release does not support project Pages")
    manifest = {
        "tag": tag, "commit": commit, "archive": name, "sha256": checksum,
        "entry": "welcome.html",
        "files": {k: digest(v) for k, v in files.items()},
    }
    metadata = (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode()
    destination.mkdir()
    for filename, data in files.items():
        (destination / filename).write_bytes(data)
    (destination / "version.json").write_bytes(metadata)
    print("commit=" + commit)
    print("archive_sha256=" + checksum)
    print("manifest_sha256=" + digest(metadata))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def audit(url, expected):
    site = urlsplit(url)
    require(site.hostname and not site.username and not site.password and
            site.scheme == "https" and not site.query and not site.fragment,
            "Use the final HTTPS site URL")
    require(re.fullmatch("[0-9a-f]{64}", expected), "Expected a trusted version.json SHA-256")
    opener = build_opener(NoRedirect())

    def read(path):
        request = Request(url.rstrip("/") + "/" + path,
                          headers={"Cache-Control": "no-cache", "Accept-Encoding": "identity"})
        with opener.open(request, timeout=15) as response:
            data = response.read(LIMIT + 1)
            require(response.status == 200 and len(data) <= LIMIT, "Unexpected response")
            return data

    # Never trust a digest list supplied solely by the site under test.
    metadata = read("version.json")
    require(digest(metadata) == expected, "Unexpected deployed version.json")
    manifest = json.loads(metadata)
    require(re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", manifest["tag"]), "Unexpected live tag")
    require(set(manifest["files"]) == PUBLIC, "Unexpected live file list")
    for name in sorted(PUBLIC):
        checksum = manifest["files"][name]
        require(re.fullmatch("[0-9a-f]{64}", checksum), "Unexpected live digest")
        path = "" if name == "index.html" else name
        require(digest(read(path)) == checksum, "Live mismatch: " + name)
        # A CDN can cache the URL the browser loads separately from the bare
        # filename. The worker uses the release version, other assets a hash.
        if name not in {"index.html", "licenses.txt"}:
            version = manifest["tag"][1:] if name == "connect-sw.js" else checksum[:20]
            url_path = path + "?v=" + version
            require(digest(read(url_path)) == checksum, "Live mismatch: " + url_path)
    print("Verified", manifest["tag"], manifest["commit"], len(PUBLIC), "public files")


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "prepare":
        prepare(sys.argv[2], Path(sys.argv[3]), Path(sys.argv[4]))
    elif len(sys.argv) == 4 and sys.argv[1] == "audit":
        audit(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit("Use prepare TAG RELEASE_DIRECTORY NEW_DIRECTORY or audit URL MANIFEST_SHA256")
