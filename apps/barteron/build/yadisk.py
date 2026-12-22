"""Publish a verified Barteron NextGen installer from a local release build."""

import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
CONFIG = Path.home() / "Library/Application Support/Barteron Publisher/folder.json"
PRODUCT = "Barteron NextGen"
API = "https://cloud-api.yandex.net/v1/disk/"
VERSION = r"[0-9]+\.[0-9]+\.[0-9]+"
MAC_ARCH = {"arm64": "aarch64", "x86_64": "x64"}.get(platform.machine())
# Each suffix defines its own release history and cleanup scope.
BUNDLES = {
    "apk": ("", "android.apk"),
    "dmg": ("", f"{MAC_ARCH}.dmg"),
    "dmg-arm64": ("aarch64-apple-darwin", "aarch64.dmg"),
    "dmg-intel": ("x86_64-apple-darwin", "x64.dmg"),
    "nsis": ("x86_64-pc-windows-gnu", "x64-setup.exe"),
    "deb": ("x86_64-unknown-linux-gnu", "amd64.deb"),
    "appimage": ("x86_64-unknown-linux-gnu", "amd64.AppImage"),
}
# Keep the OS and variant visible even when the public listing truncates names.
DISK_LABELS = {
    "android.apk": "Android",
    "amd64.AppImage": "Linux AppImage x64",
    "amd64.deb": "Linux DEB x64",
    "aarch64.dmg": "macOS Apple Silicon",
    "x64.dmg": "macOS Intel",
    "x64-setup.exe": "Windows x64",
}
DELAYS = (0, 1, 2, 4, 8, 15, 30)


class Error(Exception):
    pass


class NotFound(Error):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


HTTP = build_opener(NoRedirect())


def credential():
    result = subprocess.run([
        "/usr/bin/security", "find-generic-password",
        "-s", "com.sonic.sonicrig.yandex-disk", "-a", "publisher", "-w",
    ], capture_output=True)
    if result.returncode or not result.stdout.strip():
        raise Error("Publisher credential unavailable in macOS Keychain")
    return result.stdout.decode("ascii").strip()


def request(req):
    try:
        with HTTP.open(req, timeout=900 if req.data else 60) as response:
            if req.get_method() == "GET":
                return json.load(response)
            expected = (201, 202) if req.get_method() == "PUT" else (202, 204)
            if response.status not in expected:
                raise Error(f"Unexpected HTTP {response.status}")
    except HTTPError as exc:
        exc.close()
        if exc.code == 404:
            raise NotFound("Yandex Disk resource not found") from None
        raise Error(f"Yandex Disk returned HTTP {exc.code}") from None


def api(endpoint, token=None, method="GET", **params):
    headers = {"Authorization": "OAuth " + token} if token else {}
    req = Request(API + endpoint + "?" + urlencode(params), headers=headers, method=method)
    # Retry transient network failures only for reads. Verify writes before trying again.
    if method == "GET":
        for delay in (1, 3):
            try:
                return request(req)
            except (OSError, http.client.HTTPException):
                time.sleep(delay)
    return request(req)


def inventory(config, token):
    files = {}
    offset = 0
    while True:
        folder = api("resources", token, path=config["path"], offset=offset, limit=100, sort="name",
                     fields="type,path,resource_id,public_url,_embedded.total,_embedded.items.name,"
                            "_embedded.items.type,_embedded.items.md5,_embedded.items.sha256")
        if (folder.get("type") != "dir" or not config["path"].endswith("/" + PRODUCT)
                or any(not config[k] or config[k] != folder.get(k)
                       for k in ("path", "resource_id", "public_url"))):
            raise Error(f"{PRODUCT} folder changed")
        page = folder["_embedded"]
        for item in page["items"]:
            if item["type"] == "file":
                files[item["name"]] = item
        offset += len(page["items"])
        if offset >= page["total"]:
            return files
        if not page["items"]:
            raise Error("Incomplete folder listing")


def disk_name(version, suffix):
    return f"{DISK_LABELS[suffix]} - {PRODUCT} {version}{Path(suffix).suffix}"


def previous(files, version, suffix):
    target = tuple(map(int, version.split(".")))
    older = {}
    prefix = re.escape(f"{DISK_LABELS[suffix]} - {PRODUCT} ")
    current = re.compile(rf"{prefix}({VERSION}){re.escape(Path(suffix).suffix)}")
    legacy = re.compile(rf"(?:{re.escape(PRODUCT)}|Barteron)_({VERSION})_{re.escape(suffix)}")
    for name, item in files.items():
        match = current.fullmatch(name) or legacy.fullmatch(name)
        if match:
            number = tuple(map(int, match[1].split(".")))
            if number > target:
                raise Error("Newer build already on Disk: " + name)
            if number < target:
                older[name] = item["md5"]
    return older


def upload(token, path, data):
    link = api("resources/upload", token, path=path, overwrite="true")
    url = urlsplit(link["href"])
    if (link["method"] != "PUT" or url.scheme != "https" or url.username is not None
            or not (url.hostname or "").endswith((".yandex.net", ".yandex.ru"))):
        raise Error("Unexpected upload endpoint")
    # The signed URL works without the OAuth header.
    request(Request(link["href"], method="PUT", data=data,
                    headers={"Content-Type": "application/octet-stream"}))


def public_match(config, name, digest):
    try:
        item = api("public/resources", public_key=config["public_url"], path="/" + name,
                   fields="type,sha256")
    except NotFound:
        return False
    return item["type"] == "file" and item["sha256"] == digest


def publish(config, token, version, suffix, data):
    name = disk_name(version, suffix)
    digest = hashlib.sha256(data).hexdigest()
    base = config["path"] + "/"
    files = inventory(config, token)
    old = previous(files, version, suffix)
    if files.get(name, {}).get("sha256") != digest:
        print("Uploading", name, flush=True)
        upload(token, base + name, data)

    for delay in DELAYS:
        time.sleep(delay)
        if public_match(config, name, digest):
            print("Verified", name, digest, config["public_url"], flush=True)
            break
    else:
        raise Error("Public SHA-256 not confirmed. Previous versions kept.")

    def remaining():
        current = inventory(config, token)
        if current.get(name, {}).get("sha256") != digest:
            raise Error("Replacement changed on Disk")
        return previous(current, version, suffix)

    pending = remaining()
    for filename, md5 in old.items():
        if filename not in pending:
            continue
        if not re.fullmatch(r"[0-9a-fA-F]{32}", md5) or pending[filename] != md5:
            raise Error("Previous installer changed: " + filename)
        api("resources", token, method="DELETE", path=base + filename, permanently="false", md5=md5)
        for delay in DELAYS:
            time.sleep(delay)
            pending = remaining()
            if filename not in pending:
                print("Moved to Trash", filename, flush=True)
                break
        else:
            raise Error("Removal not confirmed: " + filename)
    if pending:
        raise Error("Folder changed during publication. Run publish again.")


def installer(bundle, version):
    target, suffix = BUNDLES[bundle]
    if bundle == "dmg" and not MAC_ARCH:
        raise Error("Unsupported Mac architecture")
    if bundle == "apk":
        path = ROOT / "android/app/build/outputs/apk/release"
    else:
        directory = "dmg" if suffix.endswith(".dmg") else bundle
        path = ROOT / "src-tauri/target" / target / "release/bundle" / directory
    return path / f"{PRODUCT}_{version}_{suffix}", suffix


def deb_member(path, archive, member):
    compressed = subprocess.check_output(["/usr/bin/tar", "-xOf", path, archive])
    return subprocess.check_output(["/usr/bin/tar", "-xOf", "-", member], input=compressed)


def linux_x64(data):
    return data.startswith(b"\x7fELF\x02\x01") and data[18:20] == b"\x3e\0"


# Public SHA-256 fingerprint of the Barteron NextGen Android signing certificate.
ANDROID_CERT = "8a7357027cc788b7904ef3dade96c1f900124f23fd48c1e803c4bc9d14d6a0c7"


def verify_apk(path):
    sdk = Path(os.environ.get("ANDROID_HOME") or Path.home() / "Library/Android/sdk")
    tools = sdk / "build-tools/36.0.0"
    signature = subprocess.check_output(
        [tools / "apksigner", "verify", "--print-certs", path], text=True)
    if re.findall(r"^Signer #\d+ certificate SHA-256 digest: (\w+)$",
                  signature, re.MULTILINE) != [ANDROID_CERT]:
        raise Error("Unexpected Android signing certificate")
    info = subprocess.check_output([tools / "aapt2", "dump", "badging", path], text=True)
    version = path.name.split("_")[1]
    major, minor, patch = map(int, version.split("."))
    code = major * 1000000 + minor * 1000 + patch
    package = f"package: name='club.barteron.app' versionCode='{code}' versionName='{version}'"
    if (not info.startswith(package) or "application-debuggable" in info
            or f"application-label:'{PRODUCT}'" not in info.splitlines()):
        raise Error("Unexpected Android package, version or debug build")


def verify_dmg(path, suffix):
    arch = {"x64.dmg": "x86_64", "aarch64.dmg": "arm64"}[suffix]
    subprocess.run(["/usr/bin/hdiutil", "verify", "-quiet", path], check=True)
    with tempfile.TemporaryDirectory() as mount:
        subprocess.run(["/usr/bin/hdiutil", "attach", "-readonly", "-nobrowse", "-quiet",
                        "-mountpoint", mount, path], check=True)
        try:
            app = Path(mount) / f"{PRODUCT}.app"
            info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
            if (info.get("CFBundleIdentifier") != "club.barteron.desktop"
                    or info.get("CFBundleShortVersionString") != path.name.split("_")[1]
                    or info.get("CFBundleDisplayName") != PRODUCT
                    or info.get("CFBundleExecutable") != "barteron"):
                raise Error("Unexpected macOS application or version")
            binary = app / "Contents/MacOS/barteron"
            actual = subprocess.check_output(["/usr/bin/lipo", "-archs", binary], text=True)
            if actual.strip() != arch:
                raise Error(f"Expected {arch} macOS application")
            subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app], check=True)
        finally:
            subprocess.run(["/usr/bin/hdiutil", "detach", "-quiet", mount], check=True)


def verify(path, bundle, data):
    if bundle == "apk":
        verify_apk(path)
    elif BUNDLES[bundle][1].endswith(".dmg"):
        verify_dmg(path, BUNDLES[bundle][1])
    elif bundle == "nsis":
        subprocess.run(["7zz", "t", "-tNsis", path], check=True, stdout=subprocess.DEVNULL)
        for name in ("barteron.exe", "WebView2Loader.dll"):
            binary = subprocess.check_output(["7zz", "x", "-so", path, name])
            offset = int.from_bytes(binary[60:64], "little")
            if not binary.startswith(b"MZ") or binary[offset:offset+6] != b"PE\0\0\x64\x86":
                raise Error("Missing or invalid x64 binary: " + name)
    elif bundle == "deb":
        if not data.startswith(b"!<arch>\ndebian-binary") or b"data.tar." not in data:
            raise Error("Invalid Debian package")
        fields = deb_member(path, "control.tar.gz", "control").decode().splitlines()
        version = path.name.split("_")[1]
        if not {"Package: barteron-next-gen", "Architecture: amd64", "Version: " + version,
                "Replaces: barteron", "Conflicts: barteron"}.issubset(fields):
            raise Error("Unexpected Debian package metadata")
        if not linux_x64(deb_member(path, "data.tar.gz", "usr/bin/barteron")):
            raise Error("Invalid Debian binary")
    elif bundle == "appimage":
        if not linux_x64(data) or data[8:11] != b"AI\x02" or b"hsqs" not in data:
            raise Error("Invalid x86-64 AppImage")
        subprocess.run(["7zz", "t", "-tSquashFS", path], check=True, stdout=subprocess.DEVNULL)
        entries = ["AppRun", "AppRun.wrapped", "usr/bin/barteron"]
        listing = subprocess.check_output(
            ["7zz", "l", "-slt", "-tSquashFS", path, *entries], text=True)
        # A launcher with mode 0770 only works for the build owner and group.
        modes = re.findall(r"^Mode = (.+)$", listing, re.MULTILINE)
        if len(modes) != len(entries) or any(not mode.endswith("r-x") for mode in modes):
            raise Error("Missing or restricted AppImage launcher")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["publish", "compare"])
    parser.add_argument("bundle", nargs="?", choices=BUNDLES, default="dmg")
    args = parser.parse_args()
    version = json.loads((ROOT / "package.json").read_text())["version"]
    if not re.fullmatch(VERSION, version):
        raise Error("Expected major.minor.patch in package.json")
    path, suffix = installer(args.bundle, version)
    if path.is_symlink() or not path.is_file():
        raise Error("Missing local installer: " + path.name)
    config = json.loads(CONFIG.read_text())
    data = path.read_bytes()
    if args.action == "compare":
        name = disk_name(version, suffix)
        if not public_match(config, name, hashlib.sha256(data).hexdigest()):
            raise Error("Missing or different public installer: " + name)
        print("Verified", name, config["public_url"])
        return
    verify(path, args.bundle, data)
    publish(config, credential(), version, suffix, data)


if __name__ == "__main__":
    try:
        main()
    except Error as exc:
        sys.exit(str(exc))
    except (OSError, http.client.HTTPException, subprocess.CalledProcessError,
            KeyError, ValueError, TypeError) as exc:
        # Don't print signed URLs, private paths or credential contents.
        sys.exit(f"Publication failed ({type(exc).__name__}). Check local config, build and network.")
