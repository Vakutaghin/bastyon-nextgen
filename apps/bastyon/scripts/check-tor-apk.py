"""Compare APK payloads with pinned Tor archives and freshly built JNI, per ABI."""
import hashlib
import json
import os
from pathlib import Path
import struct
import sys
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PIN = json.loads((ROOT / "src-tauri/src/tor/bundle.json").read_text())
ANDROID = ROOT / "android/app"
PLATFORMS = {
    "arm64-v8a": ("android-aarch64", 183, 2),
    "armeabi-v7a": ("android-armv7", 40, 1),
    "x86_64": ("android-x86_64", 62, 2),
}


def require(ok, reason):
    if not ok:
        raise SystemExit(f"Tor APK check failed: {reason}")


def check(apk, abi):
    platform, machine, bits = PLATFORMS[abi]
    version = PIN["version"]
    path = ANDROID / "build/tor-bundle" / f"tor-expert-bundle-{platform}-{version}.tar.gz"
    require(hashlib.sha256(path.read_bytes()).hexdigest() == PIN["sha256"][platform], platform)
    with tarfile.open(path, "r:gz") as archive:
        def read(name):
            return archive.extractfile("tor/" + name).read()

        config = read("pluggable_transports/pt_config.json")
        key = "assets/tor/pt_config.json"
        require(apk.namelist().count(key) == 1 and apk.read(key) == config, key)
        require("lyrebird" in json.loads(config)["pluggableTransports"], "transport config")
        jni = "libbastyon_tor_jni.so"
        binaries = {
            "libtor.so": read("libTor.so"),
            "liblyrebird.so": read("pluggable_transports/lyrebird"),
            jni: (ANDROID / "src/main/jniLibs" / abi / jni).read_bytes(),
        }
        for name, expected in binaries.items():
            key = f"lib/{abi}/{name}"
            require(apk.namelist().count(key) == 1, key)
            data = apk.read(key)
            require(data == expected, f"{key} differs from build")
            require(data[:6] == b"\x7fELF" + bytes([bits, 1]) and
                    struct.unpack_from("<H", data, 18)[0] == machine, f"{key} ABI")
            if name == jni:
                require(all(cmd in data for cmd in (b"TorNative_init", b"TorNative_call",
                        b"TorNative_protocolV2")), "JNI protocol")
        print(f"Tor {version} {abi}: archive, ELF, JNI and transports OK")


if __name__ == "__main__":
    abis = os.environ.get("TOR_ANDROID_ABIS", "arm64-v8a armeabi-v7a").split()
    require(abis and set(abis).issubset(PLATFORMS), "invalid ABI list")
    with zipfile.ZipFile(sys.argv[1]) as package:
        for item in abis:
            check(package, item)
